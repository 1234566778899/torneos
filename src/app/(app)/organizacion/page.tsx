"use client";

import { Button, Card, Checkbox, Dropdown, Field, Input, Option, Radio, RadioGroup, Subtitle2, Text, Textarea, tokens } from "@fluentui/react-components";
import { useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { useApp } from "@/components/AppContext";
import { DataTable, FormDialog, Grid, Info, Kpi, PageHeader, RouteTabs, Row, Section, Stack, StatusBadge, useNotify } from "@/components/ui";
import { fmtDate, fmtDateTime, money, ROLE_LABEL } from "@/lib/format";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Membership, Org } from "@/lib/types";

export default function Page() { return <Suspense><Organizacion /></Suspense>; }

function Organizacion() {
  const app = useApp();
  const params = useSearchParams();
  const [tab, setTab] = useState(params.get("tab") ?? "miembros");
  if (!app.org) return <><PageHeader title="Organización" /><Info>Selecciona una organización en el selector superior o crea una.</Info></>;
  return (
    <>
      <PageHeader crumbs={`Organización / ${app.org.name}`} title={app.org.name} badge={app.org.status} />
      <RouteTabs value={tab} onChange={setTab} tabs={[{ value: "miembros", label: "Miembros y roles" }, { value: "marca", label: "Marca" }, { value: "auditoria", label: "Auditoría" }, { value: "suscripcion", label: "Suscripción" }, { value: "soporte", label: "Soporte" }]} />
      {tab === "miembros" && <Miembros org={app.org} />}
      {tab === "marca" && <Marca org={app.org} />}
      {tab === "auditoria" && <Auditoria org={app.org} />}
      {tab === "suscripcion" && <Suscripcion org={app.org} />}
      {tab === "soporte" && <Soporte org={app.org} />}
    </>
  );
}

