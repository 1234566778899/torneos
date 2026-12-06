"use client";

import { Button, Field, Text, Textarea, tokens } from "@fluentui/react-components";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CategoriesEditor, ScoringForm, SportConfigForm, TournamentStateFlow, type TournamentDraft } from "../forms";
import { useApp } from "@/components/AppContext";
import { DataTable, FormDialog, Grid, Info, KV, Kpi, Loading, PageHeader, RouteTabs, Row, Section, Stack, StatusBadge, useNotify } from "@/components/ui";
import { fmtDate, fmtDateTime, MODALITIES } from "@/lib/format";
import { must, sb, useQuery } from "@/lib/hooks";
import { duplicateTournament } from "@/lib/tournament-actions";
import type { Phase, Tournament } from "@/lib/types";

type Reg = { id: string; tournament_id: string; version: number; content: string; changes: string | null; status: string; published_at: string };

export default function TorneoDetalle() {
  const { id } = useParams<{ id: string }>();
  const app = useApp();
  const router = useRouter();
  const notify = useNotify();
  const [tab, setTab] = useState("resumen");
  const [finishOpen, setFinishOpen] = useState(false);
  const { data: t, reload, setData } = useQuery(() => sb().from("tournaments").select("*").eq("id", id).single(), [id]);
  const tour = t as Tournament | null;

  useEffect(() => { if (tour && app.tournament?.id !== tour.id && app.tournaments.some((x) => x.id === tour.id)) app.setTournamentId(tour.id); }, [tour?.id]); // eslint-disable-line

  if (!tour) return <Loading />;
  const admin = app.isOrgAdmin;
  const editable = admin && ["borrador", "publicado"].includes(tour.status);

  const transition = async (status: string, extra: Record<string, unknown> = {}) => {
    const { error } = await sb().from("tournaments").update({ status, ...extra }).eq("id", tour.id);
    if (error) return notify(error.message, "error");
    notify("Estado actualizado"); reload(); app.reloadTournaments();
  };

  const dup = async () => {
    try { const c = await duplicateTournament(tour); app.reloadTournaments(); router.push(`/torneos/${c.id}`); notify("Copia creada como Borrador"); }
    catch (e) { notify((e as Error).message, "error"); }
  };

  return (
    <>
      <PageHeader crumbs={`Torneos / ${tour.name}`} title={tour.name} badge={tour.status}
        actions={admin && <>
          <Button onClick={dup}>Duplicar</Button>
          {tour.status === "borrador" && <Button appearance="primary" onClick={() => transition("publicado", { published_at: new Date().toISOString() })}>Publicar</Button>}
          {tour.status === "publicado" && <><Button onClick={() => transition("borrador")}>Retirar publicación</Button><Button appearance="primary" onClick={() => transition("en_curso")}>Iniciar torneo</Button></>}
          {tour.status === "en_curso" && <Button appearance="primary" onClick={() => setFinishOpen(true)}>Finalizar torneo</Button>}
          {tour.status === "finalizado" && <Button onClick={() => transition("archivado")}>Archivar</Button>}
          {["borrador", "publicado", "en_curso"].includes(tour.status) && <Button appearance="subtle" onClick={() => transition("cancelado")}>Cancelar</Button>}
        </>} />
      <RouteTabs value={tab} onChange={setTab} tabs={[
        { value: "resumen", label: "Resumen" }, { value: "reglamento", label: "Reglamento" }, { value: "categorias", label: "Categorías" },
        { value: "fases", label: "Fases y fixture" }, { value: "configuracion", label: "Configuración" },
      ]} />
      {tab === "resumen" && <Resumen t={tour} />}
      {tab === "reglamento" && <Reglamento t={tour} admin={admin} />}
      {tab === "categorias" && <CategoriesEditor tournamentId={tour.id} readOnly={!editable} />}
      {tab === "fases" && <Section title="Fases y fixture"><Text>Gestiona fases, sorteo, calendario y llaves desde el módulo Fixture.</Text><div><Link href="/fixture"><Button appearance="primary">Ir a Fixture</Button></Link></div></Section>}
      {tab === "configuracion" && <Config t={tour} editable={editable} onSaved={(x) => { setData(x); notify("Configuración guardada"); }} />}
      {finishOpen && <FinishDialog t={tour} onClose={() => setFinishOpen(false)} onDone={() => { reload(); app.reloadTournaments(); }} />}
    </>
  );
}

