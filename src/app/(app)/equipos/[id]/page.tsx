"use client";

import { Button, Dropdown, Field, Input, Option, Text } from "@fluentui/react-components";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { useApp } from "@/components/AppContext";
import { PlayerDialog } from "@/components/PlayerDialog";
import { DataTable, FormDialog, Info, KV, Loading, PageHeader, RouteTabs, Row, Section, Stack, StatusBadge, useNotify } from "@/components/ui";
import { fmtDate, fmtDateTime, fmtShort, maskDoc, money } from "@/lib/format";
import { eligibility, missingDocs } from "@/lib/eligibility";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Category, Match, Player, Registration, Team, Tournament } from "@/lib/types";

export default function EquipoPage() {
  const { id } = useParams<{ id: string }>();
  const [tab, setTab] = useState("inscripcion");
  const [editOpen, setEditOpen] = useState(false);
  const { data: team, reload } = useQuery(() => sb().from("teams").select("*").eq("id", id).single(), [id]);
  const t = team as Team | null;
  const [f, setF] = useState<Partial<Team>>({});
  if (!t) return <Loading />;
  return (
    <>
      <PageHeader crumbs={`Mis equipos / ${t.name}`} title={t.name} actions={<Button onClick={() => { setF(t); setEditOpen(true); }}>Editar equipo</Button>} />
      <RouteTabs value={tab} onChange={setTab} tabs={[{ value: "inscripcion", label: "Inscripción" }, { value: "plantilla", label: "Plantilla" }, { value: "partidos", label: "Partidos" }]} />
      {tab === "inscripcion" && <Inscripcion team={t} />}
      {tab === "plantilla" && <Plantilla team={t} />}
      {tab === "partidos" && <Partidos team={t} />}
      <FormDialog open={editOpen} onOpenChange={setEditOpen} title="Editar equipo" submitLabel="Guardar"
        onSubmit={async () => { must(await sb().from("teams").update({ name: f.name, contact_name: f.contact_name, phone: f.phone, email: f.email, uniform: f.uniform, district: f.district, club: f.club }).eq("id", t.id)); reload(); }}>
        {(["name", "contact_name", "phone", "email", "uniform", "district", "club"] as const).map((k) => (
          <Field key={k} label={{ name: "Nombre", contact_name: "Contacto", phone: "Teléfono", email: "Correo", uniform: "Uniforme", district: "Distrito", club: "Club" }[k]}>
            <Input value={(f[k] as string) ?? ""} onChange={(_, d) => setF({ ...f, [k]: d.value })} />
          </Field>
        ))}
      </FormDialog>
    </>
  );
}

