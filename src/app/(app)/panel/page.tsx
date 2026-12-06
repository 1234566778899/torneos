"use client";

import { Button, Card, Subtitle2, Text, tokens } from "@fluentui/react-components";
import Link from "next/link";
import { useApp } from "@/components/AppContext";
import { DataTable, Grid, Kpi, PageHeader, Section, Stack, StatusBadge } from "@/components/ui";
import { fmtShort, fmtTime, money } from "@/lib/format";
import { sb, useQuery } from "@/lib/hooks";
import type { Match } from "@/lib/types";

const MATCH_SEL = "*, home:home_team_id(id,name), away:away_team_id(id,name), venues(name)";

export default function PanelPage() {
  const app = useApp();
  if (app.role === "organizador" || app.role === "admin" || app.role === "tesorero") return <OrgPanel />;
  if (app.role === "arbitro") return <RefereePanel />;
  if (app.role === "controlador") return <ControllerPanel />;
  return <PersonalPanel />;
}

function OrgPanel() {
  const app = useApp();
  const ids = app.tournaments.map((t) => t.id);
  const { data } = useQuery(async () => {
    if (!ids.length) return { data: null, error: null };
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today.getTime() + 864e5);
    const week = new Date(today.getTime() + 7 * 864e5);
    const s = sb();
    const [regs, todayM, weekM, toValidate, pendingRegs, claims, fees, events] = await Promise.all([
      s.from("registrations").select("id, submitted_at", { count: "exact" }).in("tournament_id", ids).eq("status", "aprobada"),
      s.from("matches").select(MATCH_SEL).in("tournament_id", ids).gte("scheduled_at", today.toISOString()).lt("scheduled_at", tomorrow.toISOString()).order("scheduled_at"),
      s.from("matches").select("id", { count: "exact", head: true }).in("tournament_id", ids).gte("scheduled_at", today.toISOString()).lt("scheduled_at", week.toISOString()),
      s.from("matches").select("id", { count: "exact", head: true }).in("tournament_id", ids).eq("status", "finalizado"),
      s.from("registrations").select("id", { count: "exact", head: true }).in("tournament_id", ids).eq("status", "pendiente"),
      s.from("claims").select("id", { count: "exact", head: true }).in("tournament_id", ids).in("status", ["en_revision", "apelacion"]),
      s.from("registrations").select("id", { count: "exact", head: true }).in("tournament_id", ids).eq("fee_status", "por_confirmar"),
      s.from("ticket_events").select("id").in("tournament_id", ids),
    ]);
    const evIds = (events.data ?? []).map((e: { id: string }) => e.id);
    const sold = evIds.length
      ? await s.from("orders").select("total, tickets(count)").in("event_id", evIds).eq("status", "confirmado")
      : { data: [] };
    const soldRows = (sold.data ?? []) as { total: number; tickets: { count: number }[] }[];
    return {
      data: {
        teams: regs.count ?? 0,
        newTeams: (regs.data ?? []).filter((r: { submitted_at: string }) => Date.now() - new Date(r.submitted_at).getTime() < 7 * 864e5).length,
        today: (todayM.data ?? []) as Match[],
        week: weekM.count ?? 0,
        toValidate: toValidate.count ?? 0,
        pendingRegs: pendingRegs.count ?? 0,
        claims: claims.count ?? 0,
        fees: fees.count ?? 0,
        tickets: soldRows.reduce((a, o) => a + (o.tickets?.[0]?.count ?? 0), 0),
        income: soldRows.reduce((a, o) => a + Number(o.total), 0),
      },
      error: null,
    };
  }, [ids.join(",")]);

  const active = app.tournaments.filter((t) => ["publicado", "en_curso"].includes(t.status)).length;
  const first = app.profile?.full_name?.split(" ")[0] ?? "";

  if (!app.org && app.role !== "admin") return <PersonalPanel />;

  return (
    <>
      <PageHeader crumbs="Inicio" title={`Hola, ${first}`} subtitle={`Resumen de ${app.org?.name ?? "la plataforma"} · ${new Date().toLocaleDateString("es-PE", { weekday: "short", day: "2-digit", month: "2-digit", year: "numeric" })}`}
        actions={<>
          {app.isOrgAdmin && <Link href="/torneos/nuevo"><Button appearance="primary">Crear torneo</Button></Link>}
          <Link href="/reportes"><Button>Reportes</Button></Link>
        </>} />
      <Stack>
        <Grid>
          <Kpi label="Torneos activos" value={active} hint={`${app.tournaments.length} en total`} />
          <Kpi label="Equipos inscritos" value={data?.teams ?? "—"} hint={data ? `+${data.newTeams} esta semana` : undefined} />
          <Kpi label="Partidos esta semana" value={data?.week ?? "—"} hint={data ? `${data.toValidate} actas por validar` : undefined} />
          <Kpi label="Entradas vendidas" value={data?.tickets ?? "—"} hint={data ? money(data.income) : undefined} />
        </Grid>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(260px,1fr)", gap: 16 }}>
          <Section title="Partidos de hoy" actions={<Link href="/partidos"><Button size="small" appearance="subtle">Ver todos</Button></Link>}>
            <DataTable<Match> rows={data?.today ?? (ids.length ? null : [])} empty="No hay partidos programados para hoy."
              columns={[
                { key: "h", label: "Hora", render: (m) => fmtTime(m.scheduled_at) },
                { key: "e", label: "Encuentro", render: (m) => <Link href={`/partidos/${m.id}`}>{m.home?.name ?? "Por definir"} vs {m.away?.name ?? "Por definir"}</Link> },
                { key: "v", label: "Sede", render: (m) => m.venues?.name ?? "—" },
                { key: "s", label: "Estado", render: (m) => <StatusBadge status={m.status} /> },
              ]} />
          </Section>
          <Section title="Pendientes">
            {[
              [data?.toValidate, "actas por validar", "/partidos?tab=validar", "Partidos"],
              [data?.pendingRegs, "inscripciones pendientes", "/inscripciones", "Inscripciones"],
              [data?.claims, "reclamaciones abiertas", "/disciplina?tab=reclamaciones", "Disciplina"],
              [data?.fees, "cuotas por confirmar", "/finanzas?tab=cuotas", "Finanzas"],
            ].map(([n, txt, href, mod]) => (
              <Link key={String(href)} href={String(href)}>
                <Card appearance="subtle" style={{ padding: "8px 10px", flexDirection: "row", justifyContent: "space-between" }}>
                  <Text><strong>{n ?? "—"}</strong> {txt}</Text>
                  <Text style={{ color: tokens.colorBrandForeground1 }}>{mod} →</Text>
                </Card>
              </Link>
            ))}
          </Section>
        </div>
      </Stack>
    </>
  );
}

