"use client";

import { Button, Dropdown, Option, Text } from "@fluentui/react-components";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { MATCH_SEL, useReferees } from "../fixture/Calendario";
import { WalkoverDialog } from "./dialogs";
import { useApp } from "@/components/AppContext";
import { DataTable, FormDialog, Info, PageHeader, Row, Section, Stack, StatusBadge, useNotify } from "@/components/ui";
import { fmtShort, fmtTime } from "@/lib/format";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Match, Membership, Phase, Tournament } from "@/lib/types";

export default function Page() { return <Suspense><Partidos /></Suspense>; }

function Partidos() {
  const app = useApp();
  if (app.role === "arbitro" || (app.role === "delegado" && !app.org)) return <MyMatches />;
  if (!app.tournament) return <><PageHeader title="Partidos" /><Info>Selecciona o crea un torneo.</Info></>;
  return <OrgMatches t={app.tournament} />;
}

function OrgMatches({ t }: { t: Tournament }) {
  const params = useSearchParams();
  const notify = useNotify();
  const [tab, setTab] = useState(params.get("tab") ?? "hoy");
  const [phaseId, setPhaseId] = useState("todas");
  const [assign, setAssign] = useState<Match | null>(null);
  const [wo, setWo] = useState<Match | null>(null);
  const [refId, setRefId] = useState("");
  const { data, reload } = useQuery(() => sb().from("matches").select(MATCH_SEL).eq("tournament_id", t.id).order("scheduled_at"), [t.id]);
  const { data: ph } = useQuery(() => sb().from("phases").select("*").eq("tournament_id", t.id).order("ord"), [t.id]);
  const { data: refs } = useReferees(t.org_id);
  const all = (data ?? []) as Match[];
  const referees = (refs ?? []) as Membership[];
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  const isToday = (m: Match) => m.scheduled_at && new Date(m.scheduled_at).toLocaleDateString("en-CA", { timeZone: "America/Lima" }) === today;
  const tabs: Record<string, (m: Match) => boolean> = {
    hoy: (m) => !!isToday(m),
    proximos: (m) => !!m.scheduled_at && new Date(m.scheduled_at) > new Date() && !isToday(m),
    validar: (m) => m.status === "finalizado",
    finalizados: (m) => ["validado", "walkover"].includes(m.status),
    todos: () => true,
  };
  const rows = all.filter(tabs[tab]).filter((m) => phaseId === "todas" || m.phase_id === phaseId);
  const todays = all.filter((m) => isToday(m));

  return (
    <>
      <PageHeader crumbs={`${t.name} / Partidos`} title="Partidos" actions={<Link href="/organizacion?tab=miembros"><Button>Registrar árbitro</Button></Link>} />
      <Stack>
        <Row justify="space-between">
          <Row gap={4}>
            {[["hoy", `Hoy (${todays.length})`], ["proximos", "Próximos"], ["validar", `Por validar (${all.filter(tabs.validar).length})`], ["finalizados", "Finalizados"], ["todos", "Todos"]].map(([k, l]) => (
              <Button key={k} size="small" appearance={tab === k ? "primary" : "subtle"} onClick={() => setTab(k)}>{l}</Button>
            ))}
          </Row>
          <Dropdown value={phaseId === "todas" ? "Fase: Todas" : `Fase: ${((ph ?? []) as Phase[]).find((p) => p.id === phaseId)?.name}`} onOptionSelect={(_, d) => setPhaseId(d.optionValue!)}>
            <Option value="todas">Todas</Option>{((ph ?? []) as Phase[]).map((p) => <Option key={p.id} value={p.id}>{p.name}</Option>)}
          </Dropdown>
        </Row>
        <Section>
          <DataTable<Match> rows={data ? rows : null} empty="No hay partidos en esta vista." columns={[
            { key: "code", label: "Partido" },
            { key: "e", label: "Encuentro", render: (m) => <Link href={`/partidos/${m.id}`}><strong>{m.home?.name ?? "Por definir"}</strong> vs <strong>{m.away?.name ?? "Por definir"}</strong></Link> },
            { key: "h", label: "Hora", render: (m) => tab === "hoy" ? fmtTime(m.scheduled_at) : fmtShort(m.scheduled_at) },
            { key: "v", label: "Sede", render: (m) => m.venues ? `${m.venues.name} ${m.field ?? ""}` : "—" },
            { key: "r", label: "Árbitro", render: (m) => m.referee_name ?? "Sin asignar" },
            { key: "s2", label: "Marcador", render: (m) => m.home_score != null ? `${m.home_score} – ${m.away_score}${m.home_pens != null ? ` (${m.home_pens}-${m.away_pens} p)` : ""}` : "—" },
            { key: "s", label: "Estado", render: (m) => <StatusBadge status={m.status} /> },
            { key: "a", label: "Acciones", render: (m) => (
              <Row gap={4}>
                {m.status === "en_curso" && <Link href={`/partidos/${m.id}/consola`}><Button size="small" appearance="primary">Ver en vivo</Button></Link>}
                {m.status === "finalizado" && <Link href={`/partidos/${m.id}`}><Button size="small" appearance="primary">Validar acta</Button></Link>}
                {m.status === "validado" && <Link href={`/partidos/${m.id}?rectificar=1`}><Button size="small">Rectificar</Button></Link>}
                {["programado", "aplazado", "suspendido"].includes(m.status) && <>
                  <Button size="small" onClick={() => setWo(m)}>{m.status === "suspendido" ? "Resolver" : "Walkover"}</Button>
                  <Button size="small" onClick={() => { setAssign(m); setRefId(m.referee_user_id ?? ""); }}>Asignar</Button>
                  <Link href={`/partidos/${m.id}/consola`}><Button size="small" appearance="subtle">Consola</Button></Link>
                </>}
              </Row>
            ) },
          ]} />
        </Section>
        <Section title="Árbitros disponibles hoy" subtitle="No se asignan árbitros con horarios incompatibles">
          <DataTable<Membership> rows={referees} empty="No hay árbitros registrados. Invítalos desde Organización → Miembros." columns={[
            { key: "n", label: "Árbitro", render: (r) => r.display_name ?? r.email },
            { key: "c", label: "Categoría", render: (r) => r.referee_category ?? "—" },
            { key: "p", label: "Partidos hoy", render: (r) => todays.filter((m) => m.referee_user_id === r.user_id).map((m) => `${m.code} ${fmtTime(m.scheduled_at)}`).join(" · ") || "—" },
            { key: "d", label: "Disponibilidad", render: (r) => todays.some((m) => m.referee_user_id === r.user_id) ? <StatusBadge status="pendiente" text="Ocupado en horarios asignados" /> : <StatusBadge status="activo" text="Libre todo el día" /> },
          ]} />
        </Section>
      </Stack>
      {assign && (
        <FormDialog open title={`Asignar árbitro · ${assign.code}`} onOpenChange={(o) => !o && setAssign(null)} submitLabel="Asignar"
          onSubmit={async () => {
            const r = referees.find((x) => x.user_id === refId);
            const clash = all.find((m) => m.id !== assign.id && m.referee_user_id === refId && m.scheduled_at && assign.scheduled_at && Math.abs(new Date(m.scheduled_at).getTime() - new Date(assign.scheduled_at).getTime()) < 2 * 3600e3);
            if (clash) return `${r?.display_name} ya tiene ${clash.code} a esa hora.`;
            must(await sb().from("matches").update({ referee_user_id: refId || null, referee_name: r ? r.display_name ?? r.email : null }).eq("id", assign.id));
            notify("Árbitro asignado"); reload();
          }}>
          <Text>{assign.home?.name} vs {assign.away?.name} · {fmtShort(assign.scheduled_at)}</Text>
          <Dropdown placeholder="Selecciona árbitro" value={referees.find((r) => r.user_id === refId)?.display_name ?? ""} onOptionSelect={(_, d) => setRefId(d.optionValue!)}>
            {referees.filter((r) => r.user_id).map((r) => <Option key={r.id} value={r.user_id!}>{r.display_name ?? r.email}</Option>)}
          </Dropdown>
        </FormDialog>
      )}
      {wo && <WalkoverDialog t={t} m={wo} onClose={() => setWo(null)} onDone={reload} />}
    </>
  );
}

