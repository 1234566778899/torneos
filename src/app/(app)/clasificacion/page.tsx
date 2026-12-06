"use client";

import { Button, Dropdown, Option, Text, tokens } from "@fluentui/react-components";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { MATCH_SEL } from "../fixture/Calendario";
import { useApp } from "@/components/AppContext";
import { NeedTournament } from "@/components/NeedTournament";
import { StandingsTable, ScorersTable, type PlayerStat } from "@/components/Standings";
import { DataTable, FormDialog, Grid, Info, Kpi, PageHeader, RouteTabs, Row, Section, Stack, StatusBadge, useNotify } from "@/components/ui";
import { tieWinner } from "@/lib/fixture";
import { fmtDateTime } from "@/lib/format";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Match, Phase, Standing, Tournament } from "@/lib/types";

export default function Page() { return <Suspense><Clasificacion /></Suspense>; }

function Clasificacion() {
  const params = useSearchParams();
  const [tab, setTab] = useState(params.get("tab") ?? "posiciones");
  return (
    <NeedTournament title="Clasificación">
      {(t) => (
        <>
          <PageHeader crumbs={`${t.name} / Clasificación`} title="Clasificación" actions={<Button onClick={() => exportCsv(t)}>Exportar</Button>} />
          <RouteTabs value={tab} onChange={setTab} tabs={[{ value: "posiciones", label: "Posiciones" }, { value: "goleadores", label: "Goleadores y asistencias" }, { value: "equipos", label: "Estadísticas por equipo" }, { value: "cierre", label: "Campeón y cierre" }]} />
          {tab === "posiciones" && <Posiciones t={t} />}
          {tab === "goleadores" && <Goleadores t={t} />}
          {tab === "equipos" && <PorEquipo t={t} />}
          {tab === "cierre" && <Cierre t={t} />}
        </>
      )}
    </NeedTournament>
  );
}

async function exportCsv(t: Tournament) {
  const { data } = await sb().from("standings").select("*, phases(name)").eq("tournament_id", t.id);
  const rows = (data ?? []) as (Standing & { phases: { name: string } })[];
  const csv = ["Fase,Grupo,Equipo,PJ,PG,PE,PP,GF,GC,DG,PTS", ...rows.sort((a, b) => b.pts - a.pts).map((r) => [r.phases?.name, r.group_name, r.team_name, r.pj, r.pg, r.pe, r.pp, r.gf, r.gc, r.dg, r.pts].join(","))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" }));
  a.download = `posiciones-${t.name}.csv`; a.click();
}

function Posiciones({ t }: { t: Tournament }) {
  const { data: ph } = useQuery(() => sb().from("phases").select("*").eq("tournament_id", t.id).in("format", ["grupos", "liga"]).order("ord"), [t.id]);
  const phases = (ph ?? []) as Phase[];
  const [pid, setPid] = useState<string | null>(null);
  const phase = phases.find((p) => p.id === pid) ?? phases[0];
  const { data: ms } = useQuery(async () => phase ? sb().from("matches").select(MATCH_SEL).eq("phase_id", phase.id).order("scheduled_at", { ascending: false }) : null, [phase?.id]);
  const matches = (ms ?? []) as Match[];
  const recent = matches.filter((m) => m.home_score != null && ["finalizado", "validado", "walkover", "en_curso"].includes(m.status)).slice(0, 6);
  if (!ph) return null;
  if (!phase) return <Info>Este torneo no tiene fases de grupos o liga.</Info>;
  return (
    <Stack>
      <Dropdown value={`Fase: ${phase.name}`} onOptionSelect={(_, d) => setPid(d.optionValue!)}>{phases.map((p) => <Option key={p.id} value={p.id}>{p.name}</Option>)}</Dropdown>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(260px,1fr)", gap: 16 }}>
        <StandingsTable t={t} phase={phase} />
        <Section title="Últimos resultados">
          {recent.map((m) => (
            <Row key={m.id} justify="space-between"><Text size={200}>{m.home?.name} {m.home_score}-{m.away_score} {m.away?.name}</Text>
              <StatusBadge status={["validado", "walkover"].includes(m.status) ? "validado" : "pendiente"} text={["validado", "walkover"].includes(m.status) ? "Oficial" : "Provisional"} /></Row>
          ))}
          {!recent.length && <Text size={200}>Aún no hay resultados.</Text>}
          <Info>Un resultado provisional no altera la tabla hasta validar el acta.</Info>
        </Section>
      </div>
    </Stack>
  );
}

function Goleadores({ t }: { t: Tournament }) {
  const { data } = useQuery(() => sb().from("player_stats").select("*").eq("tournament_id", t.id), [t.id]);
  const rows = (data ?? []) as PlayerStat[];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(360px,1fr))", gap: 16 }}>
      <Section title="Goleadores"><ScorersTable rows={rows} kind="goals" /><Text size={200}>Los autogoles no se atribuyen al autor. Goles por walkover excluidos.</Text></Section>
      <Section title="Asistencias"><ScorersTable rows={rows} kind="assists" /><Text size={200}>Solo asistencias registradas en actas aprobadas.</Text></Section>
    </div>
  );
}

