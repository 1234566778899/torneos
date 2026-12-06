"use client";

import { Button, Dropdown, Field, Option, Text } from "@fluentui/react-components";
import { useState } from "react";
import { MATCH_SEL } from "../fixture/Calendario";
import { NeedTournament } from "@/components/NeedTournament";
import { DataTable, Info, PageHeader, RouteTabs, Section, StatusBadge } from "@/components/ui";
import { sortStandings } from "@/lib/fixture";
import { fmtDate, fmtShort, label, money } from "@/lib/format";
import { sb } from "@/lib/hooks";
import type { Match, Standing, Tournament } from "@/lib/types";

type Gen = { id: string; name: string; at: string };

export default function Reportes() {
  const [tab, setTab] = useState("fixture");
  const [fmt, setFmt] = useState("PDF");
  const [gen, setGen] = useState<Gen[]>([]);
  return (
    <NeedTournament title="Reportes">
      {(t) => {
        const run = async () => {
          const { title, head, rows } = await build(t, tab);
          const name = `${title.replace(/\s+/g, "_")}.${fmt === "PDF" ? "pdf" : "csv"}`;
          if (fmt === "CSV") {
            const csv = [head.join(","), ...rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(","))].join("\n");
            const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })); a.download = name; a.click();
          } else {
            const w = window.open("", "_blank");
            w?.document.write(`<html><head><title>${title}</title><style>body{font-family:Segoe UI,system-ui;padding:24px}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border:1px solid #ccc;padding:4px 6px;text-align:left}th{background:#14243B;color:#fff}</style></head><body><h2>${t.name} — ${title}</h2><p>Generado ${new Date().toLocaleString("es-PE")}</p><table><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table></body></html>`);
            w?.document.close(); w?.print();
          }
          setGen((g) => [{ id: String(Date.now()), name, at: new Date().toISOString() }, ...g]);
        };
        return (
          <>
            <PageHeader crumbs="Inicio / Reportes" title="Reportes" />
            <RouteTabs value={tab} onChange={setTab} tabs={[{ value: "fixture", label: "Fixture" }, { value: "posiciones", label: "Posiciones" }, { value: "actas", label: "Actas" }, { value: "estadisticas", label: "Estadísticas" }, { value: "finanzas", label: "Finanzas" }]} />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 16 }}>
              <Section title="Generar reporte">
                <Field label="Torneo"><Text>{t.name}</Text></Field>
                <Field label="Formato" required><Dropdown value={fmt} onOptionSelect={(_, d) => setFmt(d.optionValue!)}><Option>PDF</Option><Option>CSV</Option></Dropdown></Field>
                <Info>El archivo respeta tus permisos: no incluye datos privados de jugadores.</Info>
                <Button appearance="primary" onClick={run}>Generar</Button>
              </Section>
              <Section title="Generados recientemente">
                <DataTable<Gen> rows={gen} empty="Aún no generaste reportes en esta sesión." columns={[{ key: "name", label: "Archivo" }, { key: "s", label: "Estado", render: () => <StatusBadge status="completada" text="Listo" /> }]} />
              </Section>
            </div>
          </>
        );
      }}
    </NeedTournament>
  );
}

async function build(t: Tournament, kind: string): Promise<{ title: string; head: string[]; rows: (string | number)[][] }> {
  const s = sb();
  if (kind === "fixture" || kind === "actas") {
    const { data } = await s.from("matches").select(MATCH_SEL).eq("tournament_id", t.id).order("scheduled_at");
    const ms = (data ?? []) as Match[];
    return kind === "fixture"
      ? { title: "Fixture", head: ["Partido", "Fase", "Local", "Visita", "Fecha", "Sede", "Árbitro", "Estado"], rows: ms.map((m) => [m.code, m.phases?.name ?? "", m.home?.name ?? "Por definir", m.away?.name ?? "Por definir", fmtShort(m.scheduled_at), m.venues?.name ?? "", m.referee_name ?? "", label(m.status)]) }
      : { title: "Actas", head: ["Partido", "Encuentro", "Marcador", "Estado", "Validada"], rows: ms.filter((m) => m.home_score != null).map((m) => [m.code, `${m.home?.name} vs ${m.away?.name}`, `${m.home_score}-${m.away_score}${m.home_pens != null ? ` (${m.home_pens}-${m.away_pens} p)` : ""}`, label(m.status), fmtDate(m.validated_at)]) };
  }
  if (kind === "posiciones") {
    const [{ data }, { data: ms }] = await Promise.all([s.from("standings").select("*, phases(name)").eq("tournament_id", t.id), s.from("matches").select("*").eq("tournament_id", t.id)]);
    const rows = (data ?? []) as (Standing & { phases: { name: string } })[];
    const groups = [...new Set(rows.map((r) => `${r.phase_id}|${r.group_name}`))];
    return { title: "Posiciones", head: ["Fase", "Grupo", "#", "Equipo", "PJ", "PG", "PE", "PP", "GF", "GC", "DG", "PTS"], rows: groups.flatMap((g) => sortStandings(rows.filter((r) => `${r.phase_id}|${r.group_name}` === g), t.tiebreakers, (ms ?? []) as Match[]).map((r, i) => [(r as unknown as { phases: { name: string } }).phases?.name ?? "", r.group_name, i + 1, r.team_name, r.pj, r.pg, r.pe, r.pp, r.gf, r.gc, r.dg, r.pts])) };
  }
  if (kind === "estadisticas") {
    const { data } = await s.from("player_stats").select("*").eq("tournament_id", t.id).order("goals", { ascending: false });
    return { title: "Estadísticas de jugadores", head: ["Jugador", "Equipo", "PJ", "Goles", "Asistencias", "TA", "TR"], rows: ((data ?? []) as { player_name: string; team_name: string; pj: number; goals: number; assists: number; yellows: number; reds: number }[]).map((r) => [r.player_name, r.team_name, r.pj, r.goals, r.assists, r.yellows, r.reds]) };
  }
  const { data } = await s.from("finance_movements").select("*").eq("tournament_id", t.id).order("date");
  return { title: "Movimientos financieros", head: ["Fecha", "Concepto", "Tipo", "Categoría", "Importe", "Estado"], rows: ((data ?? []) as { date: string; concept: string; type: string; category: string; amount: number; status: string }[]).map((m) => [fmtDate(m.date), m.concept, m.type, m.category, money(m.amount), label(m.status)]) };
}