function RefereePanel() {
  const app = useApp();
  const { data } = useQuery(() => sb().from("matches").select(MATCH_SEL).eq("referee_user_id", app.userId).in("status", ["programado", "en_curso", "aplazado", "finalizado"]).order("scheduled_at"), [app.userId]);
  return (
    <>
      <PageHeader crumbs="Inicio" title={`Hola, ${app.profile?.full_name?.split(" ")[0] ?? ""}`} subtitle="Tus partidos asignados" />
      <Section title="Mis partidos">
        <DataTable<Match> rows={data as Match[] | null} empty="No tienes partidos asignados."
          columns={[
            { key: "c", label: "Partido", render: (m) => m.code },
            { key: "e", label: "Encuentro", render: (m) => `${m.home?.name ?? "—"} vs ${m.away?.name ?? "—"}` },
            { key: "f", label: "Fecha", render: (m) => fmtShort(m.scheduled_at) },
            { key: "v", label: "Sede", render: (m) => m.venues?.name ?? "—" },
            { key: "s", label: "Estado", render: (m) => <StatusBadge status={m.status} /> },
            { key: "a", label: "", render: (m) => <Link href={`/partidos/${m.id}/consola`}><Button size="small" appearance="primary">Abrir consola</Button></Link> },
          ]} />
      </Section>
    </>
  );
}

function ControllerPanel() {
  return (
    <>
      <PageHeader crumbs="Inicio" title="Control de acceso" />
      <Section><Text>Valida las entradas de los asistentes en la puerta asignada.</Text>
        <div><Link href="/entradas/control"><Button appearance="primary">Abrir escáner</Button></Link></div></Section>
    </>
  );
}

function PersonalPanel() {
  const app = useApp();
  return (
    <>
      <PageHeader crumbs="Inicio" title={`Hola, ${app.profile?.full_name?.split(" ")[0] ?? ""}`} subtitle="¿Qué quieres hacer hoy?" />
      <Grid min={260}>
        {[
          ["Organizar torneos", "Crea tu liga o academia y gestiona torneos, fixture, partidos y entradas.", "/organizacion/nueva", "Crear organización"],
          ["Inscribir mi equipo", "Registra tu equipo, su plantilla y envía la solicitud de inscripción a un torneo.", "/equipos", "Mis equipos"],
          ["Ver torneos", "Calendarios, resultados en vivo, posiciones y compra de entradas.", "/portal", "Ir al portal"],
          ["Mis entradas", "Tus entradas compradas con su código QR.", "/portal/mis-entradas", "Ver entradas"],
        ].map(([t, d, href, cta]) => (
          <Card key={href} style={{ padding: 18, gap: 8 }}>
            <Subtitle2>{t}</Subtitle2>
            <Text style={{ color: tokens.colorNeutralForeground3 }}>{d}</Text>
            <div><Link href={href}><Button appearance="primary">{cta}</Button></Link></div>
          </Card>
        ))}
      </Grid>
      {app.contexts.length > 1 && <Text block style={{ marginTop: 16, color: tokens.colorNeutralForeground3 }}>Cambia de organización o rol desde el selector superior.</Text>}
    </>
  );
}