function Miembros({ org }: { org: Org }) {
  const app = useApp();
  const notify = useNotify();
  const { data, reload } = useQuery(() => sb().from("memberships").select("*").eq("org_id", org.id).order("created_at"), [org.id]);
  const { data: teams } = useQuery(() => sb().from("teams").select("id, name").order("name"), []);
  const [q, setQ] = useState("");
  const [role, setRole] = useState("todos");
  const [inv, setInv] = useState<Partial<Membership> | null>(null);
  const rows = ((data ?? []) as Membership[]).filter((m) => (role === "todos" || m.role === role) && (!q || `${m.display_name} ${m.email}`.toLowerCase().includes(q.toLowerCase())));
  const scopes = [{ id: "", label: "Toda la organización", type: "org" }, ...app.tournaments.map((t) => ({ id: t.id, label: t.name, type: "torneo" })), ...((teams ?? []) as { id: string; name: string }[]).map((t) => ({ id: t.id, label: `Equipo ${t.name}`, type: "equipo" }))];

  const setStatus = async (m: Membership, status: string) => { await sb().from("memberships").update({ status }).eq("id", m.id); reload(); };
  const resend = async (m: Membership) => { await sb().from("memberships").update({ expires_at: new Date(Date.now() + 7 * 864e5).toISOString(), invited_at: new Date().toISOString() }).eq("id", m.id); notify(`Invitación renovada. Pide a ${m.email} que se registre o inicie sesión con ese correo.`); reload(); };

  return (
    <Stack>
      <Row justify="space-between">
        <Row>
          <Input placeholder="Buscar por nombre o correo…" value={q} onChange={(_, d) => setQ(d.value)} />
          <Dropdown value={`Rol: ${role === "todos" ? "Todos" : ROLE_LABEL[role]}`} onOptionSelect={(_, d) => setRole(d.optionValue!)}>{["todos", "organizador", "arbitro", "delegado", "controlador", "tesorero"].map((r) => <Option key={r} value={r}>{r === "todos" ? "Todos" : ROLE_LABEL[r]}</Option>)}</Dropdown>
        </Row>
        <Button appearance="primary" onClick={() => setInv({ role: "arbitro", scope_type: "org", email: "" })}>Invitar colaborador</Button>
      </Row>
      <Section>
        <DataTable<Membership> rows={data ? rows : null} columns={[
          { key: "n", label: "Miembro", render: (m) => <strong>{m.display_name ?? m.email}</strong> }, { key: "email", label: "Correo" },
          { key: "r", label: "Rol", render: (m) => ROLE_LABEL[m.role] + (m.referee_category ? ` · ${m.referee_category}` : "") },
          { key: "s", label: "Alcance", render: (m) => m.scope_label ?? "Toda la organización" },
          { key: "st", label: "Estado", render: (m) => <StatusBadge status={m.status} /> },
          { key: "a", label: "", render: (m) => m.user_id === app.userId ? null : <Row gap={4}>
            {m.status === "invitado" && <Button size="small" onClick={() => resend(m)}>Reenviar</Button>}
            <Button size="small" onClick={() => setInv(m)}>Editar</Button>
            {m.status === "activo" && <Button size="small" appearance="subtle" onClick={() => setStatus(m, "suspendido")}>Suspender</Button>}
            {m.status === "suspendido" && <Button size="small" appearance="subtle" onClick={() => setStatus(m, "activo")}>Reactivar</Button>}
          </Row> },
        ]} />
        <Info>Las operaciones sin permiso también se rechazan desde la base de datos (RLS). Un usuario solo ve las organizaciones a las que pertenece.</Info>
      </Section>
      {inv && (
        <FormDialog open title={inv.id ? "Editar miembro" : "Invitar colaborador"} onOpenChange={(o) => !o && setInv(null)} submitLabel={inv.id ? "Guardar" : "Enviar invitación"}
          onSubmit={async () => {
            if (!inv.email?.includes("@")) return "Correo inválido";
            const row = { org_id: org.id, email: inv.email.trim().toLowerCase(), display_name: inv.display_name || null, role: inv.role, scope_type: inv.scope_type ?? "org", scope_id: inv.scope_id || null, scope_label: inv.scope_label ?? "Toda la organización", referee_category: inv.role === "arbitro" ? inv.referee_category ?? null : null };
            must(inv.id ? await sb().from("memberships").update(row).eq("id", inv.id) : await sb().from("memberships").insert({ ...row, status: "invitado" }));
            if (!inv.id) await sb().rpc("notify_email_invite", { p_email: row.email, p_org: org.id });
            notify(inv.id ? "Miembro actualizado" : `Invitación creada. ${row.email} quedará activo al iniciar sesión con ese correo.`); reload();
          }}>
          <Field label="Correo electrónico" required><Input type="email" disabled={!!inv.id} value={inv.email ?? ""} onChange={(_, d) => setInv({ ...inv, email: d.value })} placeholder="nombre@correo.com" /></Field>
          <Field label="Nombre"><Input value={inv.display_name ?? ""} onChange={(_, d) => setInv({ ...inv, display_name: d.value })} /></Field>
          <Field label="Rol" required><Dropdown value={ROLE_LABEL[inv.role ?? "arbitro"]} onOptionSelect={(_, d) => setInv({ ...inv, role: d.optionValue })}>{["organizador", "arbitro", "delegado", "controlador", "tesorero"].map((r) => <Option key={r} value={r}>{ROLE_LABEL[r]}</Option>)}</Dropdown></Field>
          {inv.role === "arbitro" && <Field label="Categoría de árbitro"><Dropdown value={inv.referee_category ?? ""} onOptionSelect={(_, d) => setInv({ ...inv, referee_category: d.optionValue })}>{["Nacional", "Regional", "Distrital", "Aficionado"].map((x) => <Option key={x}>{x}</Option>)}</Dropdown></Field>}
          <Field label="Alcance del permiso" required>
            <RadioGroup value={inv.scope_type ?? "org"} onChange={(_, d) => setInv({ ...inv, scope_type: d.value, scope_id: null, scope_label: d.value === "org" ? "Toda la organización" : null })}>
              <Radio value="org" label="Toda la organización" /><Radio value="torneo" label="Torneo específico" /><Radio value="equipo" label="Equipo o recurso específico" />
            </RadioGroup>
          </Field>
          {inv.scope_type && inv.scope_type !== "org" && (
            <Dropdown placeholder="Selecciona" value={inv.scope_label ?? ""} onOptionSelect={(_, d) => { const s = scopes.find((x) => x.id === d.optionValue); setInv({ ...inv, scope_id: s?.id, scope_label: s?.label }); }}>
              {scopes.filter((s) => s.type === inv.scope_type).map((s) => <Option key={s.id} value={s.id}>{s.label}</Option>)}
            </Dropdown>
          )}
          <Text size={200}>La invitación vence en 7 días. Al iniciar sesión con ese correo se asigna el rol autorizado.</Text>
        </FormDialog>
      )}
    </Stack>
  );
}

