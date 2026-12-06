"use client";

import { Button, Card, Checkbox, Dropdown, Option, SpinButton, Subtitle2, Text, tokens } from "@fluentui/react-components";
import { useEffect, useMemo, useState } from "react";
import { DataTable, Info, Row, Section, Stack, useNotify } from "@/components/ui";
import { drawGroups, GROUP_NAMES, type DrawTeam } from "@/lib/fixture";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Phase, Team, Tournament } from "@/lib/types";

export function Sorteo({ t }: { t: Tournament }) {
  const notify = useNotify();
  const { data: ph } = useQuery(() => sb().from("phases").select("*").eq("tournament_id", t.id).in("format", ["grupos", "liga"]).order("ord"), [t.id]);
  const phases = (ph ?? []) as Phase[];
  const [phaseId, setPhaseId] = useState<string | null>(null);
  const phase = phases.find((p) => p.id === phaseId) ?? phases[0];
  const { data: regs } = useQuery(() => sb().from("registrations").select("team_id, teams(*)").eq("tournament_id", t.id).eq("status", "aprobada"), [t.id]);
  const { data: current, reload } = useQuery(async () => phase ? sb().from("phase_teams").select("*").eq("phase_id", phase.id) : null, [phase?.id]);

  const teams = useMemo(() => ((regs ?? []) as unknown as { team_id: string; teams: Team }[]).map((r) => r.teams), [regs]);
  const [pots, setPots] = useState<Record<string, number>>({});
  const [assign, setAssign] = useState<Record<string, string>>({});
  const [groups, setGroups] = useState(4);
  const [rules, setRules] = useState({ oneSeedPerGroup: true, clubApart: true, maxPerDistrict: null as number | null });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!phase) return;
    setGroups(phase.groups_count);
    const cur = (current ?? []) as { team_id: string; group_name: string; pot: number | null }[];
    setAssign(Object.fromEntries(cur.map((c) => [c.team_id, c.group_name])));
    setPots((p) => ({ ...Object.fromEntries(teams.map((tm, i) => [tm.id, cur.find((c) => c.team_id === tm.id)?.pot ?? p[tm.id] ?? Math.min(3, Math.floor(i / Math.max(1, phase.groups_count)) + 1)])) }));
  }, [current, phase?.id, teams.length]); // eslint-disable-line

  if (!phase) return <Info>Crea una fase de grupos o liga en «Fases y formato» para realizar el sorteo.</Info>;
  const names = GROUP_NAMES.slice(0, groups);

  const doDraw = () => {
    setError(null);
    const dt: DrawTeam[] = teams.map((tm) => ({ id: tm.id, name: tm.name, pot: pots[tm.id] ?? 3, club: tm.club, district: tm.district }));
    const r = drawGroups(dt, groups, rules);
    if (r.error) return setError(r.error);
    setAssign(r.result!);
    notify("Sorteo realizado. Revisa y guarda.");
  };
  const save = async () => {
    const rows = teams.filter((tm) => assign[tm.id]).map((tm) => ({ phase_id: phase.id, team_id: tm.id, group_name: assign[tm.id], pot: pots[tm.id] ?? null }));
    try {
      must(await sb().from("phase_teams").delete().eq("phase_id", phase.id));
      if (rows.length) must(await sb().from("phase_teams").insert(rows));
      if (groups !== phase.groups_count) await sb().from("phases").update({ groups_count: groups }).eq("id", phase.id);
      notify("Grupos guardados"); reload();
    } catch (e) { notify((e as Error).message, "error"); }
  };

  return (
    <Stack>
      <Row justify="space-between">
        <Dropdown value={phase.name} onOptionSelect={(_, d) => setPhaseId(d.optionValue!)}>{phases.map((p) => <Option key={p.id} value={p.id}>{p.name}</Option>)}</Dropdown>
        <Row><Button onClick={save}>Guardar asignación</Button><Button appearance="primary" onClick={doDraw} disabled={!teams.length}>Realizar sorteo</Button></Row>
      </Row>
      {!teams.length && <Info intent="warning">No hay equipos aprobados todavía.</Info>}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(300px,1fr) minmax(0,2fr)", gap: 16 }}>
        <Section title="Bombos y restricciones">
          <Row><Text>Grupos</Text><SpinButton min={1} max={16} value={groups} onChange={(_, d) => setGroups(d.value ?? Number(d.displayValue))} style={{ width: 90 }} /></Row>
          <DataTable<Team> rows={teams} columns={[
            { key: "name", label: "Equipo" },
            { key: "pot", label: "Bombo", render: (tm) => (
              <Dropdown size="small" style={{ minWidth: 80 }} value={`Bombo ${pots[tm.id] ?? 3}`} onOptionSelect={(_, d) => setPots({ ...pots, [tm.id]: Number(d.optionValue) })}>
                {[1, 2, 3, 4].map((n) => <Option key={n} value={String(n)}>{`Bombo ${n}`}</Option>)}
              </Dropdown>) },
            { key: "g", label: "Grupo (manual)", render: (tm) => (
              <Dropdown size="small" style={{ minWidth: 70 }} value={assign[tm.id] ?? "—"} onOptionSelect={(_, d) => setAssign({ ...assign, [tm.id]: d.optionValue! })}>
                {names.map((g) => <Option key={g}>{g}</Option>)}
              </Dropdown>) },
          ]} />
          <Checkbox checked={rules.oneSeedPerGroup} onChange={(_, d) => setRules({ ...rules, oneSeedPerGroup: !!d.checked })} label="Un cabeza de serie (bombo 1) por grupo" />
          <Checkbox checked={rules.clubApart} onChange={(_, d) => setRules({ ...rules, clubApart: !!d.checked })} label="Equipos del mismo club en grupos distintos" />
          <Checkbox checked={rules.maxPerDistrict !== null} onChange={(_, d) => setRules({ ...rules, maxPerDistrict: d.checked ? 2 : null })} label="Máx. 2 equipos del mismo distrito por grupo" />
        </Section>
        <Stack>
          {error && <Info intent="error">{error}</Info>}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
            {names.map((g) => (
              <Card key={g} style={{ padding: 14, gap: 6 }}>
                <Subtitle2>Grupo {g}</Subtitle2>
                {teams.filter((tm) => assign[tm.id] === g).sort((a, b) => (pots[a.id] ?? 9) - (pots[b.id] ?? 9)).map((tm, i) => (
                  <Text key={tm.id}><span style={{ color: tokens.colorNeutralForeground3 }}>{i + 1}</span> · {tm.name}</Text>
                ))}
                {!teams.some((tm) => assign[tm.id] === g) && <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>Sin equipos</Text>}
              </Card>
            ))}
          </div>
        </Stack>
      </div>
    </Stack>
  );
}
