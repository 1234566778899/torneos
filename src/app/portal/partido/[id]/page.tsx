"use client";

import { Badge, Button, Card, Dropdown, Field, Input, Option, Text, Textarea, Title1, tokens } from "@fluentui/react-components";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { MATCH_SEL } from "@/app/(app)/fixture/Calendario";
import { FormDialog, Loading, Row, Section, Stack, useNotify } from "@/components/ui";
import { fmtShort, label } from "@/lib/format";
import { sb, useQuery } from "@/lib/hooks";
import type { Match, MatchEvent } from "@/lib/types";

const ICON: Record<string, string> = { gol: "⚽", penal: "⚽ (p)", autogol: "⚽ (a.g.)", amarilla: "🟨", roja: "🟥", sustitucion: "🔄", incidencia: "ℹ️" };

export default function PartidoEnVivo() {
  const { id } = useParams<{ id: string }>();
  const notify = useNotify();
  const { data: md, reload } = useQuery(() => sb().from("matches").select(MATCH_SEL + ", tournaments(id, name, org_id)").eq("id", id).single(), [id]);
  const { data: ed, reload: reloadE } = useQuery(() => sb().from("match_events").select("*").eq("match_id", id).order("minute").order("created_at"), [id]);
  const m = md as (Match & { tournaments: { id: string; name: string; org_id: string } }) | null;
  const teamIds = [m?.home_team_id, m?.away_team_id].filter(Boolean) as string[];
  const { data: pl } = useQuery(async () => teamIds.length ? sb().from("player_public").select("id, first_name, last_name, number").in("team_id", teamIds) : null, [teamIds.join()]);
  const [now, setNow] = useState(Date.now());
  const [rep, setRep] = useState(false);
  const [f, setF] = useState({ type: "Resultado incorrecto", description: "", email: "" });

  useEffect(() => {
    const ch = sb().channel(`live-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "matches", filter: `id=eq.${id}` }, () => reload())
      .on("postgres_changes", { event: "*", schema: "public", table: "match_events", filter: `match_id=eq.${id}` }, () => reloadE())
      .subscribe();
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => { sb().removeChannel(ch); clearInterval(iv); };
  }, [id]); // eslint-disable-line

  if (!m) return <Loading />;
  const players = new Map(((pl ?? []) as { id: string; first_name: string; last_name: string; number: number | null }[]).map((p) => [p.id, `${p.number != null ? p.number + ". " : ""}${p.first_name} ${p.last_name}`]));
  const events = (ed ?? []) as MatchEvent[];
  const live = m.status === "en_curso";
  const secs = m.clock_started_at ? Math.max(0, Math.floor((now - new Date(m.clock_started_at).getTime()) / 1000)) + (m.clock_offset_sec ?? 0) : m.clock_offset_sec ?? 0;
  const clock = `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
  const side = (e: MatchEvent) => (e.team_id === m.home_team_id ? "home" : "away");

  return (
    <Stack>
      <Text><Link href={`/portal/t/${m.tournaments.id}`}>{m.tournaments.name}</Link> · {m.phases?.name} {m.group_name ? `· Grupo ${m.group_name}` : ""} · {m.code}</Text>
      <Card style={{ padding: 24 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "center", gap: 16, textAlign: "center" }}>
          <Title1 as="h2" style={{ fontSize: 24 }}>{m.home?.name ?? "Por definir"}</Title1>
          <div>
            <Title1 style={{ fontSize: 48 }}>{m.home_score ?? 0} - {m.away_score ?? 0}</Title1>
            {m.home_pens != null && <Text block>Penales {m.home_pens} - {m.away_pens}</Text>}
            {live ? <Row justify="center"><Badge color="danger">EN VIVO</Badge><Text weight="semibold">{m.period ? `${label(m.period)} · ` : ""}{m.clock_started_at ? clock : "Pausa"}</Text></Row>
              : <Text block>{label(m.status)} · {fmtShort(m.scheduled_at)}</Text>}
          </div>
          <Title1 as="h2" style={{ fontSize: 24 }}>{m.away?.name ?? "Por definir"}</Title1>
        </div>
        <Text align="center" block size={200} style={{ marginTop: 8 }}>{m.venues?.name ?? ""}{m.field ? ` · ${m.field}` : ""}{m.referee_name ? ` · Árbitro: ${m.referee_name}` : ""}</Text>
      </Card>
      <Section title="Incidencias" subtitle={live ? "Se actualiza en tiempo real" : undefined}>
        {!events.length && <Text size={200}>Sin incidencias registradas.</Text>}
        {events.map((e) => (
          <div key={e.id} style={{ display: "flex", justifyContent: side(e) === "home" ? "flex-start" : "flex-end" }}>
            <Text style={{ background: tokens.colorNeutralBackground3, padding: "4px 10px", borderRadius: 6 }}>
              <strong>{e.minute}&apos;</strong> {ICON[e.type] ?? e.type} {e.player_id ? players.get(e.player_id) ?? "" : ""}
              {e.type === "sustitucion" && e.player_out_id ? ` ↔ ${players.get(e.player_out_id) ?? ""}` : ""}
              {e.assist_player_id ? ` (asist. ${players.get(e.assist_player_id) ?? ""})` : ""}{e.note ? ` · ${e.note}` : ""}
            </Text>
          </div>
        ))}
      </Section>
      <Row justify="flex-end"><Button appearance="subtle" onClick={() => setRep(true)}>Reportar un error</Button></Row>
      <FormDialog open={rep} onOpenChange={setRep} title="Reportar un error" submitLabel="Enviar reporte"
        onSubmit={async () => {
          if (f.description.trim().length < 10) return "Describe el error (mínimo 10 caracteres)";
          const { error } = await sb().from("moderation_reports").insert({ org_id: m.tournaments.org_id, tournament_id: m.tournaments.id, match_id: m.id, type: f.type, description: f.description, contact_email: f.email || null, origin: `Portal · ${m.code}` });
          if (error) return error.message;
          notify("Gracias. El organizador revisará tu reporte.");
        }}>
        <Field label="Tipo" required><Dropdown value={f.type} onOptionSelect={(_, d) => setF({ ...f, type: d.optionValue! })}>{["Resultado incorrecto", "Goleador o tarjeta mal registrados", "Horario o sede incorrectos", "Contenido inapropiado", "Otro"].map((x) => <Option key={x}>{x}</Option>)}</Dropdown></Field>
        <Field label="Descripción" required><Textarea rows={4} value={f.description} onChange={(_, d) => setF({ ...f, description: d.value })} /></Field>
        <Field label="Correo de contacto (opcional)"><Input type="email" value={f.email} onChange={(_, d) => setF({ ...f, email: d.value })} /></Field>
      </FormDialog>
    </Stack>
  );
}
