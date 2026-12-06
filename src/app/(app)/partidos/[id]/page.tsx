"use client";

import { Button, Text, Textarea, tokens } from "@fluentui/react-components";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { MATCH_SEL } from "../../fixture/Calendario";
import { RectifyDialog, WalkoverDialog } from "../dialogs";
import { advanceBracket } from "../../fixture/Generate";
import { useApp } from "@/components/AppContext";
import { DataTable, FormDialog, Info, KV, Loading, PageHeader, Row, Section, Stack, useNotify } from "@/components/ui";
import { fmtDateTime, fmtShort, fmtTime } from "@/lib/format";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Match, MatchEvent, Player, Tournament } from "@/lib/types";

const ICON: Record<string, string> = { gol: "⚽", penal: "⚽p", autogol: "⚽ag", amarilla: "🟨", roja: "🟥", sustitucion: "⇄" };

export default function Page() { return <Suspense><Acta /></Suspense>; }

function Acta() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const app = useApp();
  const notify = useNotify();
  const { data, reload } = useQuery(() => sb().from("matches").select(MATCH_SEL + ", tournaments(*)").eq("id", id).single(), [id]);
  const m = data as (Match & { tournaments: Tournament }) | null;
  const { data: evs } = useQuery(() => sb().from("match_events").select("*").eq("match_id", id).order("minute"), [id]);
  const { data: lu } = useQuery(() => sb().from("lineups").select("*, players(*)").eq("match_id", id), [id]);
  const [rect, setRect] = useState(params.get("rectificar") === "1");
  const [wo, setWo] = useState(false);
  const [ret, setRet] = useState(false);
  const [why, setWhy] = useState("");
  if (!m) return <Loading />;
  const events = (evs ?? []) as MatchEvent[];
  const lineups = (lu ?? []) as { team_id: string; starter: boolean; captain: boolean; players: Player }[];
  const goals = events.filter((e) => ["gol", "penal", "autogol"].includes(e.type));
  const pname = (pid: string | null) => { const l = lineups.find((x) => x.players?.id === pid); return l ? `${l.players.first_name[0]}. ${l.players.last_name.split(" ")[0]}` : "Jugador"; };

  const approve = async () => {
    const { error } = await sb().from("matches").update({ status: "validado", validated_at: new Date().toISOString(), history: [...(m.history ?? []), { at: new Date().toISOString(), text: `Acta aprobada por ${app.profile?.full_name}` }] }).eq("id", m.id);
    if (error) return notify(error.message, "error");
    await advanceBracket(m.tournaments);
    notify("Acta aprobada: el resultado es oficial"); reload();
  };

  const LineupTable = ({ teamId, name }: { teamId: string | null; name?: string }) => {
    const rows = lineups.filter((l) => l.team_id === teamId).sort((a, b) => Number(b.starter) - Number(a.starter) || (a.players.number ?? 99) - (b.players.number ?? 99));
    const extra = events.filter((e) => e.team_id === teamId && e.player_id && !rows.some((r) => r.players.id === e.player_id));
    return (
      <Section title={`Alineación · ${name ?? ""}`}>
        <DataTable rows={rows.map((r) => ({ ...r, id: r.players.id }))} empty={extra.length ? "Alineación no enviada; ver eventos" : "Alineación no enviada"} columns={[
          { key: "n", label: "N.º", render: (r) => r.players.number ?? "—" },
          { key: "p", label: "Jugador", render: (r) => `${r.players.first_name} ${r.players.last_name}${r.starter ? "" : " (S)"}${r.captain ? " (C)" : ""}` },
          { key: "e", label: "Eventos", render: (r) => events.filter((e) => e.player_id === r.players.id || e.player_out_id === r.players.id).map((e) => `${ICON[e.type] ?? ""} ${e.minute}′`).join(" ") || "" },
        ]} />
      </Section>
    );
  };

  return (
    <>
      <PageHeader crumbs={`Partidos / ${m.code}`} title={`Acta del partido · ${m.code}`} badge={m.status}
        actions={app.isOrgAdmin && <>
          {m.status === "finalizado" && <><Button onClick={() => setRet(true)}>Devolver al árbitro</Button><Button appearance="primary" onClick={approve}>Aprobar acta</Button></>}
          {m.status === "validado" && <Button onClick={() => setRect(true)}>Rectificar resultado</Button>}
          {["programado", "aplazado", "suspendido"].includes(m.status) && <Button onClick={() => setWo(true)}>Walkover</Button>}
          <Link href={`/partidos/${m.id}/consola`}><Button appearance="subtle">Consola</Button></Link>
        </>} />
      <Stack>
        <Section>
          <KV items={[
            ["Encuentro", <strong key="e">{m.home?.name} {m.home_score ?? "–"} – {m.away_score ?? "–"} {m.away?.name}{m.home_pens != null ? ` (penales ${m.home_pens}-${m.away_pens})` : ""}</strong>],
            ["Fase", `${m.phases?.name ?? "—"}${m.group_name ? ` · Grupo ${m.group_name}` : ""} · Jornada ${m.round}`],
            ["Fecha", `${fmtShort(m.scheduled_at)}${m.validated_at ? ` · validado ${fmtTime(m.validated_at)}` : ""}`],
            ["Sede", `${m.venues?.name ?? "—"} ${m.field ?? ""}`], ["Árbitro", m.referee_name ?? "Sin asignar"],
          ]} />
        </Section>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 16 }}>
          <LineupTable teamId={m.home_team_id} name={m.home?.name} />
          <LineupTable teamId={m.away_team_id} name={m.away?.name} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 16 }}>
          <Section title="Resumen e incidencias">
            <KV items={[
              ["Goles", goals.map((g) => `${pname(g.player_id)} ${g.minute}′${g.type === "autogol" ? " (ag)" : g.type === "penal" ? " (p)" : ""}`).join(" · ") || "—"],
              ["Tarjetas", `${events.filter((e) => e.type === "amarilla").length} amarillas · ${events.filter((e) => e.type === "roja").length} rojas`],
              ["Sustituciones", String(events.filter((e) => e.type === "sustitucion").length)],
              ["Incidencias", events.filter((e) => e.type === "incidencia").map((e) => `${e.minute}′ ${e.note}`).join(" · ") || "—"],
              ["Observaciones", m.observations ?? "Sin incidentes."],
            ]} />
          </Section>
          <Section title="Historial del acta">
            {(m.history ?? []).map((h, i) => <Text key={i} size={200}><span style={{ color: tokens.colorNeutralForeground3 }}>{fmtDateTime(h.at)}</span> · {h.text}</Text>)}
            {!(m.history ?? []).length && <Text size={200}>Sin movimientos.</Text>}
          </Section>
        </div>
        <Info>El resultado es provisional hasta que el organizador apruebe el acta. Solo los resultados aprobados son oficiales y alimentan tabla y estadísticas.</Info>
      </Stack>
      {rect && <RectifyDialog m={m} onClose={() => setRect(false)} onDone={() => { reload(); notify("Resultado rectificado y auditado"); }} />}
      {wo && <WalkoverDialog t={m.tournaments} m={m} onClose={() => setWo(false)} onDone={reload} />}
      {ret && (
        <FormDialog open title="Devolver acta al árbitro" onOpenChange={setRet} submitLabel="Devolver"
          onSubmit={async () => {
            if (!why.trim()) return "Indica qué debe corregir";
            must(await sb().from("matches").update({ status: "en_curso", clock_started_at: null, history: [...(m.history ?? []), { at: new Date().toISOString(), text: `Acta devuelta: ${why}` }] }).eq("id", m.id));
            if (m.referee_user_id) await sb().rpc("notify_user", { p_user: m.referee_user_id, p_title: `Acta ${m.code} devuelta`, p_body: why, p_link: `/partidos/${m.id}/consola` });
            reload();
          }}>
          <Textarea value={why} onChange={(_, d) => setWhy(d.value)} placeholder="Falta registrar el gol del minuto 88…" />
        </FormDialog>
      )}
    </>
  );
}