function Inscripcion({ team }: { team: Team }) {
  const notify = useNotify();
  const [tid, setTid] = useState<string>("");
  const [cid, setCid] = useState<string>("");
  const { data: regs, reload } = useQuery(() => sb().from("registrations").select("*, tournaments(name, reg_close), categories(name)").eq("team_id", team.id).order("submitted_at", { ascending: false }), [team.id]);
  const { data: open } = useQuery(() => sb().from("tournaments").select("*, organizations(name), categories(*)").in("status", ["publicado", "en_curso"]).order("start_date"), []);
  const tours = (open ?? []) as (Tournament & { categories: Category[]; organizations: { name: string } })[];
  const tour = tours.find((x) => x.id === tid);
  const cat = tour?.categories.find((c) => c.id === cid);
  const { data: used } = useQuery(async () => {
    if (!cid) return null;
    const r = await sb().from("registrations").select("id", { count: "exact", head: true }).eq("category_id", cid).eq("status", "aprobada");
    return { data: r.count ?? 0, error: r.error };
  }, [cid]);
  const approved = used ?? 0;
  const list = (regs ?? []) as (Registration & { tournaments: { name: string; reg_close: string | null }; categories: { name: string } | null })[];
  const observed = list.filter((r) => r.status === "observada");

  const send = async () => {
    if (!tour || !cat) return notify("Elige torneo y categoría", "warning");
    if (tour.reg_close && new Date(tour.reg_close) < new Date()) return notify("Las inscripciones de este torneo están cerradas", "error");
    const { error } = await sb().from("registrations").insert({
      tournament_id: tour.id, category_id: cat.id, team_id: team.id, fee_amount: cat.fee,
      history: [{ at: new Date().toISOString(), text: "Solicitud enviada por el delegado" }],
    });
    if (error) return notify(error.message.includes("duplicate") ? "Este equipo ya tiene una solicitud en ese torneo" : error.message, "error");
    notify("Solicitud enviada"); reload();
  };
  const resubmit = async (r: Registration) => {
    await sb().from("registrations").update({ status: "pendiente", history: [...(r.history ?? []), { at: new Date().toISOString(), text: "Corregida y reenviada por el delegado" }] }).eq("id", r.id);
    notify("Solicitud reenviada"); reload();
  };

  return (
    <Stack>
      {observed.map((r) => <Info key={r.id} intent="warning" title={`${r.code} observada:`}>«{r.note}». Corrige la plantilla y reenvía.{" "}<Button size="small" onClick={() => resubmit(r)}>Reenviar solicitud</Button></Info>)}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(320px,1fr))", gap: 16 }}>
        <Section title="Datos del equipo">
          <KV items={[["Nombre", team.name], ["Contacto", `${team.contact_name ?? "—"} · ${team.phone ?? ""}`], ["Correo", team.email ?? "—"], ["Uniforme", team.uniform ?? "—"], ["Distrito", team.district ?? "—"]]} />
        </Section>
        <Section title="Inscribir en un torneo">
          <Field label="Torneo" required>
            <Dropdown placeholder="Selecciona un torneo" value={tour?.name ?? ""} onOptionSelect={(_, d) => { setTid(d.optionValue!); setCid(""); }}>
              {tours.map((x) => <Option key={x.id} value={x.id} text={x.name}>{x.name} · {x.organizations?.name}</Option>)}
            </Dropdown>
          </Field>
          <Field label="Categoría" required>
            <Dropdown placeholder="Selecciona" disabled={!tour} value={cat?.name ?? ""} onOptionSelect={(_, d) => setCid(d.optionValue!)}>
              {(tour?.categories ?? []).map((c) => <Option key={c.id} value={c.id} text={c.name}>{c.name} · {money(c.fee)}</Option>)}
            </Dropdown>
          </Field>
          {cat && <Info>Quedan {Math.max(cat.slots - approved, 0)} de {cat.slots} cupos. La solicitud no reserva cupo hasta ser aprobada; si se llenan, pasarás a lista de espera.{tour?.reg_close ? ` Cierre: ${fmtDateTime(tour.reg_close)}.` : ""}</Info>}
          <div><Button appearance="primary" onClick={send} disabled={!cat}>Enviar solicitud</Button></div>
        </Section>
      </div>
      <Section title="Mis solicitudes">
        <DataTable rows={list} empty="Sin solicitudes" columns={[
          { key: "code", label: "N.º" },
          { key: "t", label: "Torneo", render: (r) => r.tournaments?.name },
          { key: "c", label: "Categoría", render: (r) => r.categories?.name ?? "—" },
          { key: "f", label: "Cuota", render: (r) => <Row><StatusBadge status={r.fee_status} /> {money(r.fee_amount)}</Row> },
          { key: "s", label: "Estado", render: (r) => <StatusBadge status={r.status} /> },
          { key: "d", label: "Enviada", render: (r) => fmtDate(r.submitted_at) },
        ]} />
      </Section>
    </Stack>
  );
}