function Resumen({ t }: { t: Tournament }) {
  const { data } = useQuery(async () => {
    const s = sb();
    const [cats, regs, played, total, toValidate, claims, phases, reg] = await Promise.all([
      s.from("categories").select("slots, name").eq("tournament_id", t.id),
      s.from("registrations").select("id", { count: "exact", head: true }).eq("tournament_id", t.id).eq("status", "aprobada"),
      s.from("matches").select("id", { count: "exact", head: true }).eq("tournament_id", t.id).in("status", ["validado", "walkover", "finalizado"]),
      s.from("matches").select("id", { count: "exact", head: true }).eq("tournament_id", t.id),
      s.from("matches").select("id", { count: "exact", head: true }).eq("tournament_id", t.id).eq("status", "finalizado"),
      s.from("claims").select("code").eq("tournament_id", t.id).in("status", ["en_revision", "apelacion"]),
      s.from("phases").select("*, phase_teams(count)").eq("tournament_id", t.id).order("ord"),
      s.from("regulations").select("version, published_at").eq("tournament_id", t.id).eq("status", "vigente").maybeSingle(),
    ]);
    return { data: {
      slots: (cats.data ?? []).reduce((a: number, c: { slots: number }) => a + c.slots, 0), cats: (cats.data ?? []).map((c: { name: string }) => c.name),
      teams: regs.count ?? 0, played: played.count ?? 0, total: total.count ?? 0, toValidate: toValidate.count ?? 0,
      claims: (claims.data ?? []).map((c: { code: string }) => c.code), phases: (phases.data ?? []) as (Phase & { phase_teams: { count: number }[] })[], reg: reg.data,
    }, error: null };
  }, [t.id]);
  if (!data) return <Loading />;
  const FORMAT: Record<string, string> = { grupos: "Grupos", liga: "Todos contra todos", eliminacion: "Eliminación directa", final: "Partido único" };
  return (
    <Stack>
      <Section><TournamentStateFlow status={t.status} /></Section>
      <Grid>
        <Kpi label="Equipos aprobados" value={data.teams} hint={`de ${data.slots} cupos`} />
        <Kpi label="Partidos jugados" value={data.played} hint={`de ${data.total} programados`} />
        <Kpi label="Actas pendientes" value={data.toValidate} hint="por validar" />
        <Kpi label="Reclamaciones abiertas" value={data.claims.length} hint={data.claims.join(", ") || "—"} />
      </Grid>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(260px,1fr)", gap: 16 }}>
        <Section title="Fases">
          <DataTable<Phase & { phase_teams: { count: number }[] }> rows={data.phases} empty="Sin fases. Configúralas en Fixture."
            columns={[
              { key: "name", label: "Fase" },
              { key: "f", label: "Formato", render: (p) => `${FORMAT[p.format]}${p.format === "grupos" ? ` · ${p.groups_count} grupos` : ""} · ${p.legs === 2 ? "ida y vuelta" : "1 vuelta"}` },
              { key: "e", label: "Equipos", render: (p) => p.phase_teams?.[0]?.count ?? 0 },
              { key: "s", label: "Estado", render: (p) => <StatusBadge status={p.status} /> },
            ]} />
        </Section>
        <Section title="Datos del torneo">
          <KV items={[
            ["Temporada", String(t.season)], ["Modalidad", MODALITIES[t.modality]?.label ?? t.modality], ["Categorías", data.cats.join(", ") || "—"],
            ["Zona horaria", t.timezone], ["Fechas", `${fmtDate(t.start_date)} – ${fmtDate(t.end_date)}`],
            ["Reglamento vigente", data.reg ? `v${data.reg.version} · ${fmtDate(data.reg.published_at)}` : "—"],
            ["Publicado", t.published_at ? fmtDateTime(t.published_at) : "No"],
          ]} />
        </Section>
      </div>
    </Stack>
  );
}

function Reglamento({ t, admin }: { t: Tournament; admin: boolean }) {
  const { data, reload } = useQuery(() => sb().from("regulations").select("*").eq("tournament_id", t.id).order("version", { ascending: false }), [t.id]);
  const regs = (data ?? []) as Reg[];
  const current = regs.find((r) => r.status === "vigente");
  const [open, setOpen] = useState(false);
  const [content, setContent] = useState("");
  const [changes, setChanges] = useState("");
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(260px,1fr)", gap: 16 }}>
      <Section title={current ? `Reglamento vigente · v${current.version}` : "Reglamento"} actions={<>
        {current && <Button size="small" onClick={() => { const w = window.open("", "_blank"); w?.document.write(`<pre style="font-family:system-ui;white-space:pre-wrap;padding:32px">${t.name} — Reglamento v${current.version}\n\n${current.content.replace(/</g, "&lt;")}</pre>`); w?.print(); }}>Descargar PDF</Button>}
        {admin && <Button size="small" appearance="primary" onClick={() => { setContent(current?.content ?? ""); setChanges(""); setOpen(true); }}>Nueva versión</Button>}
      </>}>
        {current ? <>
          <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>Publicado el {fmtDate(current.published_at)}</Text>
          <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{current.content}</div>
        </> : <Info>Aún no hay reglamento publicado.</Info>}
      </Section>
      <Section title="Historial de versiones">
        <DataTable<Reg> rows={regs} columns={[
          { key: "v", label: "Versión", render: (r) => `v${r.version}` },
          { key: "f", label: "Fecha", render: (r) => fmtDate(r.published_at) },
          { key: "s", label: "Estado", render: (r) => <StatusBadge status={r.status} /> },
        ]} />
        {current?.changes && <><Text weight="semibold">Cambios v{current.version}</Text><Text style={{ whiteSpace: "pre-wrap" }}>{current.changes}</Text></>}
      </Section>
      {open && (
        <FormDialog open title="Nueva versión del reglamento" width={760} onOpenChange={setOpen} submitLabel="Publicar versión"
          onSubmit={async () => {
            const v = (regs[0]?.version ?? 0) + 1;
            if (current) must(await sb().from("regulations").update({ status: "reemplazada" }).eq("id", current.id));
            must(await sb().from("regulations").insert({ tournament_id: t.id, version: v, content, changes }));
            reload();
          }}>
          {t.status === "en_curso" && <Info intent="warning">El torneo está en curso: cambiar reglas de avance o desempate exige resolución auditada.</Info>}
          <Field label="Texto del reglamento" required><Textarea rows={14} value={content} onChange={(_, d) => setContent(d.value)} /></Field>
          <Field label="Resumen de cambios" required><Textarea rows={3} value={changes} onChange={(_, d) => setChanges(d.value)} placeholder="• Art. 12: se agrega criterio fair play" /></Field>
        </FormDialog>
      )}
    </div>
  );
}

