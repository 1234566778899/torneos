"use client";

import { Badge, Card, Subtitle1, Text, Title2, tokens } from "@fluentui/react-components";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { MATCH_SEL } from "@/app/(app)/fixture/Calendario";
import { Empty, Grid, Loading, RouteTabs, Row, Section, StatusBadge } from "@/components/ui";
import { fmtDate, fmtShort, fmtTime, label } from "@/lib/format";
import { sb, useQuery } from "@/lib/hooks";
import type { Match, Tournament } from "@/lib/types";

export default function Page() { return <Suspense><Explorar /></Suspense>; }

function Explorar() {
  const q = useSearchParams().get("q") ?? "";
  const [tab, setTab] = useState("en_curso");
  const { data } = useQuery(() => sb().from("tournaments").select("*, organizations(name, slug, primary_color, logo_url)").in("status", ["publicado", "en_curso", "finalizado"]).order("start_date", { ascending: false }), []);
  const { data: teams } = useQuery(async () => q ? sb().from("teams").select("id, name, district").ilike("name", `%${q}%`).limit(10) : null, [q]);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const { data: ms } = useQuery(() => sb().from("matches").select(MATCH_SEL + ", tournaments(name)").eq("published", true).gte("scheduled_at", today.toISOString()).lte("scheduled_at", new Date(today.getTime() + 7 * 864e5).toISOString()).order("scheduled_at").limit(12), []);
  const all = (data ?? []) as Tournament[];
  const ql = q.toLowerCase();
  const list = all.filter((t) => (!q || `${t.name} ${t.organizations?.name} ${t.modality}`.toLowerCase().includes(ql)) && (q || t.status === tab || (tab === "en_curso" && t.status === "publicado")));
  if (!data) return <Loading />;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div><Title2>{q ? `Resultados para «${q}»` : "Torneos de fútbol cerca de ti"}</Title2><Text block>Calendarios, resultados en vivo, tablas y entradas.</Text></div>
      {!q && <RouteTabs value={tab} onChange={setTab} tabs={[{ value: "en_curso", label: "En curso y próximos" }, { value: "finalizado", label: "Finalizados" }]} />}
      {!list.length ? <Empty>No se encontraron torneos.</Empty> : (
        <Grid min={280}>
          {list.map((t) => (
            <Link key={t.id} href={`/portal/t/${t.id}`} style={{ textDecoration: "none" }}>
              <Card style={{ padding: 0, overflow: "hidden", height: "100%" }}>
                <div style={{ background: t.organizations?.primary_color ?? "#1F3A5F", height: 8 }} />
                <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 6 }}>
                  <Row justify="space-between"><Text size={200}>{t.organizations?.name}</Text><StatusBadge status={t.status} /></Row>
                  <Subtitle1>{t.name}</Subtitle1>
                  <Text size={200}>{t.modality} · Temporada {t.season} · {fmtDate(t.start_date)} – {fmtDate(t.end_date)}</Text>
                </div>
              </Card>
            </Link>
          ))}
        </Grid>
      )}
      {q && !!(teams as unknown[] | null)?.length && (
        <Section title="Equipos">
          {((teams ?? []) as { id: string; name: string; district: string | null }[]).map((x) => <Text key={x.id}>{x.name}{x.district ? ` · ${x.district}` : ""}</Text>)}
        </Section>
      )}
      {!q && (
        <Section title="Partidos de esta semana">
          {!(ms as unknown[] | null)?.length && <Text size={200}>No hay partidos programados.</Text>}
          {((ms ?? []) as (Match & { tournaments: { name: string } })[]).map((m) => (
            <Link key={m.id} href={`/portal/partido/${m.id}`} style={{ textDecoration: "none", color: "inherit" }}>
              <Row justify="space-between">
                <Text size={200} style={{ width: 150, color: tokens.colorNeutralForeground3 }}>{fmtShort(m.scheduled_at)}</Text>
                <Text weight="semibold" style={{ flex: 1 }}>{m.home?.name ?? "Por definir"} {m.home_score != null ? `${m.home_score} - ${m.away_score}` : "vs"} {m.away?.name ?? "Por definir"}</Text>
                <Text size={200}>{m.tournaments?.name}</Text>
                {m.status === "en_curso" ? <Badge color="danger">EN VIVO</Badge> : <Text size={200}>{label(m.status)}{m.status === "programado" ? ` · ${fmtTime(m.scheduled_at)}` : ""}</Text>}
              </Row>
            </Link>
          ))}
        </Section>
      )}
    </div>
  );
}