function MyMatches() {
  const app = useApp();
  const isRef = app.role === "arbitro";
  const { data } = useQuery(() => {
    let q = sb().from("matches").select(MATCH_SEL).order("scheduled_at");
    if (isRef) q = q.eq("referee_user_id", app.userId);
    else if (app.myTeamIds.length) q = q.or(app.myTeamIds.map((id) => `home_team_id.eq.${id},away_team_id.eq.${id}`).join(","));
    else return null;
    return q;
  }, [app.userId, app.myTeamIds.join()]);
  return (
    <>
      <PageHeader crumbs="Mis partidos" title="Mis partidos" />
      <Section>
        <DataTable<Match> rows={(data ?? []) as Match[]} empty={isRef ? "No tienes partidos asignados." : "Tus equipos aún no tienen partidos."} columns={[
          { key: "code", label: "Partido" },
          { key: "e", label: "Encuentro", render: (m) => `${m.home?.name ?? "Por definir"} vs ${m.away?.name ?? "Por definir"}` },
          { key: "f", label: "Fecha", render: (m) => fmtShort(m.scheduled_at) },
          { key: "v", label: "Sede", render: (m) => m.venues?.name ?? "—" },
          { key: "m", label: "Marcador", render: (m) => m.home_score != null ? `${m.home_score} – ${m.away_score}` : "—" },
          { key: "s", label: "Estado", render: (m) => <StatusBadge status={m.status} /> },
          { key: "a", label: "", render: (m) => isRef
            ? <Link href={`/partidos/${m.id}/consola`}><Button size="small" appearance="primary">Consola</Button></Link>
            : <Row gap={4}>
              {m.status === "programado" && <Link href={`/partidos/${m.id}/alineacion?team=${app.myTeamIds.find((id) => id === m.home_team_id || id === m.away_team_id)}`}><Button size="small" appearance="primary">Alineación</Button></Link>}
              {["finalizado", "validado"].includes(m.status) && <Link href={`/disciplina/reclamaciones/nueva?match=${m.id}`}><Button size="small">Reclamar</Button></Link>}
            </Row> },
        ]} />
      </Section>
    </>
  );
}
