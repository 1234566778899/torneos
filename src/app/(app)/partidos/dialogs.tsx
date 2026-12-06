"use client";

import { Button, Checkbox, Dropdown, Field, Input, Option, Radio, RadioGroup, Text, Textarea, tokens } from "@fluentui/react-components";
import { useState } from "react";
import { FormDialog, Info, Row } from "@/components/ui";
import { must, sb } from "@/lib/hooks";
import type { Match, MatchEvent, Player, Tournament } from "@/lib/types";

/** Recalcula el marcador desde los eventos (goles, penales, autogoles). Idempotente. */
export async function recomputeScore(m: Match) {
  const { data } = await sb().from("match_events").select("type, team_id").eq("match_id", m.id).in("type", ["gol", "penal", "autogol"]);
  let h = 0, a = 0;
  for (const e of (data ?? []) as { type: string; team_id: string }[]) {
    const forHome = e.type === "autogol" ? e.team_id === m.away_team_id : e.team_id === m.home_team_id;
    if (forHome) h++; else a++;
  }
  await sb().from("matches").update({ home_score: h, away_score: a }).eq("id", m.id);
  return { h, a };
}

export function WalkoverDialog({ t, m, onClose, onDone }: { t: Tournament; m: Match; onClose: () => void; onDone: () => void }) {
  const [absent, setAbsent] = useState<string>(m.away_team_id ?? "");
  const [obs, setObs] = useState("No se presentó tras 15 min de tolerancia.");
  const [sanction, setSanction] = useState(true);
  const [w, l] = t.walkover_score.split("-").map(Number);
  const absentHome = absent === m.home_team_id;
  const hs = absentHome ? l : w, as = absentHome ? w : l;
  return (
    <FormDialog open title="Resolver incomparecencia" onOpenChange={(o) => !o && onClose()} submitLabel="Aplicar walkover"
      onSubmit={async () => {
        if (!absent) return "Indica qué equipo no se presentó";
        must(await sb().from("matches").update({ status: "walkover", walkover_absent_team_id: absent, home_score: hs, away_score: as, observations: obs,
          history: [...(m.history ?? []), { at: new Date().toISOString(), text: `Walkover: no se presentó ${absentHome ? m.home?.name : m.away?.name}` }] }).eq("id", m.id));
        if (sanction) await sb().from("sanctions").insert({ tournament_id: t.id, team_id: absent, person_name: absentHome ? m.home?.name : m.away?.name, origin: `Incomparecencia ${m.code}`, type: "Multa / descuento", matches: 0, status: "vigente", basis: "Reglamento · incomparecencia" });
        onDone();
      }}>
      <Text weight="semibold">{m.code} · {m.home?.name} vs {m.away?.name}</Text>
      <Field label="Equipo que no se presentó" required>
        <Dropdown value={absent === m.home_team_id ? m.home?.name : m.away?.name} onOptionSelect={(_, d) => setAbsent(d.optionValue!)}>
          <Option value={m.home_team_id!}>{m.home?.name ?? ""}</Option><Option value={m.away_team_id!}>{m.away?.name ?? ""}</Option>
        </Dropdown>
      </Field>
      <Row justify="center" gap={16}><Text size={500}>{m.home?.name}</Text><Text size={600} weight="bold">{hs} – {as}</Text><Text size={500}>{m.away?.name}</Text></Row>
      <Text size={200}>Marcador administrativo configurado en el torneo. No suma a goleadores.</Text>
      <Field label="Observaciones"><Textarea value={obs} onChange={(_, d) => setObs(d.value)} /></Field>
      <Checkbox checked={sanction} onChange={(_, d) => setSanction(!!d.checked)} label="Aplicar sanción disciplinaria según reglamento" />
    </FormDialog>
  );
}

export function RectifyDialog({ m, onClose, onDone }: { m: Match; onClose: () => void; onDone: () => void }) {
  const [h, setH] = useState(m.home_score ?? 0);
  const [a, setA] = useState(m.away_score ?? 0);
  const [ev, setEv] = useState("");
  const [reason, setReason] = useState("");
  return (
    <FormDialog open title="Rectificar resultado oficial" onOpenChange={(o) => !o && onClose()} submitLabel="Confirmar rectificación" danger
      onSubmit={async () => {
        if (!reason.trim()) return "La rectificación exige motivo o resolución";
        must(await sb().from("matches").update({ home_score: h, away_score: a,
          history: [...(m.history ?? []), { at: new Date().toISOString(), text: `Rectificación ${m.home_score}-${m.away_score} → ${h}-${a}${ev ? " · " + ev : ""} · ${reason}` }] }).eq("id", m.id));
        onDone();
      }}>
      <Text weight="semibold">{m.code} · {m.home?.name} vs {m.away?.name}</Text>
      <Row justify="space-between"><Text>Marcador actual</Text><Text weight="bold">{m.home_score} – {m.away_score}</Text></Row>
      <Row><Text>Marcador corregido *</Text><Input type="number" value={String(h)} onChange={(_, d) => setH(Number(d.value))} style={{ width: 70 }} /><Text>–</Text><Input type="number" value={String(a)} onChange={(_, d) => setA(Number(d.value))} style={{ width: 70 }} /></Row>
      <Field label="Evento corregido"><Input value={ev} onChange={(_, d) => setEv(d.value)} placeholder="Gol 88′ no registrado" /></Field>
      <Field label="Motivo / resolución" required><Textarea value={reason} onChange={(_, d) => setReason(d.value)} placeholder="Resolución R-012: revisión de video" /></Field>
      <Info intent="warning">Impacto: se recalcularán tabla y goleadores. Si la fase siguiente ya inició, se bloquea la regeneración automática y se requiere resolución expresa (RN-07).</Info>
    </FormDialog>
  );
}