function Plantilla({ team }: { team: Team }) {
  const app = useApp();
  const [edit, setEdit] = useState<Partial<Player> | null>(null);
  const { data, reload } = useQuery(() => sb().from("players").select("*").eq("team_id", team.id).eq("active", true).order("number"), [team.id]);
  const { data: reg } = useQuery(() => sb().from("registrations").select("*, categories(*), tournaments(roster_close, config)").eq("team_id", team.id).in("status", ["pendiente", "observada", "aprobada"]).order("submitted_at", { ascending: false }).limit(1).maybeSingle(), [team.id]);
  const r = reg as (Registration & { categories: Category | null; tournaments: { roster_close: string | null; config: { roster_max?: number } } }) | null;
  const players = (data ?? []) as Player[];
  const max = r?.tournaments?.config?.roster_max ?? 25;
  const closed = !!r?.tournaments?.roster_close && new Date(r.tournaments.roster_close) < new Date() && !app.isOrgAdmin;
  const retire = async (p: Player) => { await sb().from("players").update({ active: false }).eq("id", p.id); reload(); };
  return (
    <Section title="Plantilla" actions={<Button appearance="primary" disabled={closed || players.length >= max} onClick={() => setEdit({ doc_type: "DNI", docs: {} })}>Agregar jugador</Button>}>
      <Info>Plantilla {players.length} / {max}{r?.tournaments?.roster_close ? ` · Cierre de plantillas: ${fmtDateTime(r.tournaments.roster_close)}. Después solo el organizador puede autorizar cambios.` : ""}</Info>
      <DataTable<Player> rows={data ? players : null} empty="Agrega a tus jugadores" columns={[
        { key: "number", label: "N.º", render: (p) => p.number ?? "—" },
        { key: "n", label: "Jugador", render: (p) => `${p.first_name} ${p.last_name}` },
        { key: "d", label: "DNI", render: (p) => maskDoc(p.doc_number) },
        { key: "b", label: "Nacimiento", render: (p) => fmtDate(p.birth_date) },
        { key: "position", label: "Posición", render: (p) => p.position ?? "—" },
        { key: "docs", label: "Documentos", render: (p) => { const m = missingDocs(p); return m.length ? <StatusBadge status="faltan" text={`Falta ${m[0].split(" ")[0].toLowerCase()}`} /> : <StatusBadge status="completos" />; } },
        { key: "e", label: "Elegibilidad", render: (p) => { const e = eligibility(p, r?.categories); return <StatusBadge status={e.status} text={e.reason ? `${e.status === "elegible" ? "Elegible" : e.reason}` : undefined} />; } },
        { key: "a", label: "", render: (p) => <Row><Button size="small" onClick={() => setEdit(p)} disabled={closed}>{missingDocs(p).length ? "Completar" : "Editar"}</Button><Button size="small" appearance="subtle" onClick={() => retire(p)} disabled={closed}>Retirar</Button></Row> },
      ]} />
      {edit && <PlayerDialog open teamId={team.id} player={edit} category={r?.categories} onClose={() => setEdit(null)} onSaved={reload} />}
    </Section>
  );
}

function Partidos({ team }: { team: Team }) {
  const { data } = useQuery(() => sb().from("matches").select("*, home:home_team_id(id,name), away:away_team_id(id,name), venues(name)").or(`home_team_id.eq.${team.id},away_team_id.eq.${team.id}`).order("scheduled_at"), [team.id]);
  const rows = useMemo(() => (data ?? []) as Match[], [data]);
  return (
    <Section title="Partidos del equipo">
      <DataTable<Match> rows={data ? rows : null} empty="Aún no hay partidos programados." columns={[
        { key: "code", label: "Partido" },
        { key: "e", label: "Encuentro", render: (m) => `${m.home?.name ?? "—"} vs ${m.away?.name ?? "—"}` },
        { key: "f", label: "Fecha", render: (m) => fmtShort(m.scheduled_at) },
        { key: "v", label: "Sede", render: (m) => m.venues?.name ?? "—" },
        { key: "r", label: "Marcador", render: (m) => m.home_score != null ? `${m.home_score} – ${m.away_score}` : "—" },
        { key: "s", label: "Estado", render: (m) => <StatusBadge status={m.status} /> },
        { key: "a", label: "", render: (m) => <Row>
          {m.status === "programado" && <Link href={`/partidos/${m.id}/alineacion?team=${team.id}`}><Button size="small" appearance="primary">Alineación</Button></Link>}
          {["finalizado", "validado"].includes(m.status) && <Link href={`/disciplina/reclamaciones/nueva?match=${m.id}&team=${team.id}`}><Button size="small">Reclamar</Button></Link>}
        </Row> },
      ]} />
      <Text size={200}>Plazo para enviar alineación: hasta 30 min antes del inicio.</Text>
    </Section>
  );
}