function Marca({ org }: { org: Org }) {
  const app = useApp();
  const notify = useNotify();
  const [f, setF] = useState({ name: org.name, slug: org.slug, primary_color: org.primary_color, secondary_color: org.secondary_color, logo_url: org.logo_url });
  const fileRef = useRef<HTMLInputElement>(null);
  const upload = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) return notify("Máx. 2 MB", "error");
    const path = `${org.id}/escudo-${Date.now()}.${file.name.split(".").pop()}`;
    const { error } = await sb().storage.from("marca").upload(path, file, { upsert: true });
    if (error) return notify(error.message, "error");
    setF({ ...f, logo_url: sb().storage.from("marca").getPublicUrl(path).data.publicUrl });
  };
  const save = async () => {
    const { error } = await sb().from("organizations").update(f).eq("id", org.id);
    if (error) return notify(error.message.includes("duplicate") ? "Esa dirección ya está en uso" : error.message, "error");
    notify("Marca guardada"); app.reload();
  };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(340px,1fr))", gap: 16 }}>
      <Section title="Identidad" actions={<Button appearance="primary" onClick={save}>Guardar</Button>}>
        <Field label="Nombre público" required><Input value={f.name} onChange={(_, d) => setF({ ...f, name: d.value })} /></Field>
        <Field label="Dirección del portal" hint={`torneopro.pe/${f.slug}`}><Input value={f.slug} onChange={(_, d) => setF({ ...f, slug: d.value })} /></Field>
        <Field label="Escudo">
          <Row>{f.logo_url && <img src={f.logo_url} alt="Escudo" style={{ width: 48, height: 48, objectFit: "contain" }} />}
            <input ref={fileRef} type="file" accept="image/png,image/svg+xml,image/jpeg" hidden onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
            <Button onClick={() => fileRef.current?.click()}>Subir escudo (PNG/SVG, máx. 2 MB)</Button></Row>
        </Field>
        <Row>
          <Field label="Color primario"><Row><input type="color" value={f.primary_color} onChange={(e) => setF({ ...f, primary_color: e.target.value })} /><Input value={f.primary_color} onChange={(_, d) => setF({ ...f, primary_color: d.value })} style={{ width: 110 }} /></Row></Field>
          <Field label="Color secundario"><Row><input type="color" value={f.secondary_color} onChange={(e) => setF({ ...f, secondary_color: e.target.value })} /><Input value={f.secondary_color} onChange={(_, d) => setF({ ...f, secondary_color: d.value })} style={{ width: 110 }} /></Row></Field>
        </Row>
        {org.plan_id !== "pro" && <Info>La marca propia en el portal está incluida en el plan Pro.</Info>}
      </Section>
      <Section title="Vista previa del portal público" subtitle="Así verán tu organización">
        <Card style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ background: f.primary_color, color: "#fff", padding: 16, display: "flex", gap: 12, alignItems: "center" }}>
            {f.logo_url ? <img src={f.logo_url} alt="" style={{ width: 40, height: 40, objectFit: "contain", background: "#fff", borderRadius: 8 }} /> : <div style={{ width: 40, height: 40, borderRadius: 8, background: f.secondary_color }} />}
            <Subtitle2 style={{ color: "#fff" }}>{f.name}</Subtitle2>
          </div>
          <div style={{ padding: 16 }}>
            {app.tournaments.slice(0, 2).map((t) => <Row key={t.id} justify="space-between"><Text>{t.name}</Text><StatusBadge status={t.status} /></Row>)}
            <div style={{ height: 4, width: 60, background: f.secondary_color, marginTop: 8 }} />
          </div>
        </Card>
      </Section>
    </div>
  );
}

type Audit = { id: number; created_at: string; actor_name: string; entity: string; action: string; change: string | null };