function Config({ t, editable, onSaved }: { t: Tournament; editable: boolean; onSaved: (t: Tournament) => void }) {
  const [draft, setDraft] = useState<TournamentDraft>({ ...t, config: t.config ?? {} });
  const set = (p: Partial<TournamentDraft>) => setDraft((d) => ({ ...d, ...p }));
  const save = async () => {
    const { data } = await sb().from("tournaments").update({ config: draft.config, points_win: draft.points_win, points_draw: draft.points_draw, points_loss: draft.points_loss, walkover_score: draft.walkover_score, tiebreakers: draft.tiebreakers }).eq("id", t.id).select().single();
    if (data) onSaved(data as Tournament);
  };
  return (
    <Stack>
      {!editable && <Info>La configuración deportiva solo puede editarse hasta que el torneo inicie.</Info>}
      <SportConfigForm t={draft} set={set} readOnly={!editable} />
      <ScoringForm t={draft} set={set} readOnly={!editable} />
      {editable && <Row><Button appearance="primary" onClick={save}>Guardar configuración</Button></Row>}
    </Stack>
  );
}

function FinishDialog({ t, onClose, onDone }: { t: Tournament; onClose: () => void; onDone: () => void }) {
  const { data } = useQuery(async () => {
    const s = sb();
    const [a, b, c] = await Promise.all([
      s.from("matches").select("id", { count: "exact", head: true }).eq("tournament_id", t.id).eq("status", "finalizado"),
      s.from("claims").select("id", { count: "exact", head: true }).eq("tournament_id", t.id).in("status", ["en_revision", "apelacion"]),
      s.from("matches").select("id", { count: "exact", head: true }).eq("tournament_id", t.id).in("status", ["programado", "en_curso", "aplazado", "suspendido"]),
    ]);
    return { data: { acts: a.count ?? 0, claims: b.count ?? 0, pending: c.count ?? 0 }, error: null };
  }, [t.id]);
  const blocked = !!data && (data.acts + data.claims + data.pending > 0);
  return (
    <FormDialog open title="Finalizar torneo" onOpenChange={(o) => !o && onClose()} submitLabel="Confirmar finalización"
      onSubmit={async () => {
        if (blocked) return "Resuelve los pendientes antes de finalizar.";
        must(await sb().from("tournaments").update({ status: "finalizado" }).eq("id", t.id));
        onDone();
      }}>
      {!data ? <Loading /> : blocked ? <>
        <Info intent="error">No se puede finalizar: hay elementos pendientes de resolver.</Info>
        <DataTable<{ id: string; p: string; n: number; href: string }> rows={[
          { id: "1", p: "Partidos sin acta validada", n: data.acts, href: "/partidos?tab=validar" },
          { id: "2", p: "Reclamaciones abiertas", n: data.claims, href: "/disciplina?tab=reclamaciones" },
          { id: "3", p: "Partidos programados sin jugar", n: data.pending, href: "/fixture?tab=calendario" },
        ].filter((r) => r.n > 0)} columns={[
          { key: "p", label: "Pendiente" }, { key: "n", label: "Cantidad" },
          { key: "a", label: "", render: (r) => <Link href={r.href}><Button size="small">Revisar</Button></Link> },
        ]} />
      </> : <Info intent="success">Todo en orden: no hay actas, reclamaciones ni partidos pendientes.</Info>}
      <Text size={200}>Una vez finalizado, el torneo no admite nuevos resultados y se confirman campeón y posiciones (RF-07-07).</Text>
    </FormDialog>
  );
}