export function PenaltiesDialog({ m, onClose, onDone }: { m: Match; onClose: () => void; onDone: () => void }) {
  const [home, setHome] = useState<(boolean | null)[]>([null, null, null, null, null]);
  const [away, setAway] = useState<(boolean | null)[]>([null, null, null, null, null]);
  const hs = home.filter(Boolean).length, as = away.filter(Boolean).length;
  const hRem = home.filter((x) => x === null).length, aRem = away.filter((x) => x === null).length;
  const decided = home.length === 5 ? (hs > as + aRem || as > hs + hRem) : (home.filter((x) => x !== null).length === away.filter((x) => x !== null).length && hs !== as);
  const winner = decided ? (hs > as ? m.home?.name : m.away?.name) : null;
  const row = (name: string | undefined, arr: (boolean | null)[], set: (x: (boolean | null)[]) => void) => (
    <Row justify="space-between">
      <Text weight="semibold" style={{ width: 150 }}>{name}</Text>
      <Row gap={4}>{arr.map((v, i) => (
        <Button key={i} size="small" shape="circular" style={{ minWidth: 34, background: v === true ? tokens.colorPaletteGreenBackground3 : v === false ? tokens.colorPaletteRedBackground3 : undefined, color: v === null ? undefined : "#fff" }}
          onClick={() => { const x = [...arr]; x[i] = v === null ? true : v ? false : null; set(x); }}>{v === null ? i + 1 : v ? "✓" : "✕"}</Button>
      ))}</Row>
      <Text size={500} weight="bold">{arr.filter(Boolean).length}</Text>
    </Row>
  );
  return (
    <FormDialog open title={`Tanda de penales · ${m.code}`} onOpenChange={(o) => !o && onClose()} submitLabel="Confirmar resultado"
      secondary={<Button onClick={() => { setHome([...home, null]); setAway([...away, null]); }}>+ Muerte súbita</Button>}
      onSubmit={async () => {
        if (!decided) return "La tanda aún no está definida";
        must(await sb().from("matches").update({ home_pens: hs, away_pens: as, period: "Penales" }).eq("id", m.id));
        onDone();
      }}>
      <Text>{m.home?.name} vs {m.away?.name} · Resultado reglamentario {m.home_score} – {m.away_score}. La tanda define al ganador y no se suma al marcador.</Text>
      {row(m.home?.name, home, setHome)}
      {row(m.away?.name, away, setAway)}
      <Text size={200}>Toca cada lanzamiento: 1.º clic = convertido, 2.º = fallado, 3.º = limpiar.</Text>
      {winner && <Info intent="success">Ganador: {winner} ({hs}-{as}).</Info>}
    </FormDialog>
  );
}

const TYPE_LABEL: Record<string, string> = { gol: "Gol", autogol: "Autogol", penal: "Gol de penal", amarilla: "Tarjeta amarilla", roja: "Tarjeta roja", sustitucion: "Sustitución", incidencia: "Incidencia" };

