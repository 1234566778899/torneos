import type { Match, Phase, Standing } from "./types";

/** Round robin por método del círculo. Devuelve rondas de pares [local, visita]. */
export function roundRobin(teams: string[], legs = 1): [string, string][][] {
  const list = [...teams];
  if (list.length < 2) return [];
  if (list.length % 2) list.push("BYE");
  const n = list.length;
  const rounds: [string, string][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = list[i], b = list[n - 1 - i];
      if (a !== "BYE" && b !== "BYE") pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    list.splice(1, 0, list.pop()!); // rotar dejando fijo el primero
  }
  if (legs === 2) return [...rounds, ...rounds.map((rd) => rd.map(([a, b]) => [b, a] as [string, string]))];
  return rounds;
}

export function shuffle<T>(a: T[]): T[] {
  const x = [...a];
  for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; }
  return x;
}

export const GROUP_NAMES = "ABCDEFGHIJKLMNOP".split("");

export type DrawTeam = { id: string; name: string; pot: number; club?: string | null; district?: string | null };
export type DrawRules = { oneSeedPerGroup: boolean; clubApart: boolean; maxPerDistrict: number | null };

/** Sorteo por bombos con restricciones. Devuelve {teamId: grupo} o un error si es incompatible. */
export function drawGroups(teams: DrawTeam[], groups: number, rules: DrawRules): { result?: Record<string, string>; error?: string } {
  const names = GROUP_NAMES.slice(0, groups);
  const size = Math.ceil(teams.length / groups);
  const seeds = teams.filter((t) => t.pot === 1);
  if (rules.oneSeedPerGroup && seeds.length > groups) return { error: `Hay ${seeds.length} cabezas de serie para ${groups} grupos.` };
  if (rules.maxPerDistrict) {
    const byDistrict: Record<string, number> = {};
    teams.forEach((t) => { if (t.district) byDistrict[t.district] = (byDistrict[t.district] ?? 0) + 1; });
    const over = Object.entries(byDistrict).find(([, n]) => n > rules.maxPerDistrict! * groups);
    if (over) return { error: `Incompatibilidad: con ${over[1]} equipos de ${over[0]} no se puede cumplir «Máx. ${rules.maxPerDistrict} por distrito». Desactiva la restricción o ajusta bombos.` };
  }
  const pots = [...new Set(teams.map((t) => t.pot))].sort();
  for (let attempt = 0; attempt < 500; attempt++) {
    const res: Record<string, string> = {};
    const members: Record<string, DrawTeam[]> = Object.fromEntries(names.map((g) => [g, []]));
    let ok = true;
    for (const pot of pots) {
      for (const t of shuffle(teams.filter((x) => x.pot === pot))) {
        const candidates = shuffle(names).filter((g) => {
          const m = members[g];
          if (m.length >= size) return false;
          if (rules.oneSeedPerGroup && pot === 1 && m.some((x) => x.pot === 1)) return false;
          if (rules.clubApart && t.club && m.some((x) => x.club && x.club === t.club)) return false;
          if (rules.maxPerDistrict && t.district && m.filter((x) => x.district === t.district).length >= rules.maxPerDistrict) return false;
          return true;
        }).sort((a, b) => members[a].length - members[b].length);
        if (!candidates.length) { ok = false; break; }
        members[candidates[0]].push(t); res[t.id] = candidates[0];
      }
      if (!ok) break;
    }
    if (ok) return { result: res };
  }
  return { error: "No se encontró una distribución que cumpla todas las restricciones. Desactiva alguna o ajusta bombos." };
}

/** Ordena una tabla aplicando los criterios de desempate configurados. */
export function sortStandings(rows: Standing[], tiebreakers: string[], matches: Match[], cards: Record<string, number> = {}): (Standing & { tieNote?: string; pendingTie?: boolean })[] {
  const h2h = (a: Standing, b: Standing) => {
    const ms = matches.filter((m) => ["validado", "walkover"].includes(m.status) &&
      ((m.home_team_id === a.team_id && m.away_team_id === b.team_id) || (m.home_team_id === b.team_id && m.away_team_id === a.team_id)));
    let pa = 0, pb = 0, ga = 0, gb = 0;
    for (const m of ms) {
      const ah = m.home_team_id === a.team_id;
      const sa = (ah ? m.home_score : m.away_score) ?? 0, sb2 = (ah ? m.away_score : m.home_score) ?? 0;
      ga += sa; gb += sb2;
      if (sa > sb2) pa += 3; else if (sa < sb2) pb += 3; else { pa++; pb++; }
    }
    return { pts: pb - pa, dg: gb - ga };
  };
  const notes: Record<string, string> = {};
  const pending: Record<string, boolean> = {};
  const sorted = [...rows].sort((a, b) => {
    if (b.pts !== a.pts) return b.pts - a.pts;
    for (const k of tiebreakers) {
      let d = 0;
      if (k === "h2h_pts") d = h2h(a, b).pts;
      else if (k === "h2h_dg") d = h2h(a, b).dg;
      else if (k === "dg") d = b.dg - a.dg;
      else if (k === "gf") d = b.gf - a.gf;
      else if (k === "fair_play") d = (cards[a.team_id] ?? 0) - (cards[b.team_id] ?? 0);
      else if (k === "sorteo") continue;
      if (d !== 0) {
        const winner = d < 0 ? a : b, loser = d < 0 ? b : a;
        const lbl: Record<string, string> = { h2h_pts: "H2H", h2h_dg: "DG H2H", dg: "DG", gf: "GF", fair_play: "fair play" };
        notes[winner.team_id] = `Desempate: ${lbl[k]}`;
        notes[loser.team_id] = notes[loser.team_id] ?? `Desempate: ${lbl[k]}`;
        return d;
      }
    }
    if (a.pj > 0) { pending[a.team_id] = true; pending[b.team_id] = true; }
    return a.team_name.localeCompare(b.team_name);
  });
  return sorted.map((r) => ({ ...r, tieNote: notes[r.team_id], pendingTie: pending[r.team_id] }));
}

