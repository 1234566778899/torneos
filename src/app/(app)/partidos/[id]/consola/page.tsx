"use client";

import { Button, Card, Text, Title1, tokens } from "@fluentui/react-components";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { MATCH_SEL } from "../../../fixture/Calendario";
import { EventDialog, PenaltiesDialog, recomputeScore } from "../../dialogs";
import { useApp } from "@/components/AppContext";
import { DataTable, FormDialog, Info, Loading, PageHeader, Row, Section, Stack, StatusBadge, useNotify } from "@/components/ui";
import { sb, useQuery } from "@/lib/hooks";
import type { Match, MatchEvent, Player } from "@/lib/types";
import { Textarea } from "@fluentui/react-components";

const ICON: Record<string, string> = { gol: "⚽", penal: "⚽ (p)", autogol: "⚽ (ag)", amarilla: "🟨", roja: "🟥", sustitucion: "⇄", incidencia: "⚠" };
const PERIODS = ["1.º tiempo", "Descanso", "2.º tiempo", "Prórroga 1", "Prórroga 2", "Penales"];

export default function Consola() {
  const { id } = useParams<{ id: string }>();
  const app = useApp();
  const notify = useNotify();
  const { data, reload, setData } = useQuery(() => sb().from("matches").select(MATCH_SEL + ", tournaments(config, walkover_score)").eq("id", id).single(), [id]);
  const m = data as (Match & { tournaments: { config: Record<string, number | string> } }) | null;
  const { data: evs, reload: reloadEv } = useQuery(() => sb().from("match_events").select("*").eq("match_id", id).order("minute", { ascending: false }).order("created_at", { ascending: false }), [id]);
  const { data: players } = useQuery(async () => m ? sb().from("players").select("*").in("team_id", [m.home_team_id, m.away_team_id].filter(Boolean) as string[]).eq("active", true).order("number") : null, [m?.home_team_id, m?.away_team_id]);
  const { data: lineups } = useQuery(() => sb().from("lineups").select("*").eq("match_id", id), [id]);
  const [dlg, setDlg] = useState<{ kind: string; event?: MatchEvent } | null>(null);
  const [pens, setPens] = useState(false);
  const [suspend, setSuspend] = useState(false);
  const [obs, setObs] = useState("");
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);

  const events = (evs ?? []) as MatchEvent[];
  const ps = (players ?? []) as Player[];
  const onField = useMemo(() => {
    const set = new Set<string>(((lineups ?? []) as { player_id: string; starter: boolean }[]).filter((l) => l.starter).map((l) => l.player_id));
    for (const e of [...events].reverse()) {
      if (e.type === "sustitucion") { if (e.player_out_id) set.delete(e.player_out_id); if (e.player_id) set.add(e.player_id); }
      if (e.type === "roja" && e.player_id) set.delete(e.player_id);
    }
    return set;
  }, [lineups, events]);

  if (!m) return <Loading />;
  const cfg = m.tournaments?.config ?? {};
  const dur = Number(cfg.duration ?? 45);
  const elapsed = (m.clock_offset_sec ?? 0) + (m.clock_started_at ? Math.floor((now - new Date(m.clock_started_at).getTime()) / 1000) : 0);
  const minute = Math.floor(elapsed / 60) + 1;
  const clock = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;
  const canEdit = m.status !== "validado" && (app.isOrgAdmin || m.referee_user_id === app.userId);
  const subsUsed = (team: string | null) => events.filter((e) => e.type === "sustitucion" && e.team_id === team).length;
  const pName = (pid: string | null) => { const p = ps.find((x) => x.id === pid); return p ? `${p.first_name} ${p.last_name}${p.number ? ` (${p.number})` : ""}` : "—"; };
  const tName = (tid: string | null) => (tid === m.home_team_id ? m.home?.name : m.away?.name);

  const update = async (patch: Partial<Match>, msg?: string) => {
    const { data: d, error } = await sb().from("matches").update(patch).eq("id", m.id).select(MATCH_SEL + ", tournaments(config, walkover_score)").single();
    if (error) return notify(error.message, "error");
    setData(d as typeof m); if (msg) notify(msg);
  };
  const start = (period: string, baseMin: number) => update({ status: "en_curso", period, clock_started_at: new Date().toISOString(), clock_offset_sec: baseMin * 60 }, `${period} iniciado`);
  const pause = () => update({ clock_started_at: null, clock_offset_sec: elapsed }, "Reloj pausado");
  const resume = () => update({ clock_started_at: new Date().toISOString() }, "Reloj reanudado");
  const finish = async () => {
    await recomputeScore(m);
    await update({ status: "finalizado", clock_started_at: null, clock_offset_sec: elapsed, period: "Final", history: [...(m.history ?? []), { at: new Date().toISOString(), text: "Acta presentada por el árbitro · pendiente de validación" }] }, "Partido finalizado: acta enviada a validación");
  };
  const del = async (e: MatchEvent) => { await sb().from("match_events").delete().eq("id", e.id); await recomputeScore(m); reloadEv(); reload(); };

  return (
    <>
      <PageHeader crumbs={`Mis partidos / ${m.code}`} title="Consola del partido" badge={m.status}
        actions={<>
          <Link href={`/portal/partido/${m.id}`} target="_blank"><Button appearance="subtle">Ver en portal</Button></Link>
          {app.isOrgAdmin && ["finalizado", "validado"].includes(m.status) && <Link href={`/partidos/${m.id}`}><Button>Acta</Button></Link>}
        </>} />
      {!canEdit && <Info intent="warning">{m.status === "validado" ? "El acta ya fue validada: el resultado es oficial y solo el organizador puede rectificarlo." : "Solo el árbitro asignado o el organizador pueden registrar eventos."}</Info>}
      <Stack>
        <Card style={{ padding: 20 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", gap: 16, textAlign: "center" }}>
            <Text size={600} weight="semibold">{m.home?.name ?? "Local"}</Text>
            <div>
              <Title1 style={{ fontSize: 56, lineHeight: "64px" }}>{m.home_score ?? 0} – {m.away_score ?? 0}</Title1>
              {m.home_pens != null && <Text block>Penales {m.home_pens}-{m.away_pens}</Text>}
              <Text block size={400}>{m.period ?? "Sin iniciar"} · <span className="mono">{clock}</span> {m.clock_started_at ? "▶" : "⏸"}</Text>
              <StatusBadge status={m.status} />
            </div>
            <Text size={600} weight="semibold">{m.away?.name ?? "Visita"}</Text>
          </div>
        </Card>
        {canEdit && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 16 }}>
            <Section title="Registrar evento">
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8 }}>
                {[["gol", "⚽ Gol"], ["autogol", "Autogol"], ["amarilla", "🟨 Amarilla"], ["roja", "🟥 Roja"], ["sustitucion", "⇄ Sustitución"], ["incidencia", "⚠ Incidencia"]].map(([k, l]) => (
                  <Button key={k} size="large" onClick={() => setDlg({ kind: k })} disabled={m.status !== "en_curso" && !app.isOrgAdmin}>{l}</Button>
                ))}
              </div>
              <Text size={200}>Sustituciones: {m.home?.name} {subsUsed(m.home_team_id)} · {m.away?.name} {subsUsed(m.away_team_id)} de {cfg.subs ?? 5}</Text>
            </Section>
            <Section title="Control del tiempo">
              <Row>
                {m.status === "programado" && <Button appearance="primary" onClick={() => start(PERIODS[0], 0)}>Iniciar partido</Button>}
                {m.status === "en_curso" && (m.clock_started_at ? <Button onClick={pause}>Pausar</Button> : <Button onClick={resume}>Reanudar</Button>)}
                {m.status === "en_curso" && m.period === PERIODS[0] && <Button onClick={() => update({ period: "Descanso", clock_started_at: null, clock_offset_sec: dur * 60 })}>Fin 1.º tiempo</Button>}
                {m.status === "en_curso" && m.period === "Descanso" && <Button appearance="primary" onClick={() => start(PERIODS[2], dur)}>Iniciar 2.º tiempo</Button>}
                {m.status === "en_curso" && m.period === PERIODS[2] && m.phases?.extra_time && <Button onClick={() => start(PERIODS[3], dur * 2)}>Prórroga</Button>}
                {m.status === "en_curso" && m.phases?.penalties && <Button onClick={() => setPens(true)}>Penales</Button>}
                {m.status === "en_curso" && <Button appearance="primary" onClick={finish}>Finalizar partido</Button>}
                {["programado", "en_curso"].includes(m.status) && <Button appearance="subtle" onClick={() => setSuspend(true)}>Suspender / abandono</Button>}
              </Row>
              <Text size={200}>Partido: {cfg.periods ?? 2} × {dur} min · descanso {cfg.rest ?? 15} min. El minuto se calcula con el reloj; puedes ajustarlo en cada evento.</Text>
            </Section>
          </div>
        )}
        <Section title="Eventos" actions={<StatusBadge status={m.status === "validado" ? "validado" : "pendiente"} text={m.status === "validado" ? "Oficial" : "Provisional"} />}>
          <DataTable<MatchEvent> rows={evs ? events : null} empty="Sin eventos todavía." columns={[
            { key: "min", label: "Min", render: (e) => `${e.minute}′` },
            { key: "t", label: "Evento", render: (e) => `${ICON[e.type]} ${e.type === "sustitucion" ? "Sustitución" : e.type[0].toUpperCase() + e.type.slice(1)}` },
            { key: "team", label: "Equipo", render: (e) => tName(e.team_id) ?? "—" },
            { key: "p", label: "Detalle", render: (e) => e.type === "sustitucion" ? `Sale ${pName(e.player_out_id)} · Entra ${pName(e.player_id)}` : e.type === "incidencia" ? e.note : `${pName(e.player_id)}${e.assist_player_id ? ` (asist. ${pName(e.assist_player_id)})` : ""}${e.note ? " · " + e.note : ""}` },
            { key: "a", label: "", render: (e) => canEdit && <Row gap={4}><Button size="small" onClick={() => setDlg({ kind: e.type, event: e })}>Editar</Button><Button size="small" appearance="subtle" onClick={() => del(e)}>Eliminar</Button></Row> },
          ]} />
        </Section>
      </Stack>
      {dlg && <EventDialog m={m} kind={dlg.kind} event={dlg.event} minute={Math.min(minute, 200)} period={m.period ?? PERIODS[0]} players={ps} onField={onField} onClose={() => setDlg(null)} onDone={() => { reloadEv(); reload(); }} />}
      {pens && <PenaltiesDialog m={m} onClose={() => setPens(false)} onDone={reload} />}
      {suspend && (
        <FormDialog open title="Suspender partido" onOpenChange={setSuspend} submitLabel="Suspender" danger
          onSubmit={async () => { if (!obs.trim()) return "Describe el motivo"; await update({ status: "suspendido", clock_started_at: null, clock_offset_sec: elapsed, observations: obs, history: [...(m.history ?? []), { at: new Date().toISOString(), text: `Suspendido: ${obs}` }] }, "Partido suspendido"); }}>
          <Textarea value={obs} onChange={(_, d) => setObs(d.value)} placeholder="Motivo (clima, invasión de campo, falta de garantías…)" />
          <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>El organizador resolverá el resultado (reprogramación o walkover).</Text>
        </FormDialog>
      )}
    </>
  );
}
