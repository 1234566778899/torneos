"use client";

import { Badge, Button, Card, Subtitle2, Text, Title2, tokens } from "@fluentui/react-components";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { MATCH_SEL } from "@/app/(app)/fixture/Calendario";
import { Bracket } from "@/components/Bracket";
import { ScorersTable, StandingsTable, type PlayerStat } from "@/components/Standings";
import { Empty, Loading, RouteTabs, Row, Section, Stack, StatusBadge, useNotify } from "@/components/ui";
import { fmtDate, fmtDateTime, fmtShort, label, money } from "@/lib/format";
import { sb, useQuery } from "@/lib/hooks";
import type { Match, Phase, Tournament } from "@/lib/types";

export default function Page() { return <Suspense><TorneoPublico /></Suspense>; }

function TorneoPublico() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const router = useRouter();
  const notify = useNotify();
  const [tab, setTab] = useState(params.get("tab") ?? "calendario");
  const { data: td } = useQuery(() => sb().from("tournaments").select("*, organizations(name, slug, primary_color, logo_url)").eq("id", id).single(), [id]);
  const { data: ph } = useQuery(() => sb().from("phases").select("*").eq("tournament_id", id).order("ord"), [id]);
  const { data: md } = useQuery(() => sb().from("matches").select(MATCH_SEL).eq("tournament_id", id).eq("published", true).order("scheduled_at"), [id]);
  const { data: stats } = useQuery(() => sb().from("player_stats").select("*").eq("tournament_id", id), [id]);
  const { data: reg } = useQuery(() => sb().from("regulations").select("*").eq("tournament_id", id).eq("status", "vigente").order("version", { ascending: false }).limit(1), [id]);
  const { data: ann } = useQuery(() => sb().from("announcements").select("*").eq("tournament_id", id).eq("status", "publicado").lte("published_at", new Date().toISOString()).order("published_at", { ascending: false }), [id]);
  const { data: evs } = useQuery(() => sb().from("ticket_events").select("*, matches(code, scheduled_at, home:home_team_id(name), away:away_team_id(name), venues(name))").eq("tournament_id", id).eq("status", "en_venta"), [id]);
  const { data: fol, reload: reloadF } = useQuery(async () => {
    const { data: u } = await sb().auth.getUser();
    if (!u.user) return { data: { user: null, following: false }, error: null };
    const r = await sb().from("follows").select("user_id").eq("user_id", u.user.id).eq("tournament_id", id);
    return { data: { user: u.user.id, following: !!r.data?.length }, error: null };
  }, [id]);
  const t = td as Tournament | null;
  const phases = (ph ?? []) as Phase[];
  const matches = (md ?? []) as Match[];
  const byRound = useMemo(() => {
    const g = new Map<string, Match[]>();
    for (const m of matches) { const k = `${m.phases?.name ?? ""}${m.round ? ` · Fecha ${m.round}` : ""}`; g.set(k, [...(g.get(k) ?? []), m]); }
    return [...g.entries()];
  }, [matches]);
  if (!t) return <Loading />;
  const league = phases.filter((p) => !["eliminacion", "final"].includes(p.format));
  const hasKo = phases.some((p) => ["eliminacion", "final"].includes(p.format));
  const results = matches.filter((m) => ["validado", "walkover", "finalizado"].includes(m.status)).reverse();
  const follow = async () => {
    if (!fol?.user) return router.push(`/login?next=/portal/t/${id}`);
    if (fol.following) await sb().from("follows").delete().eq("user_id", fol.user).eq("tournament_id", id);
    else await sb().from("follows").insert({ tournament_id: id });
    notify(fol.following ? "Dejaste de seguir el torneo" : "Recibirás avisos de este torneo"); reloadF();
  };
  const MatchRow = ({ m }: { m: Match }) => (
    <Link href={`/portal/partido/${m.id}`} style={{ textDecoration: "none", color: "inherit" }}>
      <Row justify="space-between">
        <Text size={200} style={{ width: 140, color: tokens.colorNeutralForeground3 }}>{m.code} · {fmtShort(m.scheduled_at)}</Text>
        <Text style={{ flex: 1, textAlign: "right" }}>{m.home?.name ?? "Por definir"}</Text>
        <Text weight="bold" style={{ width: 90, textAlign: "center" }}>{m.home_score != null ? `${m.home_score} - ${m.away_score}` : "vs"}{m.home_pens != null ? ` (${m.home_pens}-${m.away_pens})` : ""}</Text>
        <Text style={{ flex: 1 }}>{m.away?.name ?? "Por definir"}</Text>
        <Text size={200} style={{ width: 130 }}>{m.venues?.name ?? ""}</Text>
        {m.status === "en_curso" ? <Badge color="danger">EN VIVO</Badge> : <Text size={200} style={{ width: 90 }}>{label(m.status)}</Text>}
      </Row>
    </Link>
  );
  return (
    <Stack>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ background: t.organizations?.primary_color ?? "#1F3A5F", color: "#fff", padding: 20, display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
          {t.organizations?.logo_url && <img src={t.organizations.logo_url} alt="" style={{ width: 56, height: 56, objectFit: "contain", background: "#fff", borderRadius: 8 }} />}
          <div style={{ flex: 1 }}>
            <Text style={{ color: "#fff" }}>{t.organizations?.name}</Text>
            <Title2 block style={{ color: "#fff" }}>{t.name}</Title2>
            <Text style={{ color: "#fff" }}>{t.modality} · Temporada {t.season} · {fmtDate(t.start_date)} – {fmtDate(t.end_date)}</Text>
          </div>
          <StatusBadge status={t.status} />
          <Button onClick={follow}>{fol?.following ? "Siguiendo ✓" : "Seguir torneo"}</Button>
        </div>
      </Card>
      <RouteTabs value={tab} onChange={setTab} tabs={[
        { value: "calendario", label: "Calendario" }, { value: "resultados", label: "Resultados" }, { value: "posiciones", label: "Posiciones" },
        ...(hasKo ? [{ value: "llaves", label: "Llaves" }] : []), { value: "goleadores", label: "Goleadores" },
        { value: "reglamento", label: "Reglamento" }, { value: "avisos", label: "Avisos" }, { value: "entradas", label: `Entradas${(evs as unknown[] | null)?.length ? ` (${(evs as unknown[]).length})` : ""}` },
      ]} />
      {tab === "calendario" && (byRound.length ? byRound.map(([k, ms]) => <Section key={k} title={k}>{ms.map((m) => <MatchRow key={m.id} m={m} />)}</Section>) : <Empty>El calendario aún no se publica.</Empty>)}
      {tab === "resultados" && <Section>{results.length ? results.map((m) => <MatchRow key={m.id} m={m} />) : <Text>Aún no hay resultados.</Text>}</Section>}
      {tab === "posiciones" && (league.length ? league.map((p) => <Section key={p.id} title={p.name}><StandingsTable t={t} phase={p} /></Section>) : <Empty>Sin fases de liga.</Empty>)}
      {tab === "llaves" && <Section><Bracket phases={phases} matches={matches} /></Section>}
      {tab === "goleadores" && <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 16 }}>
        <Section title="Goleadores"><ScorersTable rows={(stats ?? []) as PlayerStat[]} kind="goals" /></Section>
        <Section title="Asistencias"><ScorersTable rows={(stats ?? []) as PlayerStat[]} kind="assists" /></Section>
      </div>}
      {tab === "reglamento" && <Section title={(reg as { version: number }[] | null)?.[0] ? `Reglamento v${(reg as { version: number }[])[0].version}` : "Reglamento"}>
        <Text style={{ whiteSpace: "pre-wrap" }}>{(reg as { content: string }[] | null)?.[0]?.content || "El organizador aún no publicó el reglamento."}</Text>
      </Section>}
      {tab === "avisos" && (((ann ?? []) as { id: string; title: string; body: string; published_at: string }[]).length
        ? ((ann ?? []) as { id: string; title: string; body: string; published_at: string }[]).map((a) => <Section key={a.id} title={a.title} subtitle={fmtDateTime(a.published_at)}><Text style={{ whiteSpace: "pre-wrap" }}>{a.body}</Text></Section>)
        : <Empty>Sin avisos publicados.</Empty>)}
      {tab === "entradas" && (((evs ?? []) as { id: string; name: string; matches: { scheduled_at: string; venues: { name: string } | null } | null; service_fee: number }[]).length
        ? ((evs ?? []) as { id: string; name: string; matches: { scheduled_at: string; venues: { name: string } | null } | null; service_fee: number }[]).map((e) => (
          <Card key={e.id} style={{ padding: 16 }}><Row justify="space-between">
            <div><Subtitle2 block>{e.name}</Subtitle2><Text size={200}>{fmtShort(e.matches?.scheduled_at)} · {e.matches?.venues?.name} · cargo por servicio {money(e.service_fee)}</Text></div>
            <Link href={`/portal/entradas/${e.id}`}><Button appearance="primary">Comprar entradas</Button></Link>
          </Row></Card>))
        : <Empty>No hay entradas a la venta en este momento.</Empty>)}
      <Text size={200}>¿Ves un error en un resultado o dato? Repórtalo desde la página del partido.</Text>
    </Stack>
  );
}
