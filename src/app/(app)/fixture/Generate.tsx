"use client";

import { Checkbox, Field, Input, Text } from "@fluentui/react-components";
import { useState } from "react";
import { FormDialog, Info, Row } from "@/components/ui";
import { crossings, PHASE_PREFIX, roundRobin, scheduleRounds, sortStandings, tieWinner } from "@/lib/fixture";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Match, Phase, Standing, Tournament, Venue } from "@/lib/types";

const DAYS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];

/** Clasificados oficiales de una fase de grupos/liga. */
export async function qualifiedFrom(t: Tournament, phase: Phase) {
  const s = sb();
  const [{ data: st }, { data: ms }] = await Promise.all([
    s.from("standings").select("*").eq("phase_id", phase.id),
    s.from("matches").select("*").eq("phase_id", phase.id),
  ]);
  const byGroup: Record<string, Standing[]> = {};
  for (const r of (st ?? []) as Standing[]) (byGroup[r.group_name] ??= []).push(r);
  const out: Record<string, string[]> = {};
  for (const [g, rows] of Object.entries(byGroup)) out[g] = sortStandings(rows, t.tiebreakers, (ms ?? []) as Match[]).slice(0, phase.advance_per_group).map((r) => r.team_id);
  const pending = ((ms ?? []) as Match[]).some((m) => !["validado", "walkover"].includes(m.status));
  return { qualified: out, pending };
}

/** Ganadores por llave (bracket_slot) de una fase eliminatoria. */
export async function winnersFrom(phase: Phase) {
  const { data } = await sb().from("matches").select("*").eq("phase_id", phase.id).order("scheduled_at");
  const bySlot: Record<number, Match[]> = {};
  for (const m of (data ?? []) as Match[]) (bySlot[m.bracket_slot ?? 0] ??= []).push(m);
  return Object.keys(bySlot).map(Number).sort((a, b) => a - b).map((slot) => ({ slot, winner: tieWinner(bySlot[slot]) }));
}

/** Completa equipos "por definir" en fases eliminatorias a partir de resultados oficiales. */
export async function advanceBracket(t: Tournament) {
  const { data } = await sb().from("phases").select("*").eq("tournament_id", t.id).order("ord");
  const phases = (data ?? []) as Phase[];
  let filled = 0;
  for (let i = 1; i < phases.length; i++) {
    const ph = phases[i], prev = phases[i - 1];
    if (!["eliminacion", "final"].includes(ph.format) || !["eliminacion"].includes(prev.format)) continue;
    const winners = await winnersFrom(prev);
    const { data: ms } = await sb().from("matches").select("*").eq("phase_id", ph.id).order("scheduled_at");
    for (const m of (ms ?? []) as Match[]) {
      const slot = m.bracket_slot ?? 1;
      const a = winners.find((w) => w.slot === slot * 2 - 1)?.winner ?? null;
      const b = winners.find((w) => w.slot === slot * 2)?.winner ?? null;
      const isReturn = (ms as Match[]).filter((x) => x.bracket_slot === m.bracket_slot).indexOf(m) === 1;
      const home = isReturn ? b : a, away = isReturn ? a : b;
      if ((home && m.home_team_id !== home) || (away && m.away_team_id !== away)) {
        if (["programado", "aplazado"].includes(m.status)) {
          await sb().from("matches").update({ home_team_id: home ?? m.home_team_id, away_team_id: away ?? m.away_team_id }).eq("id", m.id);
          filled++;
        }
      }
    }
  }
  return filled;
}