function Auditoria({ org }: { org: Org }) {
  const [page, setPage] = useState(0);
  const [q, setQ] = useState("");
  const [from, setFrom] = useState(new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const size = 20;
  const { data } = useQuery(async () => {
    let qb = sb().from("audit_log").select("*", { count: "exact" }).eq("org_id", org.id).gte("created_at", from).lte("created_at", to + "T23:59:59").order("created_at", { ascending: false }).range(page * size, page * size + size - 1);
    if (q) qb = qb.or(`entity.ilike.%${q}%,actor_name.ilike.%${q}%,change.ilike.%${q}%`);
    const r = await qb;
    return { data: { rows: r.data as Audit[], count: r.count ?? 0 }, error: r.error };
  }, [org.id, page, q, from, to]);
  const exportCsv = async () => {
    const { data: all } = await sb().from("audit_log").select("*").eq("org_id", org.id).gte("created_at", from).lte("created_at", to + "T23:59:59").order("created_at", { ascending: false });
    const csv = ["Fecha,Actor,Entidad,Acción,Cambio", ...((all ?? []) as Audit[]).map((a) => [a.created_at, a.actor_name, `"${a.entity}"`, a.action, `"${a.change ?? ""}"`].join(","))].join("\n");
    const el = document.createElement("a"); el.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })); el.download = "auditoria.csv"; el.click();
  };
  return (
    <Section title="Auditoría de cambios sensibles" actions={<Button onClick={exportCsv}>Exportar CSV</Button>}>
      <Row><Input type="date" value={from} onChange={(_, d) => setFrom(d.value)} /><Input type="date" value={to} onChange={(_, d) => setTo(d.value)} /><Input placeholder="Buscar…" value={q} onChange={(_, d) => { setQ(d.value); setPage(0); }} /></Row>
      <DataTable<Audit> rows={data?.rows ?? null} empty="Sin registros en el periodo." columns={[
        { key: "d", label: "Fecha y hora", render: (a) => fmtDateTime(a.created_at) }, { key: "actor_name", label: "Actor" }, { key: "entity", label: "Entidad" },
        { key: "action", label: "Acción" }, { key: "change", label: "Cambio", render: (a) => <Text size={200}>{a.change ?? "—"}</Text> },
      ]} />
      <Row justify="space-between"><Text size={200}>Mostrando {page * size + 1}–{Math.min((page + 1) * size, data?.count ?? 0)} de {data?.count ?? 0}</Text>
        <Row><Button size="small" disabled={!page} onClick={() => setPage(page - 1)}>Anterior</Button><Button size="small" disabled={(page + 1) * size >= (data?.count ?? 0)} onClick={() => setPage(page + 1)}>Siguiente</Button></Row></Row>
    </Section>
  );
}

type Plan = { id: string; name: string; price: number; max_tournaments: number | null; max_teams: number | null; ticket_fee_pct: number | null; custom_brand: boolean };