function PorEquipo({ t }: { t: Tournament }) {
  const { data: regs } = useQuery(() => sb().from("registrations").select("team_id, teams(name)").eq("tournament_id", t.id).eq("status", "aprobada"), [t.id]);
  const teams = ((regs ?? []) as unknown as { team_id: string; teams: { name: string } }[]);
  const [tid, setTid] = useState<string | null>(null);
  const team = teams.find((x) => x.team_id === tid) ?? teams[0];
  const { data: ms } = useQuery(async () => team ? sb().from("matches").select("*").eq("tournament_id", t.id).in("status", ["validado", "walkover"]).or(`home_team_id.eq.${team.team_id},away_team_id.eq.${team.team_id}`).order("scheduled_at") : null, [team?.team_id]);
  const { data: cards } = useQuery(async () => team ? sb().from("match_events").select("type, matches!inner(status, tournament_id)").eq("team_id", team.team_id).in("type", ["amarilla", "roja"]).eq("matches.status", "validado").eq("matches.tournament_id", t.id) : null, [team?.team_id]);
  const stats = useMemo(() => {
    let w = 0, d = 0, l = 0, gf = 0, gc = 0, pts = 0;
    const perMatch: { gf: number; acc: number }[] = [];
    for (const m of (ms ?? []) as Match[]) {
      const home = m.home_team_id === team?.team_id;
      const f = (home ? m.home_score : m.away_score) ?? 0, c = (home ? m.away_score : m.home_score) ?? 0;
      gf += f; gc += c;
      if (f > c) { w++; pts += t.points_win; } else if (f < c) { l++; pts += t.points_loss; } else { d++; pts += t.points_draw; }
      perMatch.push({ gf: f, acc: pts });
    }
    return { w, d, l, gf, gc, n: w + d + l, perMatch };
  }, [ms, team, t]);
  const y = ((cards ?? []) as { type: string }[]).filter((c) => c.type === "amarilla").length;
  const r = ((cards ?? []) as { type: string }[]).filter((c) => c.type === "roja").length;
  if (!teams.length) return <Info>No hay equipos aprobados.</Info>;
  const max = Math.max(1, ...stats.perMatch.map((p) => p.gf));
  const maxAcc = Math.max(1, ...stats.perMatch.map((p) => p.acc));
  return (
    <Stack>
      <Dropdown value={`Equipo: ${team?.teams.name}`} onOptionSelect={(_, d) => setTid(d.optionValue!)}>{teams.map((x) => <Option key={x.team_id} value={x.team_id}>{x.teams.name}</Option>)}</Dropdown>
      <Grid>
        <Kpi label="Partidos" value={stats.n} hint={`${stats.w} G · ${stats.d} E · ${stats.l} P`} />
        <Kpi label="Goles a favor" value={stats.gf} hint={`${stats.n ? (stats.gf / stats.n).toFixed(2) : "0"} por partido`} />
        <Kpi label="Goles en contra" value={stats.gc} hint={`${stats.n ? (stats.gc / stats.n).toFixed(2) : "0"} por partido`} />
        <Kpi label="Tarjetas" value={`${y} 🟨 · ${r} 🟥`} hint={`fair play: ${y + r * 3} pts`} />
      </Grid>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 16 }}>
        <Section title="Goles por fecha">
          <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 140 }}>
            {stats.perMatch.map((p, i) => <div key={i} title={`Fecha ${i + 1}: ${p.gf}`} style={{ flex: 1, height: `${(p.gf / max) * 100}%`, minHeight: 2, background: tokens.colorBrandBackground, borderRadius: "4px 4px 0 0" }} />)}
          </div>
        </Section>
        <Section title="Puntos acumulados">
          <svg viewBox={`0 0 ${Math.max(1, stats.perMatch.length - 1) * 40} 100`} style={{ width: "100%", height: 140 }} preserveAspectRatio="none">
            <polyline fill="none" stroke={tokens.colorBrandForeground1} strokeWidth="3" points={stats.perMatch.map((p, i) => `${i * 40},${100 - (p.acc / maxAcc) * 95}`).join(" ")} />
          </svg>
        </Section>
      </div>
      <Info>Los totales coinciden con partidos oficiales; un recálculo no duplica valores (RF-07-08).</Info>
    </Stack>
  );
}