export function GenerateDialog({ t, phase, phases, onClose, onDone }: { t: Tournament; phase: Phase; phases: Phase[]; onClose: () => void; onDone: () => void }) {
  const { data: venues } = useQuery(() => sb().from("venues").select("*").eq("org_id", t.org_id), [t.org_id]);
  const [start, setStart] = useState(t.start_date ?? new Date().toISOString().slice(0, 10));
  const [days, setDays] = useState<number[]>([6, 0]);
  const [times, setTimes] = useState("10:00, 15:30, 17:30");
  const [vs, setVs] = useState<string[]>([]);
  const idx = phases.findIndex((p) => p.id === phase.id);
  const prev = idx > 0 ? phases[idx - 1] : null;
  const isKO = ["eliminacion", "final"].includes(phase.format);

  const run = async () => {
    const s = sb();
    const { data: existing } = await s.from("matches").select("id, status, home_team_id, away_team_id, match_events(count)").eq("phase_id", phase.id);
    const started = (existing ?? []).filter((m: { status: string; match_events: { count: number }[] }) => !["programado", "aplazado"].includes(m.status) || (m.match_events?.[0]?.count ?? 0) > 0);
    const removable = (existing ?? []).filter((m: { id: string }) => !started.some((x: { id: string }) => x.id === m.id)).map((m: { id: string }) => m.id);
    const playedPairs = new Set(started.map((m: { home_team_id: string; away_team_id: string }) => `${m.home_team_id}|${m.away_team_id}`));

    type Pair = { home: string; away: string; group?: string; slot?: number };
    let rounds: Pair[][] = [];
    if (!isKO) {
      let { data: pt } = await s.from("phase_teams").select("team_id, group_name").eq("phase_id", phase.id);
      if (!pt?.length) {
        const { data: regs } = await s.from("registrations").select("team_id").eq("tournament_id", t.id).eq("status", "aprobada");
        if (!regs?.length) return "No hay equipos aprobados. Aprueba inscripciones o realiza el sorteo primero.";
        must(await s.from("phase_teams").insert(regs.map((r: { team_id: string }) => ({ phase_id: phase.id, team_id: r.team_id, group_name: "A" }))));
        pt = regs.map((r: { team_id: string }) => ({ team_id: r.team_id, group_name: "A" }));
      }
      const groups: Record<string, string[]> = {};
      for (const r of pt) (groups[r.group_name] ??= []).push(r.team_id);
      const perGroup = Object.entries(groups).map(([g, ts]) => roundRobin(ts, phase.legs).map((rd) => rd.map(([h, a]) => ({ home: h, away: a, group: g }))));
      const maxR = Math.max(...perGroup.map((g) => g.length));
      for (let r = 0; r < maxR; r++) rounds.push(perGroup.flatMap((g) => g[r] ?? []));
      rounds = rounds.map((rd) => rd.filter((m) => !playedPairs.has(`${m.home}|${m.away}`)));
    } else {
      let pairs: [string | null, string | null][] = [];
      if (prev && ["grupos", "liga"].includes(prev.format)) {
        const { qualified, pending } = await qualifiedFrom(t, prev);
        if (pending) return "La fase anterior tiene partidos sin acta validada: las llaves solo se alimentan con clasificados oficiales.";
        pairs = crossings(qualified);
      } else if (prev) {
        const w = await winnersFrom(prev);
        for (let i = 0; i < w.length; i += 2) pairs.push([w[i]?.winner ?? null, w[i + 1]?.winner ?? null]);
      } else {
        const { data: regs } = await s.from("registrations").select("team_id").eq("tournament_id", t.id).eq("status", "aprobada");
        const ids = (regs ?? []).map((r: { team_id: string }) => r.team_id);
        for (let i = 0; i < ids.length; i += 2) pairs.push([ids[i], ids[i + 1] ?? null]);
      }
      if (!pairs.length) return "No hay cruces para generar.";
      const ida = pairs.map(([h, a], i) => ({ home: h as string, away: a as string, slot: i + 1 }));
      rounds = [ida];
      if (phase.legs === 2) rounds.push(ida.map((m) => ({ home: m.away, away: m.home, slot: m.slot })));
      if (started.length) return "La fase eliminatoria ya inició: no se regenera automáticamente (RN-07).";
    }

    const venueList = ((venues ?? []) as Venue[]).filter((v) => vs.includes(v.id));
    const sched = scheduleRounds(rounds.map((rd) => rd.map((m) => ({ home: m.home, away: m.away }))), {
      start, times: times.split(",").map((x) => x.trim()).filter(Boolean), venues: venueList, weekdays: days,
    });
    const prefix = PHASE_PREFIX(phase);
    const flat = rounds.flat();
    if (removable.length) must(await s.from("matches").delete().in("id", removable));
    const startN = started.length;
    const rows = sched.map((m, i) => ({
      tournament_id: t.id, phase_id: phase.id, round: m.round, group_name: flat[i].group ?? null, bracket_slot: flat[i].slot ?? null,
      code: isKO ? `${prefix}-${String(i + 1).padStart(2, "0")}` : `G-${flat[i].group}${startN + i + 1}`,
      home_team_id: m.home ?? null, away_team_id: m.away ?? null, scheduled_at: m.scheduled_at, venue_id: m.venue_id, field: m.field, published: false,
    }));
    if (rows.length) must(await s.from("matches").insert(rows));
    onDone();
  };

  return (
    <FormDialog open title={`Generar fixture · ${phase.name}`} onOpenChange={(o) => !o && onClose()} submitLabel="Generar" onSubmit={run} width={600}>
      {isKO
        ? <Info>{prev ? `Los cruces se generan desde los clasificados oficiales de «${prev.name}» (1.° A vs 2.° B, 1.° B vs 2.° A…). Si aún no hay ganadores, quedan «Por definir».` : "Se emparejan los equipos aprobados en orden."}</Info>
        : <Info>Todos contra todos por grupo ({phase.legs === 2 ? "ida y vuelta" : "1 vuelta"}). Se conservan partidos jugados o en curso; el resto se regenera.</Info>}
      <Field label="Primera fecha" required><Input type="date" value={start} onChange={(_, d) => setStart(d.value)} /></Field>
      <Field label="Días de juego">
        <Row>{DAYS.map((d, i) => <Checkbox key={d} label={d} checked={days.includes(i)} onChange={(_, x) => setDays(x.checked ? [...days, i] : days.filter((y) => y !== i))} />)}</Row>
      </Field>
      <Field label="Horarios (separados por coma)"><Input value={times} onChange={(_, d) => setTimes(d.value)} /></Field>
      <Field label="Sedes">
        {((venues ?? []) as Venue[]).length === 0 ? <Text size={200}>No hay sedes registradas (pestaña Sedes y canchas). Los partidos quedarán sin sede.</Text> :
          <Row>{((venues ?? []) as Venue[]).map((v) => <Checkbox key={v.id} label={`${v.name} (${v.fields} canchas)`} checked={vs.includes(v.id)} onChange={(_, x) => setVs(x.checked ? [...vs, v.id] : vs.filter((y) => y !== v.id))} />)}</Row>}
      </Field>
      <Text size={200}>Los partidos quedan «Sin publicar» hasta que confirmes la publicación en Calendario.</Text>
    </FormDialog>
  );
}