function Suscripcion({ org }: { org: Org }) {
  const app = useApp();
  const notify = useNotify();
  const { data: plans } = useQuery(() => sb().from("plans").select("*").order("sort"), []);
  const { data: teams } = useQuery(async () => {
    const ids = app.tournaments.map((t) => t.id);
    if (!ids.length) return { data: 0, error: null };
    const r = await sb().from("registrations").select("id", { count: "exact", head: true }).in("tournament_id", ids).eq("status", "aprobada");
    return { data: r.count ?? 0, error: r.error };
  }, [app.tournaments.length]);
  const [change, setChange] = useState<Plan | null>(null);
  const [ack, setAck] = useState(false);
  const ps = (plans ?? []) as Plan[];
  const cur = ps.find((p) => p.id === org.plan_id);
  const active = app.tournaments.filter((t) => ["publicado", "en_curso"].includes(t.status)).length;
  return (
    <Stack>
      <Grid>
        <Kpi label="Plan actual" value={cur?.name ?? org.plan_id} hint={cur ? `${money(cur.price)} / mes` : ""} />
        <Kpi label="Próxima renovación" value={fmtDate(org.renews_at)} />
        <Kpi label="Torneos activos" value={`${active} / ${cur?.max_tournaments ?? "ilimitado"}`} />
        <Kpi label="Equipos" value={`${teams ?? 0} / ${cur?.max_teams ?? "ilimitado"}`} />
      </Grid>
      <Grid min={240}>
        {ps.map((p) => (
          <Card key={p.id} style={{ padding: 16, gap: 6, border: p.id === org.plan_id ? `2px solid ${tokens.colorBrandStroke1}` : undefined }}>
            <Subtitle2>{p.name}</Subtitle2><Text size={500} weight="bold">{p.price ? `${money(p.price)} / mes` : "S/ 0"}</Text>
            <Text>✓ {p.max_tournaments ? `${p.max_tournaments} torneos activos` : "Torneos ilimitados"}</Text>
            <Text>✓ {p.max_teams ? `${p.max_teams} equipos` : "Equipos ilimitados"}</Text>
            <Text>✓ {p.ticket_fee_pct == null ? "Sin venta de entradas" : `Entradas: ${p.ticket_fee_pct} % comisión`}{p.custom_brand ? " · marca propia" : ""}</Text>
            {p.id !== org.plan_id && <Button onClick={() => { setChange(p); setAck(false); }}>Cambiar a {p.name}</Button>}
          </Card>
        ))}
      </Grid>
      <Info>El cobro de la suscripción se integrará con el proveedor de pagos (D-39). Por ahora el cambio de plan se registra directamente.</Info>
      {change && (
        <FormDialog open title={`Cambiar a ${change.name}`} onOpenChange={(o) => !o && setChange(null)} submitLabel="Confirmar cambio"
          onSubmit={async () => {
            if (!ack) return "Confirma que leíste las condiciones";
            const { error } = await sb().rpc("change_plan", { p_org: org.id, p_plan: change.id });
            if (error) throw new Error(error.message);
            notify("Plan actualizado"); app.reload();
          }}>
          <Row justify="space-between"><Text>Nuevo precio</Text><Text weight="bold">{money(change.price)} / mes</Text></Row>
          <Row justify="space-between"><Text>Efectivo desde</Text><Text>{fmtDate(org.renews_at)}</Text></Row>
          {change.max_tournaments != null && active > change.max_tournaments && <Info intent="warning">Tienes {active} torneos activos; {change.name} permite {change.max_tournaments}. No podrás crear nuevos hasta ajustarte.</Info>}
          {cur?.custom_brand && !change.custom_brand && <Info intent="warning">Perderás marca propia en el portal.</Info>}
          <Text size={200}>Al reducir límites no se eliminan datos existentes.</Text>
          <Checkbox checked={ack} onChange={(_, d) => setAck(!!d.checked)} label="He leído las condiciones del cambio" />
        </FormDialog>
      )}
    </Stack>
  );
}

type Ticket = { id: string; code: string; subject: string; category: string; status: string; updated_at: string };

function Soporte({ org }: { org: Org }) {
  const notify = useNotify();
  const { data, reload } = useQuery(() => sb().from("support_tickets").select("*").eq("org_id", org.id).order("created_at", { ascending: false }), [org.id]);
  const [f, setF] = useState({ category: "Fixture", subject: "", description: "" });
  const send = async () => {
    if (!f.subject || !f.description) return notify("Completa asunto y descripción", "warning");
    const { error } = await sb().from("support_tickets").insert({ ...f, org_id: org.id });
    if (error) return notify(error.message, "error");
    notify("Solicitud enviada"); setF({ ...f, subject: "", description: "" }); reload();
  };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(300px,1fr)", gap: 16 }}>
      <Section title="Solicitudes de soporte">
        <DataTable<Ticket> rows={data as Ticket[] | null} empty="Sin solicitudes." columns={[
          { key: "code", label: "N.º" }, { key: "subject", label: "Asunto" }, { key: "category", label: "Categoría" },
          { key: "u", label: "Actualizado", render: (x) => fmtDateTime(x.updated_at) }, { key: "s", label: "Estado", render: (x) => <StatusBadge status={x.status} /> },
        ]} />
      </Section>
      <Section title="Nueva solicitud">
        <Field label="Categoría" required><Dropdown value={f.category} onOptionSelect={(_, d) => setF({ ...f, category: d.optionValue! })}>{["Fixture", "Pagos", "Cuenta", "Entradas", "Otro"].map((x) => <Option key={x}>{x}</Option>)}</Dropdown></Field>
        <Field label="Asunto" required><Input value={f.subject} onChange={(_, d) => setF({ ...f, subject: d.value })} /></Field>
        <Field label="Descripción" required><Textarea rows={5} value={f.description} onChange={(_, d) => setF({ ...f, description: d.value })} placeholder="Cuéntanos qué pasó…" /></Field>
        <Button appearance="primary" onClick={send}>Enviar</Button>
      </Section>
    </div>
  );
}