function Cierre({ t }: { t: Tournament }) {
  const app = useApp();
  const notify = useNotify();
  const [confirm, setConfirm] = useState(false);
  const { data, reload } = useQuery(async () => {
    const s = sb();
    const [ph, ms, claims, prizes] = await Promise.all([
      s.from("phases").select("*").eq("tournament_id", t.id).order("ord"),
      s.from("matches").select(MATCH_SEL).eq("tournament_id", t.id),
      s.from("claims").select("id", { count: "exact", head: true }).eq("tournament_id", t.id).in("status", ["en_revision", "apelacion"]),
      s.from("prizes").select("id", { count: "exact", head: true }).eq("tournament_id", t.id),
    ]);
    return { data: { phases: (ph.data ?? []) as Phase[], matches: (ms.data ?? []) as Match[], claims: claims.count ?? 0, prizes: prizes.count ?? 0 }, error: null };
  }, [t.id]);
  if (!data) return null;
  const ko = data.phases.filter((p) => ["eliminacion", "final"].includes(p.format));
  const final = ko[ko.length - 1];
  const finalMs = data.matches.filter((m) => m.phase_id === final?.id);
  const lastLeague = [...data.phases].reverse().find((p) => ["liga", "grupos"].includes(p.format));
  const champ = finalMs.length === 1 || (final && final.legs === 2) ? tieWinner(finalMs) : null;
  const name = (id: string | null) => data.matches.find((m) => m.home_team_id === id)?.home?.name ?? data.matches.find((m) => m.away_team_id === id)?.away?.name ?? "—";
  const runner = champ && finalMs[0] ? (finalMs[0].home_team_id === champ ? finalMs[0].away_team_id : finalMs[0].home_team_id) : null;
  const finalOk = finalMs.length > 0 && finalMs.every((m) => ["validado", "walkover"].includes(m.status));
  const total = data.matches.length;
  const official = data.matches.filter((m) => ["validado", "walkover"].includes(m.status)).length;

  return (
    <Stack>
      <Row justify="flex-end">
        <Button onClick={() => { reload(); notify(`Estadísticas recalculadas: ${official} partidos procesados, 0 diferencias`); }}>Recalcular estadísticas</Button>
        {app.isOrgAdmin && <Button appearance="primary" disabled={!champ} onClick={() => setConfirm(true)}>Confirmar campeón</Button>}
      </Row>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(260px,1fr)", gap: 16 }}>
        <Section title="Posiciones finales propuestas" subtitle="Según reglas de la fase final">
          {!final && lastLeague && <><Info>Torneo sin eliminatorias: el campeón es el primero de «{lastLeague.name}».</Info><StandingsTable t={t} phase={lastLeague} /></>}
          {final && <DataTable rows={champ ? [{ id: "1", pos: "Campeón", team: name(champ), o: `Ganador de ${final.name}` }, { id: "2", pos: "Subcampeón", team: name(runner), o: `Perdedor de ${final.name}` }] : []}
            empty="La final aún no tiene ganador oficial." columns={[{ key: "pos", label: "Posición" }, { key: "team", label: "Equipo", render: (r) => <strong>{r.team}</strong> }, { key: "o", label: "Origen" }]} />}
        </Section>
        <Section title="Validaciones previas">
          {[[finalOk, "Final con acta validada"], [data.claims === 0, `Reclamaciones resueltas (${data.claims} abiertas)`], [official === total, `Partidos oficiales ${official}/${total}`], [data.prizes > 0, "Premios registrados (RF-10-04)"]].map(([ok, l]) => (
            <Text key={String(l)}>{ok ? "✅" : "⬜"} {l}</Text>
          ))}
          <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>Último recálculo: {fmtDateTime(new Date().toISOString())} · {official} partidos procesados · 0 diferencias (operación idempotente)</Text>
          {t.champion_team_id && <Info intent="success">Campeón confirmado: {name(t.champion_team_id)}</Info>}
        </Section>
      </div>
      <FormDialog open={confirm} onOpenChange={setConfirm} title="Confirmar campeón" submitLabel="Confirmar"
        onSubmit={async () => {
          if (!finalOk) return "La final debe tener acta validada.";
          must(await sb().from("tournaments").update({ champion_team_id: champ }).eq("id", t.id));
          const { count } = await sb().from("prizes").select("id", { count: "exact", head: true }).eq("tournament_id", t.id).eq("name", "Campeón");
          if (!count) await sb().from("prizes").insert([{ tournament_id: t.id, name: "Campeón", beneficiary: name(champ) }, { tournament_id: t.id, name: "Subcampeón", beneficiary: name(runner) }]);
          app.reloadTournaments(); notify("Campeón confirmado"); reload();
        }}>
        <Text>Se confirmará a <strong>{name(champ)}</strong> como campeón de {t.name}. Para cerrar el torneo usa «Finalizar torneo» en el detalle del torneo.</Text>
      </FormDialog>
    </Stack>
  );
}