export function EventDialog({ m, kind, minute, period, players, onField, event, onClose, onDone }: {
  m: Match; kind: string; minute: number; period: string; players: Player[]; onField: Set<string>; event?: MatchEvent | null; onClose: () => void; onDone: () => void;
}) {
  const [teamId, setTeamId] = useState(event?.team_id ?? m.home_team_id ?? "");
  const [type, setType] = useState(event?.type ?? kind);
  const [min, setMin] = useState(event?.minute ?? minute);
  const [player, setPlayer] = useState(event?.player_id ?? "");
  const [assist, setAssist] = useState(event?.assist_player_id ?? "");
  const [out, setOut] = useState(event?.player_out_id ?? "");
  const [note, setNote] = useState(event?.note ?? "");
  const [key] = useState(() => crypto.randomUUID());
  const teamPlayers = players.filter((p) => p.team_id === teamId);
  const inField = teamPlayers.filter((p) => onField.size === 0 || onField.has(p.id));
  const bench = teamPlayers.filter((p) => onField.size > 0 && !onField.has(p.id));
  const pName = (p: Player) => `#${p.number ?? "–"} ${p.first_name} ${p.last_name}`;
  const isGoal = ["gol", "autogol", "penal"].includes(type);
  const isCard = ["amarilla", "roja"].includes(type);

  return (
    <FormDialog open title={event ? "Editar evento" : `Registrar ${TYPE_LABEL[type]?.toLowerCase() ?? "evento"}`} onOpenChange={(o) => !o && onClose()}
      onSubmit={async () => {
        if (type !== "incidencia" && !player) return "Selecciona el jugador";
        if (type === "sustitucion" && !out) return "Selecciona quién sale";
        const row = { match_id: m.id, team_id: teamId, type, minute: min, period, player_id: player || null, assist_player_id: type === "gol" ? assist || null : null, player_out_id: type === "sustitucion" ? out : null, note: note || null };
        if (event) must(await sb().from("match_events").update(row).eq("id", event.id));
        else {
          const r = await sb().from("match_events").insert({ ...row, client_key: key });
          if (r.error && !r.error.message.includes("duplicate")) throw new Error(r.error.message);
        }
        if (type === "amarilla") {
          const { data: prev } = await sb().from("match_events").select("id").eq("match_id", m.id).eq("player_id", player).eq("type", "amarilla");
          if ((prev ?? []).length >= 2 && !event) await sb().from("match_events").insert({ match_id: m.id, team_id: teamId, type: "roja", minute: min, period, player_id: player, note: "Doble amarilla", client_key: key + "-dr" });
        }
        await recomputeScore(m);
        onDone();
      }}>
      <RadioGroup layout="horizontal" value={teamId} onChange={(_, d) => { setTeamId(d.value); setPlayer(""); setAssist(""); setOut(""); }}>
        <Radio value={m.home_team_id!} label={m.home?.name ?? "Local"} /><Radio value={m.away_team_id!} label={m.away?.name ?? "Visita"} />
      </RadioGroup>
      {isGoal && <RadioGroup layout="horizontal" value={type} onChange={(_, d) => setType(d.value)}><Radio value="gol" label="Gol" /><Radio value="autogol" label="Autogol" /><Radio value="penal" label="Penal" /></RadioGroup>}
      {isCard && <RadioGroup layout="horizontal" value={type} onChange={(_, d) => setType(d.value)}><Radio value="amarilla" label="Amarilla" /><Radio value="roja" label="Roja" /></RadioGroup>}
      <Row>
        <Field label="Minuto" required style={{ width: 100 }}><Input type="number" value={String(min)} onChange={(_, d) => setMin(Number(d.value))} /></Field>
        <Field label="Periodo" style={{ flex: 1 }}><Input value={period} disabled /></Field>
      </Row>
      {type === "sustitucion" ? <>
        <Field label="Sale" required><Dropdown placeholder="Jugador en campo" value={teamPlayers.find((p) => p.id === out) ? pName(teamPlayers.find((p) => p.id === out)!) : ""} onOptionSelect={(_, d) => setOut(d.optionValue!)}>{inField.map((p) => <Option key={p.id} value={p.id}>{pName(p)}</Option>)}</Dropdown></Field>
        <Field label="Entra" required><Dropdown placeholder="Suplente" value={teamPlayers.find((p) => p.id === player) ? pName(teamPlayers.find((p) => p.id === player)!) : ""} onOptionSelect={(_, d) => setPlayer(d.optionValue!)}>{(bench.length ? bench : teamPlayers).map((p) => <Option key={p.id} value={p.id}>{pName(p)}</Option>)}</Dropdown></Field>
      </> : type !== "incidencia" && (
        <Field label={type === "autogol" ? "Jugador (de este equipo) que anotó en contra" : "Jugador"} required>
          <Dropdown placeholder="Selecciona" value={teamPlayers.find((p) => p.id === player) ? pName(teamPlayers.find((p) => p.id === player)!) : ""} onOptionSelect={(_, d) => setPlayer(d.optionValue!)}>{(isCard ? teamPlayers : inField).map((p) => <Option key={p.id} value={p.id}>{pName(p)}</Option>)}</Dropdown>
        </Field>
      )}
      {type === "gol" && <Field label="Asistencia"><Dropdown placeholder="(opcional)" value={teamPlayers.find((p) => p.id === assist) ? pName(teamPlayers.find((p) => p.id === assist)!) : ""} onOptionSelect={(_, d) => setAssist(d.optionValue!)}><Option value="">Sin asistencia</Option>{inField.filter((p) => p.id !== player).map((p) => <Option key={p.id} value={p.id}>{pName(p)}</Option>)}</Dropdown></Field>}
      {(type === "incidencia" || isCard) && <Field label={type === "incidencia" ? "Descripción" : "Motivo"}><Textarea value={note} onChange={(_, d) => setNote(d.value)} /></Field>}
      <Info>Solo aparecen jugadores alineados y en campo. El evento se guarda una sola vez aunque se pulse varias veces.</Info>
    </FormDialog>
  );
}
