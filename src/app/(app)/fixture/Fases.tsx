"use client";

import { Button, Card, Checkbox, Dropdown, Field, Input, Option, SpinButton, Subtitle2, Text, tokens } from "@fluentui/react-components";
import { useEffect, useState } from "react";
import { GenerateDialog } from "./Generate";
import { Info, Row, Section, Stack, StatusBadge, useNotify } from "@/components/ui";
import { sb, useQuery } from "@/lib/hooks";
import type { Phase, Tournament } from "@/lib/types";

const FORMAT: Record<string, string> = { grupos: "Grupos (todos contra todos)", liga: "Liga (todos contra todos)", eliminacion: "Eliminación directa", final: "Partido único" };

export function Fases({ t }: { t: Tournament }) {
  const notify = useNotify();
  const { data, reload } = useQuery(() => sb().from("phases").select("*, phase_teams(count), matches(count)").eq("tournament_id", t.id).order("ord"), [t.id]);
  const phases = (data ?? []) as (Phase & { phase_teams: { count: number }[]; matches: { count: number }[] })[];
  const [selId, setSelId] = useState<string | null>(null);
  const sel = phases.find((p) => p.id === selId) ?? phases[0];
  const [draft, setDraft] = useState<Phase | null>(null);
  const [gen, setGen] = useState(false);
  useEffect(() => { if (sel) setDraft(sel); }, [sel?.id, data]); // eslint-disable-line

  const add = async () => {
    const last = phases[phases.length - 1];
    const names = ["Fase de grupos", "Cuartos de final", "Semifinal", "Final"];
    const name = names[phases.length] ?? `Fase ${phases.length + 1}`;
    const { data: p } = await sb().from("phases").insert({ tournament_id: t.id, ord: (last?.ord ?? 0) + 1, name, format: name === "Final" ? "final" : phases.length ? "eliminacion" : "grupos", legs: 1, groups_count: 1, penalties: phases.length > 0, extra_time: name === "Final" }).select().single();
    await reload(); if (p) setSelId(p.id);
  };
  const save = async () => {
    if (!draft) return;
    const { error } = await sb().from("phases").update({ name: draft.name, format: draft.format, legs: draft.legs, groups_count: draft.groups_count, advance_per_group: draft.advance_per_group, extra_time: draft.extra_time, penalties: draft.penalties, status: draft.status }).eq("id", draft.id);
    if (error) return notify(error.message, "error");
    notify("Fase guardada"); reload();
  };
  const del = async () => {
    if (!sel) return;
    if ((sel.matches?.[0]?.count ?? 0) > 0) return notify("La fase ya tiene partidos. Elimina primero sus partidos no iniciados.", "error");
    await sb().from("phases").delete().eq("id", sel.id); setSelId(null); reload();
  };

  const teams = sel?.phase_teams?.[0]?.count ?? 0;
  const perGroup = draft && draft.format === "grupos" ? Math.ceil(teams / Math.max(1, draft.groups_count)) : teams;
  const matchesPerGroup = (perGroup * (perGroup - 1)) / 2 * (draft?.legs ?? 1);

  return (
    <Stack>
      <Row justify="flex-end"><Button appearance="primary" onClick={() => setGen(true)} disabled={!sel}>Generar fixture</Button></Row>
      <Row gap={8} align="stretch">
        {phases.map((p, i) => (
          <Row key={p.id} gap={8}>
            <Card onClick={() => setSelId(p.id)} style={{ padding: 12, minWidth: 170, cursor: "pointer", border: `2px solid ${sel?.id === p.id ? tokens.colorBrandStroke1 : "transparent"}` }}>
              <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>Fase {i + 1}</Text>
              <Subtitle2>{p.name}</Subtitle2>
              <Text size={200}>{FORMAT[p.format].split(" (")[0]}{p.format === "grupos" ? ` · ${p.groups_count} grupos` : ""} · {p.legs === 2 ? "ida y vuelta" : "1 vuelta"}</Text>
              <Row><Text size={200}>{p.phase_teams?.[0]?.count ?? 0} equipos · {p.matches?.[0]?.count ?? 0} partidos</Text><StatusBadge status={p.status} /></Row>
            </Card>
            {i < phases.length - 1 && <Text>→</Text>}
          </Row>
        ))}
        <Button onClick={add}>+ Agregar fase</Button>
      </Row>
      {draft && (
        <Section title={`${draft.name}`} actions={<><Button appearance="subtle" onClick={del}>Eliminar fase</Button><Button appearance="primary" onClick={save}>Guardar</Button></>}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
            <Field label="Nombre"><Input value={draft.name} onChange={(_, d) => setDraft({ ...draft, name: d.value })} /></Field>
            <Field label="Formato" required>
              <Dropdown value={FORMAT[draft.format]} selectedOptions={[draft.format]} onOptionSelect={(_, d) => setDraft({ ...draft, format: d.optionValue! })}>
                {Object.entries(FORMAT).map(([k, v]) => <Option key={k} value={k}>{v}</Option>)}
              </Dropdown>
            </Field>
            {draft.format === "grupos" && <Field label="Número de grupos" required><SpinButton min={1} max={16} value={draft.groups_count} onChange={(_, d) => setDraft({ ...draft, groups_count: d.value ?? Number(d.displayValue) })} /></Field>}
            <Field label="Vueltas" required>
              <Dropdown value={draft.legs === 2 ? "2 (ida y vuelta)" : "1"} selectedOptions={[String(draft.legs)]} onOptionSelect={(_, d) => setDraft({ ...draft, legs: Number(d.optionValue) })}>
                <Option value="1">1</Option><Option value="2">2 (ida y vuelta)</Option>
              </Dropdown>
            </Field>
            {["grupos", "liga"].includes(draft.format) && <Field label="Avanzan por grupo"><SpinButton min={0} value={draft.advance_per_group} onChange={(_, d) => setDraft({ ...draft, advance_per_group: d.value ?? Number(d.displayValue) })} /></Field>}
            <Field label="Estado">
              <Dropdown value={draft.status} selectedOptions={[draft.status]} onOptionSelect={(_, d) => setDraft({ ...draft, status: d.optionValue! })}>
                {["programada", "en_curso", "finalizada"].map((s) => <Option key={s}>{s}</Option>)}
              </Dropdown>
            </Field>
          </div>
          <Row gap={16}>
            <Checkbox checked={draft.extra_time} onChange={(_, d) => setDraft({ ...draft, extra_time: !!d.checked })} label="Prórroga" />
            <Checkbox checked={draft.penalties} onChange={(_, d) => setDraft({ ...draft, penalties: !!d.checked })} label="Tanda de penales" />
          </Row>
          {["grupos", "liga"].includes(draft.format) && (
            <Text>Equipos por grupo: <strong>{perGroup || "—"}</strong> · Partidos por grupo: <strong>{matchesPerGroup || "—"}</strong> · Total de partidos: <strong>{(matchesPerGroup * (draft.format === "grupos" ? draft.groups_count : 1)) || "—"}</strong></Text>
          )}
          {draft.format === "grupos" && <Text size={200}>Cruce siguiente fase: 1.° A vs 2.° B · 1.° B vs 2.° A … · Criterio entre grupos: puntos, DG, GF, fair play</Text>}
          <Info>Las reglas deben publicarse antes de competir. Cambiar después exige resolución auditada.</Info>
        </Section>
      )}
      {gen && sel && <GenerateDialog t={t} phase={sel} phases={phases} onClose={() => setGen(false)} onDone={reload} />}
    </Stack>
  );
}
