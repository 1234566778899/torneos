"use client";

import { Button, Dropdown, Field, Input, Option, Switch, Text, Textarea } from "@fluentui/react-components";
import { useState } from "react";
import { useApp } from "@/components/AppContext";
import { DataTable, FormDialog, Grid, Info, Kpi, PageHeader, RouteTabs, Row, Section, Stack, StatusBadge, useNotify } from "@/components/ui";
import { fmtDate, fmtDateTime, money } from "@/lib/format";
import { must, sb, useQuery } from "@/lib/hooks";

type OrgRow = { id: string; name: string; slug: string; plan_id: string; status: string; suspend_reason: string | null; created_at: string; renews_at: string | null; tournaments: { count: number }[]; memberships: { count: number }[] };
type Plan = { id: string; name: string; price: number; max_tournaments: number | null; max_teams: number | null; ticket_fee_pct: number | null; custom_brand: boolean; sort: number };
type Cat = { id: string; catalog: string; code: string; description: string; active: boolean };
type Mod = { id: string; code: string; type: string; description: string; origin: string | null; contact_email: string | null; status: string; measure: string | null; created_at: string; organizations: { name: string } | null };
type Sup = { id: string; code: string; subject: string; category: string; description: string | null; status: string; updated_at: string; organizations: { name: string } | null };

export default function Admin() {
  const app = useApp();
  const [tab, setTab] = useState("organizaciones");
  if (!app.profile?.is_platform_admin) return <><PageHeader title="Administración" /><Info intent="error">Solo el administrador de la plataforma puede acceder.</Info></>;
  return (
    <>
      <PageHeader crumbs="Plataforma / Administración" title="Administración de TorneoPro" />
      <RouteTabs value={tab} onChange={setTab} tabs={[{ value: "organizaciones", label: "Organizaciones" }, { value: "planes", label: "Planes" }, { value: "catalogos", label: "Configuración global" }, { value: "moderacion", label: "Moderación" }, { value: "soporte", label: "Soporte" }]} />
      {tab === "organizaciones" && <Orgs />}
      {tab === "planes" && <Planes />}
      {tab === "catalogos" && <Catalogos />}
      {tab === "moderacion" && <Moderacion />}
      {tab === "soporte" && <Soporte />}
    </>
  );
}

