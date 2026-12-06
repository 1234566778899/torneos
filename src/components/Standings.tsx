"use client";

import { Button, Text, tokens } from "@fluentui/react-components";
import { useMemo, useState } from "react";
import { DataTable, Row, Section, StatusBadge } from "./ui";
import { sortStandings } from "@/lib/fixture";
import { sb, useQuery } from "@/lib/hooks";
import type { Match, Phase, Standing, Tournament } from "@/lib/types";

/** Tabla de posiciones por grupo, solo con resultados oficiales. */
export function StandingsTable({ t, phase, compact }: { t: Tournament; phase: Phase; compact?: boolean }) {
  const { data } = useQuery(() => sb().from("standings").select("*").eq("phase_id", phase.id), [phase.id]);
  const { data: ms } = useQuery(() => sb().from("matches").select("id, status, home_team_id, away_team_id, home_score, away_score").eq("phase_id", phase.id), [phase.id]);
  const { data: cards } = useQuery(() => sb().from("match_events").select("team_id, type, matches!inner(phase_id, status)").eq("matches.phase_id", phase.id).eq("matches.status", "validado").in("type", ["amarilla", "roja"]), [phase.id]);
  const groups = useMemo(() => [...new Set(((data ?? []) as Standing[]).map((r) => r.group_name))].sort(), [data]);
  const [g, setG] = useState<string | null>(null);
  const group = g ?? groups[0];
  const fair = useMemo(() => {
    const f: Record<string, number> = {};
    for (const c of (cards ?? []) as { team_id: string; type: string }[]) f[c.team_id] = (f[c.team_id] ?? 0) + (c.type === "roja" ? 3 : 1);
    return f;
  }, [cards]);
  const rows = useMemo(() => sortStandings(((data ?? []) as Standing[]).filter((r) => r.group_name === group), t.tiebreakers, (ms ?? []) as Match[], fair), [data, group, ms, t.tiebreakers, fair]);
  const notes = rows.filter((r) => r.tieNote && r.pj > 0);

  return (
    <Section title={groups.length > 1 ? `Grupo ${group}` : phase.name} subtitle="Solo resultados oficiales (actas validadas)"
      actions={groups.length > 1 && <Row gap={4}>{groups.map((x) => <Button key={x} size="small" appearance={x === group ? "primary" : "subtle"} onClick={() => setG(x)}>{x}</Button>)}</Row>}>
      <DataTable rows={data ? rows.map((r, i) => ({ ...r, id: r.team_id, pos: i + 1 })) : null} empty="Aún no hay equipos en esta fase." columns={[
        { key: "pos", label: "#" },
        { key: "team_name", label: "Equipo", render: (r) => <strong>{r.team_name}</strong> },
        ...(compact ? [] : [{ key: "pg", label: "PG" }, { key: "pe", label: "PE" }, { key: "pp", label: "PP" }, { key: "gf", label: "GF" }, { key: "gc", label: "GC" }]),
        { key: "pj", label: "PJ" },
        { key: "dg", label: "DG", render: (r) => (r.dg > 0 ? `+${r.dg}` : r.dg) },
        { key: "pts", label: "PTS", render: (r) => <strong>{r.pts}</strong> },
        ...(compact ? [] : [{ key: "st", label: "", render: (r: typeof rows[number] & { pos: number }) => r.pos <= phase.advance_per_group && r.pj > 0 ? <StatusBadge status="Clasificado" text="Clasificado" /> : r.pendingTie ? <StatusBadge status="pendiente" text="Pendiente de resolución" /> : r.tieNote ? <Text size={200}>{r.tieNote}</Text> : null }]),
      ]} />
      {!compact && <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>{notes.length ? notes.map((n) => `${n.team_name}: ${n.tieNote}`).join(" · ") + " · " : ""}Puntos: V {t.points_win} · E {t.points_draw} · D {t.points_loss}.</Text>}
    </Section>
  );
}

export type PlayerStat = { player_id: string; player_name: string; team_name: string; pj: number; goals: number; assists: number; yellows: number; reds: number };

export function ScorersTable({ rows, kind, limit = 10 }: { rows: PlayerStat[]; kind: "goals" | "assists"; limit?: number }) {
  const list = rows.filter((r) => r[kind] > 0).sort((a, b) => b[kind] - a[kind] || a.pj - b.pj).slice(0, limit);
  return <DataTable rows={list.map((r, i) => ({ ...r, id: r.player_id, pos: i + 1 }))} empty="Sin registros oficiales todavía." columns={[
    { key: "pos", label: "#" }, { key: "player_name", label: "Jugador", render: (r) => <strong>{r.player_name}</strong> }, { key: "team_name", label: "Equipo" },
    { key: "pj", label: "PJ" }, { key: kind, label: kind === "goals" ? "Goles" : "Asist.", render: (r) => <strong>{r[kind]}</strong> },
  ]} />;
}