/** Ganador de una llave (1 o 2 partidos). null si aún no está definida. */
export function tieWinner(legs: Match[]): string | null {
  const done = legs.filter((m) => ["validado", "walkover"].includes(m.status));
  if (!legs.length || done.length < legs.length) return null;
  const first = legs[0];
  const A = first.home_team_id!, B = first.away_team_id!;
  let ga = 0, gb = 0;
  for (const m of legs) {
    if (m.home_team_id === A) { ga += m.home_score ?? 0; gb += m.away_score ?? 0; }
    else { ga += m.away_score ?? 0; gb += m.home_score ?? 0; }
  }
  if (ga !== gb) return ga > gb ? A : B;
  const last = legs[legs.length - 1];
  if (last.home_pens == null || last.away_pens == null) return null;
  const lastHomeIsA = last.home_team_id === A;
  const pa = lastHomeIsA ? last.home_pens : last.away_pens;
  const pb = lastHomeIsA ? last.away_pens : last.home_pens;
  return pa > pb ? A : B;
}

/** Cruces de eliminación desde clasificados de grupos: 1.° A vs 2.° B, 1.° B vs 2.° A, … */
export function crossings(qualified: Record<string, string[]>): [string, string][] {
  const groups = Object.keys(qualified).sort();
  const pairs: [string, string][] = [];
  for (let i = 0; i < groups.length; i += 2) {
    const g1 = qualified[groups[i]], g2 = qualified[groups[i + 1]] ?? [];
    if (g2.length) {
      pairs.push([g1[0], g2[1] ?? g2[0]]);
      pairs.push([g2[0], g1[1] ?? g1[0]]);
    } else if (g1.length >= 2) pairs.push([g1[0], g1[1]]);
  }
  return pairs.filter(([a, b]) => a && b);
}

export const PHASE_PREFIX = (p: Pick<Phase, "format" | "name">) =>
  p.format === "final" ? "F" : /semi/i.test(p.name) ? "SF" : /cuart/i.test(p.name) ? "CF" : /octav/i.test(p.name) ? "OF" : p.format === "eliminacion" ? "E" : "G";

/** Programa partidos en fechas: una jornada por semana, horarios y sedes rotando. */
export function scheduleRounds(
  rounds: { home: string; away: string }[][], opts: { start: string; times: string[]; venues: { id: string; fields: number }[]; weekdays: number[] },
) {
  const out: { round: number; home: string; away: string; scheduled_at: string; venue_id: string | null; field: string | null }[] = [];
  const start = new Date(opts.start + "T00:00:00-05:00");
  const slots: { venue: string | null; field: string | null; time: string; dayOffset: number }[] = [];
  const days = opts.weekdays.length ? opts.weekdays : [6];
  const firstDays = days.map((wd) => (wd - start.getUTCDay() + 7) % 7).sort((a, b) => a - b);
  for (const off of firstDays) for (const time of opts.times) {
    if (!opts.venues.length) slots.push({ venue: null, field: null, time, dayOffset: off });
    for (const v of opts.venues) for (let f = 1; f <= Math.max(1, v.fields); f++) slots.push({ venue: v.id, field: `C${f}`, time, dayOffset: off });
  }
  rounds.forEach((rd, r) => {
    rd.forEach((m, i) => {
      const s = slots[i % slots.length];
      const extraWeeks = Math.floor(i / slots.length);
      const d = new Date(start.getTime() + (s.dayOffset + (r + extraWeeks) * 7) * 864e5);
      const [hh, mm] = s.time.split(":").map(Number);
      const iso = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hh + 5, mm)).toISOString();
      out.push({ round: r + 1, home: m.home, away: m.away, scheduled_at: iso, venue_id: s.venue, field: s.field });
    });
  });
  return out;
}

/** Conflictos: misma cancha/hora, mismo árbitro/hora, descanso insuficiente de un equipo. */
export function findConflicts(matches: Match[], minRestHours = 48, durationMin = 105) {
  const conflicts: Record<string, string[]> = {};
  const add = (id: string, msg: string) => { (conflicts[id] ??= []).includes(msg) || conflicts[id].push(msg); };
  const active = matches.filter((m) => m.scheduled_at && !["aplazado", "suspendido", "walkover"].includes(m.status));
  for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) {
    const a = active[i], b = active[j];
    const ta = new Date(a.scheduled_at!).getTime(), tb = new Date(b.scheduled_at!).getTime();
    const overlap = Math.abs(ta - tb) < durationMin * 60000;
    if (overlap && a.venue_id && a.venue_id === b.venue_id && (a.field ?? "") === (b.field ?? "")) { add(a.id, "Cancha ocupada"); add(b.id, "Cancha ocupada"); }
    if (overlap && a.referee_user_id && a.referee_user_id === b.referee_user_id) { add(a.id, `Árbitro ${a.referee_name} en dos partidos`); add(b.id, `Árbitro ${b.referee_name} en dos partidos`); }
    const shared = [a.home_team_id, a.away_team_id].filter((x) => x && (x === b.home_team_id || x === b.away_team_id));
    if (shared.length && Math.abs(ta - tb) < minRestHours * 3600000) { add(a.id, `Descanso < ${minRestHours} h`); add(b.id, `Descanso < ${minRestHours} h`); }
  }
  return conflicts;
}