function Orgs() {
  const notify = useNotify();
  const { data, reload } = useQuery(() => sb().from("organizations").select("*, tournaments(count), memberships(count)").order("created_at", { ascending: false }), []);
  const { data: plans } = useQuery(() => sb().from("plans").select("id, name, price").order("sort"), []);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<OrgRow | null>(null);
  const [reason, setReason] = useState("");
  const orgs = (data ?? []) as OrgRow[];
  const ps = (plans ?? []) as Plan[];
  const mrr = orgs.filter((o) => o.status === "activa").reduce((a, o) => a + Number(ps.find((p) => p.id === o.plan_id)?.price ?? 0), 0);
  const rows = orgs.filter((o) => !q || `${o.name} ${o.slug}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <Stack>
      <Grid>
        <Kpi label="Organizaciones" value={orgs.length} hint={`${orgs.filter((o) => o.status === "activa").length} activas`} />
        <Kpi label="Suspendidas" value={orgs.filter((o) => o.status === "suspendida").length} />
        <Kpi label="Ingreso mensual recurrente" value={money(mrr)} hint="según plan vigente" />
        <Kpi label="Torneos" value={orgs.reduce((a, o) => a + (o.tournaments?.[0]?.count ?? 0), 0)} />
      </Grid>
      <Section actions={<Input placeholder="Buscar organización…" value={q} onChange={(_, d) => setQ(d.value)} />}>
        <DataTable<OrgRow> rows={data ? rows : null} columns={[
          { key: "name", label: "Organización", render: (o) => <strong>{o.name}</strong> }, { key: "slug", label: "Portal" },
          { key: "p", label: "Plan", render: (o) => ps.find((p) => p.id === o.plan_id)?.name ?? o.plan_id },
          { key: "t", label: "Torneos", render: (o) => o.tournaments?.[0]?.count ?? 0 }, { key: "m", label: "Miembros", render: (o) => o.memberships?.[0]?.count ?? 0 },
          { key: "c", label: "Alta", render: (o) => fmtDate(o.created_at) }, { key: "s", label: "Estado", render: (o) => <StatusBadge status={o.status} /> },
          { key: "a", label: "", render: (o) => <Button size="small" onClick={() => { setSel(o); setReason(o.suspend_reason ?? ""); }}>Gestionar</Button> },
        ]} />
      </Section>
      {sel && (
        <FormDialog open title={`Gestionar ${sel.name}`} onOpenChange={(o) => !o && setSel(null)} danger={sel.status === "activa"}
          submitLabel={sel.status === "activa" ? "Suspender organización" : "Reactivar organización"}
          secondary={<Dropdown value={ps.find((p) => p.id === sel.plan_id)?.name} onOptionSelect={async (_, d) => { const { error } = await sb().from("organizations").update({ plan_id: d.optionValue }).eq("id", sel.id); if (error) notify(error.message, "error"); else { notify("Plan cambiado"); setSel({ ...sel, plan_id: d.optionValue! }); reload(); } }}>{ps.map((p) => <Option key={p.id} value={p.id}>{`Plan ${p.name}`}</Option>)}</Dropdown>}
          onSubmit={async () => {
            const suspend = sel.status === "activa";
            if (suspend && !reason.trim()) return "Indica el motivo de la suspensión";
            must(await sb().from("organizations").update({ status: suspend ? "suspendida" : "activa", suspend_reason: suspend ? reason : null }).eq("id", sel.id));
            notify(suspend ? "Organización suspendida" : "Organización reactivada"); reload();
          }}>
          <Text>Portal: torneopro.pe/{sel.slug} · Renovación {fmtDate(sel.renews_at)}</Text>
          {sel.status === "activa" ? <>
            <Field label="Motivo de suspensión" required><Textarea value={reason} onChange={(_, d) => setReason(d.value)} placeholder="Falta de pago, incumplimiento de términos…" /></Field>
            <Info intent="warning">Sus miembros podrán consultar datos, pero no publicar, vender entradas ni crear torneos hasta reactivarla. Los datos se conservan.</Info>
          </> : <Text>Motivo registrado: {sel.suspend_reason ?? "—"}</Text>}
        </FormDialog>
      )}
    </Stack>
  );
}

function Planes() {
  const { data, reload } = useQuery(() => sb().from("plans").select("*").order("sort"), []);
  const [edit, setEdit] = useState<Partial<Plan> | null>(null);
  const num = (v: string) => (v === "" ? null : Number(v));
  return (
    <Section title="Planes de suscripción" actions={<Button appearance="primary" onClick={() => setEdit({ id: "", name: "", price: 0, custom_brand: false, sort: ((data ?? []) as Plan[]).length + 1 })}>Nuevo plan</Button>}>
      <DataTable<Plan> rows={data as Plan[] | null} columns={[
        { key: "name", label: "Plan", render: (p) => <strong>{p.name}</strong> }, { key: "price", label: "Precio / mes", render: (p) => money(p.price) },
        { key: "t", label: "Torneos activos", render: (p) => p.max_tournaments ?? "Ilimitado" }, { key: "e", label: "Equipos", render: (p) => p.max_teams ?? "Ilimitado" },
        { key: "f", label: "Comisión entradas", render: (p) => p.ticket_fee_pct == null ? "Sin venta" : `${p.ticket_fee_pct} %` },
        { key: "b", label: "Marca propia", render: (p) => p.custom_brand ? "Sí" : "No" },
        { key: "a", label: "", render: (p) => <Button size="small" onClick={() => setEdit(p)}>Editar</Button> },
      ]} />
      <Info>Los cambios de precio aplican desde la siguiente renovación de cada organización. Bajar límites no elimina datos existentes.</Info>
      {edit && (
        <FormDialog open title={edit.name ? `Editar ${edit.name}` : "Nuevo plan"} onOpenChange={(o) => !o && setEdit(null)} submitLabel="Guardar"
          onSubmit={async () => { if (!edit.id || !edit.name) return "Código y nombre obligatorios"; must(await sb().from("plans").upsert(edit)); reload(); }}>
          <Row><Field label="Código" required><Input value={edit.id ?? ""} onChange={(_, d) => setEdit({ ...edit, id: d.value.toLowerCase() })} /></Field>
            <Field label="Nombre" required style={{ flex: 1 }}><Input value={edit.name ?? ""} onChange={(_, d) => setEdit({ ...edit, name: d.value })} /></Field></Row>
          <Row><Field label="Precio mensual (PEN)"><Input type="number" value={String(edit.price ?? 0)} onChange={(_, d) => setEdit({ ...edit, price: Number(d.value) })} /></Field>
            <Field label="Máx. torneos activos" hint="vacío = ilimitado"><Input type="number" value={edit.max_tournaments == null ? "" : String(edit.max_tournaments)} onChange={(_, d) => setEdit({ ...edit, max_tournaments: num(d.value) })} /></Field></Row>
          <Row><Field label="Máx. equipos" hint="vacío = ilimitado"><Input type="number" value={edit.max_teams == null ? "" : String(edit.max_teams)} onChange={(_, d) => setEdit({ ...edit, max_teams: num(d.value) })} /></Field>
            <Field label="Comisión de entradas (%)" hint="vacío = sin venta"><Input type="number" value={edit.ticket_fee_pct == null ? "" : String(edit.ticket_fee_pct)} onChange={(_, d) => setEdit({ ...edit, ticket_fee_pct: num(d.value) })} /></Field></Row>
          <Switch checked={!!edit.custom_brand} onChange={(_, d) => setEdit({ ...edit, custom_brand: d.checked })} label="Incluye marca propia en el portal" />
        </FormDialog>
      )}
    </Section>
  );
}

function Catalogos() {
  const notify = useNotify();
  const { data, reload } = useQuery(() => sb().from("catalog_items").select("*").order("catalog").order("code"), []);
  const items = (data ?? []) as Cat[];
  const cats = [...new Set(items.map((i) => i.catalog))];
  const [cat, setCat] = useState("");
  const [edit, setEdit] = useState<Partial<Cat> | null>(null);
  const cur = cat || cats[0] || "";
  return (
    <Section title="Catálogos globales" subtitle="Valores que usan todas las organizaciones" actions={<Button appearance="primary" onClick={() => setEdit({ catalog: cur, code: "", description: "", active: true })}>Agregar valor</Button>}>
      <Row>{cats.map((c) => <Button key={c} appearance={c === cur ? "primary" : "secondary"} size="small" onClick={() => setCat(c)}>{c}</Button>)}</Row>
      <DataTable<Cat> rows={data ? items.filter((i) => i.catalog === cur) : null} empty="Catálogo vacío." columns={[
        { key: "code", label: "Código" }, { key: "description", label: "Descripción" },
        { key: "a", label: "Activo", render: (i) => <Switch checked={i.active} onChange={async (_, d) => { await sb().from("catalog_items").update({ active: d.checked }).eq("id", i.id); reload(); }} /> },
        { key: "e", label: "", render: (i) => <Button size="small" onClick={() => setEdit(i)}>Editar</Button> },
      ]} />
      {edit && (
        <FormDialog open title={edit.id ? "Editar valor" : "Nuevo valor"} onOpenChange={(o) => !o && setEdit(null)} submitLabel="Guardar"
          onSubmit={async () => { if (!edit.catalog || !edit.code || !edit.description) return "Completa todos los campos"; must(edit.id ? await sb().from("catalog_items").update(edit).eq("id", edit.id) : await sb().from("catalog_items").insert(edit)); notify("Guardado"); reload(); }}>
          <Field label="Catálogo" required hint="p. ej. tipos_documento, posiciones, motivos_sancion"><Input value={edit.catalog ?? ""} onChange={(_, d) => setEdit({ ...edit, catalog: d.value })} /></Field>
          <Field label="Código" required><Input value={edit.code ?? ""} onChange={(_, d) => setEdit({ ...edit, code: d.value })} /></Field>
          <Field label="Descripción" required><Input value={edit.description ?? ""} onChange={(_, d) => setEdit({ ...edit, description: d.value })} /></Field>
        </FormDialog>
      )}
    </Section>
  );
}

function Moderacion() {
  const notify = useNotify();
  const { data, reload } = useQuery(() => sb().from("moderation_reports").select("*, organizations(name)").order("created_at", { ascending: false }), []);
  const [st, setSt] = useState("abiertos");
  const [sel, setSel] = useState<Mod | null>(null);
  const [f, setF] = useState({ status: "resuelto", measure: "" });
  const rows = ((data ?? []) as Mod[]).filter((m) => st === "todos" || (st === "abiertos" ? ["nuevo", "en_revision"].includes(m.status) : m.status === st));
  return (
    <Section title="Reportes de contenido y errores" actions={<Dropdown value={st} onOptionSelect={(_, d) => setSt(d.optionValue!)}>{["abiertos", "todos", "resuelto", "descartado"].map((x) => <Option key={x}>{x}</Option>)}</Dropdown>}>
      <DataTable<Mod> rows={data ? rows : null} empty="No hay reportes." columns={[
        { key: "code", label: "N.º" }, { key: "type", label: "Tipo" }, { key: "o", label: "Organización", render: (m) => m.organizations?.name ?? "—" },
        { key: "d", label: "Descripción", render: (m) => <Text size={200}>{m.description.slice(0, 90)}</Text> }, { key: "f", label: "Fecha", render: (m) => fmtDateTime(m.created_at) },
        { key: "s", label: "Estado", render: (m) => <StatusBadge status={m.status} /> },
        { key: "a", label: "", render: (m) => <Button size="small" onClick={() => { setSel(m); setF({ status: "resuelto", measure: m.measure ?? "" }); }}>Revisar</Button> },
      ]} />
      {sel && (
        <FormDialog open title={`Reporte ${sel.code}`} onOpenChange={(o) => !o && setSel(null)} submitLabel="Guardar decisión"
          onSubmit={async () => { must(await sb().from("moderation_reports").update(f).eq("id", sel.id)); notify("Reporte actualizado"); reload(); }}>
          <Text weight="semibold">{sel.type} · {sel.origin}</Text>
          <Text style={{ whiteSpace: "pre-wrap" }}>{sel.description}</Text>
          {sel.contact_email && <Text size={200}>Contacto: {sel.contact_email}</Text>}
          <Field label="Estado"><Dropdown value={f.status} onOptionSelect={(_, d) => setF({ ...f, status: d.optionValue! })}>{["en_revision", "resuelto", "descartado"].map((x) => <Option key={x}>{x}</Option>)}</Dropdown></Field>
          <Field label="Medida adoptada"><Textarea value={f.measure} onChange={(_, d) => setF({ ...f, measure: d.value })} placeholder="Se avisó al organizador para corregir el resultado…" /></Field>
        </FormDialog>
      )}
    </Section>
  );
}

function Soporte() {
  const { data, reload } = useQuery(() => sb().from("support_tickets").select("*, organizations(name)").order("updated_at", { ascending: false }), []);
  const [sel, setSel] = useState<Sup | null>(null);
  return (
    <Section title="Solicitudes de soporte">
      <DataTable<Sup> rows={data as Sup[] | null} empty="Sin solicitudes." columns={[
        { key: "code", label: "N.º" }, { key: "o", label: "Organización", render: (x) => x.organizations?.name ?? "—" }, { key: "subject", label: "Asunto" },
        { key: "category", label: "Categoría" }, { key: "u", label: "Actualizado", render: (x) => fmtDateTime(x.updated_at) },
        { key: "s", label: "Estado", render: (x) => <StatusBadge status={x.status} /> },
        { key: "a", label: "", render: (x) => <Button size="small" onClick={() => setSel(x)}>Atender</Button> },
      ]} />
      {sel && (
        <FormDialog open title={`${sel.code} · ${sel.subject}`} onOpenChange={(o) => !o && setSel(null)} submitLabel="Guardar"
          onSubmit={async () => { must(await sb().from("support_tickets").update({ status: sel.status }).eq("id", sel.id)); reload(); }}>
          <Text style={{ whiteSpace: "pre-wrap" }}>{sel.description}</Text>
          <Field label="Estado"><Dropdown value={sel.status} onOptionSelect={(_, d) => setSel({ ...sel, status: d.optionValue! })}>{["abierto", "en_proceso", "cerrado"].map((x) => <Option key={x}>{x}</Option>)}</Dropdown></Field>
        </FormDialog>
      )}
    </Section>
  );
}
