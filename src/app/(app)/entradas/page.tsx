"use client";

import { Button, Dropdown, Field, Input, Option, Radio, RadioGroup, Text, Textarea } from "@fluentui/react-components";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { MATCH_SEL } from "../fixture/Calendario";
import { useApp } from "@/components/AppContext";
import { NeedTournament } from "@/components/NeedTournament";
import { DataTable, FormDialog, Grid, Info, Kpi, PageHeader, RouteTabs, Row, Section, Stack, StatusBadge, useNotify } from "@/components/ui";
import { fmtDateTime, fmtShort, money } from "@/lib/format";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Match, Tournament } from "@/lib/types";
import { EVENT_SEL, type Avail, type TEvent } from "@/lib/tickets";


export default function Page() { return <Suspense><Entradas /></Suspense>; }

function Entradas() {
  const params = useSearchParams();
  const [tab, setTab] = useState(params.get("tab") ?? "eventos");
  return (
    <NeedTournament title="Entradas">
      {(t) => (
        <>
          <PageHeader crumbs={`${t.name} / Entradas`} title="Entradas" />
          <RouteTabs value={tab} onChange={setTab} tabs={[{ value: "eventos", label: "Eventos de venta" }, { value: "conciliacion", label: "Conciliación" }, { value: "accesos", label: "Accesos" }]} />
          {tab === "eventos" && <Eventos t={t} />}
          {tab === "conciliacion" && <Conciliacion t={t} />}
          {tab === "accesos" && <Accesos t={t} />}
        </>
      )}
    </NeedTournament>
  );
}

function useEvents(t: Tournament) {
  const ev = useQuery(() => sb().from("ticket_events").select(EVENT_SEL).eq("tournament_id", t.id).order("created_at"), [t.id]);
  const ids = ((ev.data ?? []) as TEvent[]).map((e) => e.id);
  const av = useQuery(async () => ids.length ? sb().from("sector_availability").select("*").in("event_id", ids) : { data: [], error: null }, [ids.join()]);
  return { events: (ev.data ?? null) as TEvent[] | null, avail: (av.data ?? []) as Avail[], reload: () => { ev.reload(); av.reload(); } };
}

function Eventos({ t }: { t: Tournament }) {
  const app = useApp();
  const notify = useNotify();
  const { events, avail, reload } = useEvents(t);
  const { data: ms } = useQuery(() => sb().from("matches").select(MATCH_SEL).eq("tournament_id", t.id).in("status", ["programado", "aplazado"]).order("scheduled_at"), [t.id]);
  const [newOpen, setNewOpen] = useState(false);
  const [mid, setMid] = useState("");
  const [court, setCourt] = useState(false);
  const [cf, setCf] = useState({ event: "", sector: "", qty: 2, name: "Prensa", email: "" });
  const [cancel, setCancel] = useState<TEvent | null>(null);
  const [cmode, setCmode] = useState("cancelar");
  const [cmsg, setCmsg] = useState("");
  const sum = (e: string, k: keyof Avail) => avail.filter((a) => a.event_id === e).reduce((x, a) => x + Number(a[k]), 0);
  const plan = app.org?.plan_id;

  const createEvent = async () => {
    const m = ((ms ?? []) as (Match & { venues: { name: string; capacity: number } | null })[]).find((x) => x.id === mid);
    if (!m) return "Selecciona un partido";
    const cap = m.venues?.capacity || 1000;
    const { data: ev, error } = await sb().from("ticket_events").insert({
      tournament_id: t.id, match_id: m.id, name: `${m.code} · ${m.home?.name} vs ${m.away?.name}`, capacity: cap, status: "borrador",
      sale_start: new Date().toISOString(), sale_end: m.scheduled_at ? new Date(new Date(m.scheduled_at).getTime() - 90 * 60000).toISOString() : null,
    }).select().single();
    if (error) throw new Error(error.message);
    must(await sb().from("ticket_sectors").insert([
      { event_id: ev.id, name: "Occidente", prefix: "OCC", price: 25, quota: Math.round(cap * 0.3), gate: "Puerta 2" },
      { event_id: ev.id, name: "Oriente", prefix: "ORI", price: 15, quota: Math.round(cap * 0.4), gate: "Puerta 3" },
      { event_id: ev.id, name: "Norte (popular)", prefix: "NOR", price: 10, quota: cap - Math.round(cap * 0.3) - Math.round(cap * 0.4), gate: "Puerta 4" },
    ]));
    reload();
  };

  return (
    <Stack>
      <Row justify="space-between">
        <Info intent={plan === "gratuito" ? "warning" : "success"}>{plan === "gratuito" ? "Tu plan Gratuito no incluye venta de entradas: puedes configurar eventos y emitir cortesías. Cambia de plan para vender." : `Cuenta de comercio: habilitada (pago simulado hasta integrar la pasarela) · Responsable: ${app.profile?.full_name} · Moneda ${t.currency}`}</Info>
        <Row><Button onClick={() => setCourt(true)}>Emitir cortesías</Button><Button appearance="primary" onClick={() => setNewOpen(true)}>Habilitar venta</Button></Row>
      </Row>
      <Section>
        <DataTable<TEvent> rows={events} empty="Aún no hay eventos de venta." columns={[
          { key: "n", label: "Evento", render: (e) => <strong>{e.name}</strong> },
          { key: "f", label: "Fecha", render: (e) => fmtShort(e.matches?.scheduled_at) },
          { key: "v", label: "Sede", render: (e) => e.matches?.venues?.name ?? "—" },
          { key: "cap", label: "Aforo", render: (e) => e.capacity.toLocaleString("es-PE") },
          { key: "s", label: "Vendidas", render: (e) => sum(e.id, "sold") },
          { key: "c", label: "Cortesías", render: (e) => sum(e.id, "courtesy") },
          { key: "w", label: "Venta", render: (e) => `${fmtDateTime(e.sale_start).slice(0, 5)} – ${fmtDateTime(e.sale_end).slice(0, 5)} ${fmtDateTime(e.sale_end).slice(-5)}` },
          { key: "st", label: "Estado", render: (e) => <StatusBadge status={e.status} /> },
          { key: "a", label: "", render: (e) => <Row gap={4}>
            <Link href={`/entradas/${e.id}`}><Button size="small">Configurar</Button></Link>
            {e.status !== "cancelado" ? <Button size="small" appearance="subtle" onClick={() => { setCancel(e); setCmsg(""); }}>Cancelar / cambiar</Button> : <Link href="/entradas?tab=conciliacion"><Button size="small" appearance="subtle">Devoluciones</Button></Link>}
          </Row> },
        ]} />
      </Section>
      <FormDialog open={newOpen} onOpenChange={setNewOpen} title="Habilitar venta para un partido" submitLabel="Crear evento" onSubmit={createEvent}>
        <Dropdown placeholder="Selecciona un partido" onOptionSelect={(_, d) => setMid(d.optionValue!)}>
          {((ms ?? []) as Match[]).filter((m) => !(events ?? []).some((e) => e.match_id === m.id)).map((m) => <Option key={m.id} value={m.id}>{`${m.code} · ${m.home?.name ?? "?"} vs ${m.away?.name ?? "?"} · ${fmtShort(m.scheduled_at)}`}</Option>)}
        </Dropdown>
        <Text size={200}>Se crea en Borrador con 3 sectores sugeridos según el aforo de la sede. Ajusta precios y cupos en «Configurar» y luego habilita la venta.</Text>
      </FormDialog>
      <FormDialog open={court} onOpenChange={setCourt} title="Emitir cortesías" submitLabel="Emitir"
        onSubmit={async () => {
          if (!cf.event || !cf.sector) return "Selecciona evento y sector";
          must(await sb().rpc("buy_tickets", { p_event: cf.event, p_items: [{ sector_id: cf.sector, qty: cf.qty }], p_buyer_name: `Cortesía · ${cf.name}`, p_buyer_email: cf.email || "cortesias@torneopro.pe", p_payment_method: "Cortesía", p_receipt: "Ninguno", p_courtesy: true }));
          notify(`${cf.qty} cortesías emitidas`); reload();
        }}>
        <Field label="Evento" required><Dropdown placeholder="Selecciona" onOptionSelect={(_, d) => setCf({ ...cf, event: d.optionValue!, sector: "" })}>{(events ?? []).filter((e) => e.status !== "cancelado").map((e) => <Option key={e.id} value={e.id}>{e.name}</Option>)}</Dropdown></Field>
        <Field label="Sector" required><Dropdown placeholder="Selecciona" disabled={!cf.event} onOptionSelect={(_, d) => setCf({ ...cf, sector: d.optionValue! })}>{avail.filter((a) => a.event_id === cf.event).map((a) => <Option key={a.sector_id} value={a.sector_id}>{`${a.name} · ${a.available} disponibles`}</Option>)}</Dropdown></Field>
        <Row><Field label="Cantidad"><Input type="number" value={String(cf.qty)} onChange={(_, d) => setCf({ ...cf, qty: Number(d.value) })} /></Field>
          <Field label="Destinatario" style={{ flex: 1 }}><Input value={cf.name} onChange={(_, d) => setCf({ ...cf, name: d.value })} /></Field></Row>
        <Field label="Correo de envío"><Input value={cf.email} onChange={(_, d) => setCf({ ...cf, email: d.value })} /></Field>
      </FormDialog>
      {cancel && (
        <FormDialog open title="Cancelar o cambiar evento" onOpenChange={(o) => !o && setCancel(null)} submitLabel={cmode === "cancelar" ? "Confirmar cancelación" : "Notificar cambio"} danger={cmode === "cancelar"}
          onSubmit={async () => {
            if (!cmsg.trim()) return "Escribe el mensaje a compradores";
            if (cmode === "cancelar") {
              const { data: orders } = await sb().from("orders").select("id, subtotal").eq("event_id", cancel.id).eq("status", "confirmado");
              must(await sb().from("tickets").update({ status: "anulada" }).eq("event_id", cancel.id).neq("status", "usada"));
              for (const o of orders ?? []) await sb().from("orders").update({ status: "reembolsado", refund_amount: o.subtotal }).eq("id", o.id);
              const refund = (orders ?? []).reduce((a: number, o: { subtotal: number }) => a + Number(o.subtotal), 0);
              if (refund) await sb().from("finance_movements").insert({ org_id: t.org_id, tournament_id: t.id, concept: `Devoluciones ${cancel.name}`, type: "egreso", category: "Devoluciones", amount: refund, status: "pendiente" });
              must(await sb().from("ticket_events").update({ status: "cancelado", cancel_message: cmsg }).eq("id", cancel.id));
            }
            await sb().rpc("notify_event_buyers", { p_event: cancel.id, p_title: cmode === "cancelar" ? "Evento cancelado" : "Cambio en el evento", p_body: cmsg });
            notify(cmode === "cancelar" ? "Evento cancelado y devoluciones registradas" : "Compradores notificados"); reload();
          }}>
          <Text weight="semibold">{cancel.name}</Text>
          <Text>{sum(cancel.id, "sold")} entradas vendidas</Text>
          <RadioGroup value={cmode} onChange={(_, d) => setCmode(d.value)}>
            <Radio value="cambio" label="Cambio de fecha o sede: las entradas siguen siendo válidas" />
            <Radio value="cancelar" label="Cancelación: anular entradas y habilitar devolución" />
          </RadioGroup>
          {cmode === "cancelar" && <Field label="Política de devolución"><Dropdown defaultValue="Devolución total por el mismo medio de pago"><Option>Devolución total por el mismo medio de pago</Option><Option>Devolución sin cargo por servicio</Option></Dropdown></Field>}
          <Field label="Mensaje a compradores" required><Textarea value={cmsg} onChange={(_, d) => setCmsg(d.value)} placeholder="El partido fue cancelado por resolución…" /></Field>
          <Info intent="warning">Las entradas anuladas no permiten ingreso.</Info>
        </FormDialog>
      )}
    </Stack>
  );
}

type Order = { id: string; code: string; buyer_name: string; buyer_email: string; status: string; subtotal: number; fee: number; total: number; created_at: string; event_id: string; ticket_events: { name: string; matches: { code: string } | null }; tickets: { id: string; code: string; status: string }[] };

function Conciliacion({ t }: { t: Tournament }) {
  const notify = useNotify();
  const { events } = useEvents(t);
  const ids = (events ?? []).map((e) => e.id);
  const { data, reload } = useQuery(async () => ids.length ? sb().from("orders").select("*, ticket_events(name, matches(code)), tickets(id, code, status)").in("event_id", ids).order("created_at", { ascending: false }) : { data: [], error: null }, [ids.join()]);
  const [ev, setEv] = useState("todos");
  const [st, setSt] = useState("todos");
  const [annul, setAnnul] = useState<Order | null>(null);
  const [reason, setReason] = useState("Solicitud del comprador");
  const orders = (data ?? []) as Order[];
  const rows = orders.filter((o) => (ev === "todos" || o.event_id === ev) && (st === "todos" || o.status === st));
  const sumOf = (s: string, k: "subtotal" | "total") => orders.filter((o) => o.status === s).reduce((a, o) => a + Number(o[k]), 0);
  const ticketsOf = (s: string) => orders.filter((o) => o.status === s).reduce((a, o) => a + o.tickets.length, 0);
  const used = orders.flatMap((o) => o.tickets).filter((x) => x.status === "usada").length;
  const valid = orders.filter((o) => ["confirmado", "cortesia"].includes(o.status)).flatMap((o) => o.tickets).filter((x) => x.status !== "anulada").length;

  const exportCsv = () => {
    const csv = ["Pedido,Comprador,Correo,Evento,Entradas,Importe,Pago,Fecha", ...rows.map((o) => [o.code, o.buyer_name, o.buyer_email, o.ticket_events?.matches?.code ?? o.ticket_events?.name, o.tickets.length, o.total, o.status, o.created_at].join(","))].join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })); a.download = "conciliacion.csv"; a.click();
  };

  return (
    <Stack>
      <Grid>
        <Kpi label="Pagos confirmados" value={money(sumOf("confirmado", "total"))} hint={`${ticketsOf("confirmado")} entradas`} />
        <Kpi label="Pendientes" value={money(sumOf("pendiente", "total"))} hint={`${orders.filter((o) => o.status === "pendiente").length} pedidos`} />
        <Kpi label="Reembolsados" value={money(orders.filter((o) => o.status === "reembolsado").reduce((a, o) => a + Number(o.subtotal), 0))} hint={`${ticketsOf("reembolsado")} entradas`} />
        <Kpi label="Ingresos registrados" value={used} hint={`de ${valid} válidas`} />
      </Grid>
      <Section actions={<Button onClick={exportCsv}>Exportar</Button>}>
        <Row>
          <Dropdown value={ev === "todos" ? "Evento: Todos" : (events ?? []).find((e) => e.id === ev)?.name} onOptionSelect={(_, d) => setEv(d.optionValue!)}><Option value="todos">Todos</Option>{(events ?? []).map((e) => <Option key={e.id} value={e.id}>{e.name}</Option>)}</Dropdown>
          <Dropdown value={st === "todos" ? "Estado de pago: Todos" : st} onOptionSelect={(_, d) => setSt(d.optionValue!)}>{["todos", "confirmado", "pendiente", "reembolsado", "cortesia"].map((s) => <Option key={s}>{s}</Option>)}</Dropdown>
        </Row>
        <DataTable<Order> rows={data ? rows : null} empty="Sin pedidos." columns={[
          { key: "code", label: "Pedido" }, { key: "buyer_name", label: "Comprador" },
          { key: "e", label: "Evento", render: (o) => o.ticket_events?.matches?.code ?? o.ticket_events?.name },
          { key: "n", label: "Entradas", render: (o) => o.tickets.length },
          { key: "total", label: "Importe", render: (o) => money(o.total) },
          { key: "s", label: "Pago", render: (o) => <StatusBadge status={o.status} /> },
          { key: "acc", label: "Acceso", render: (o) => o.status === "reembolsado" ? "Anulada" : `${o.tickets.filter((x) => x.status === "usada").length} / ${o.tickets.length}` },
          { key: "a", label: "", render: (o) => ["confirmado", "cortesia"].includes(o.status) && o.tickets.some((x) => x.status === "valida") && <Button size="small" onClick={() => setAnnul(o)}>Anular</Button> },
        ]} />
      </Section>
      {annul && (
        <FormDialog open title="Anular entradas" onOpenChange={(o) => !o && setAnnul(null)} submitLabel="Anular y reembolsar" danger
          onSubmit={async () => {
            const valid = annul.tickets.filter((x) => x.status === "valida");
            must(await sb().from("tickets").update({ status: "anulada" }).in("id", valid.map((x) => x.id)));
            const per = annul.tickets.length ? Number(annul.subtotal) / annul.tickets.length : 0;
            const refund = Math.round(per * valid.length * 100) / 100;
            must(await sb().from("orders").update({ status: annul.status === "cortesia" ? "cortesia" : "reembolsado", refund_amount: refund }).eq("id", annul.id));
            if (refund) await sb().from("finance_movements").insert({ org_id: t.org_id, tournament_id: t.id, concept: `Reembolso ${annul.code} · ${reason}`, type: "egreso", category: "Devoluciones", amount: refund, status: "pendiente" });
            notify("Entradas anuladas"); reload();
          }}>
          <Text weight="semibold">{annul.code} · {annul.buyer_name}</Text>
          {annul.tickets.map((x) => <Text key={x.id} size={200}>{x.code} ({x.status === "usada" ? "con ingreso — no se anula" : "sin ingreso"})</Text>)}
          <Field label="Motivo" required><Dropdown value={reason} onOptionSelect={(_, d) => setReason(d.optionValue!)}>{["Solicitud del comprador", "Fraude", "Error de emisión", "Evento cancelado"].map((r) => <Option key={r}>{r}</Option>)}</Dropdown></Field>
          <Text>Devolución: {money(annul.status === "cortesia" ? 0 : (Number(annul.subtotal) / Math.max(1, annul.tickets.length)) * annul.tickets.filter((x) => x.status === "valida").length)} (sin cargo por servicio)</Text>
          <Info intent="warning">Las entradas anuladas dejan de permitir el ingreso de inmediato. El estado del reembolso quedará registrado.</Info>
        </FormDialog>
      )}
    </Stack>
  );
}

function Accesos({ t }: { t: Tournament }) {
  const { events, avail } = useEvents(t);
  const ids = (events ?? []).map((e) => e.id);
  const { data } = useQuery(async () => ids.length ? sb().from("tickets").select("event_id, sector_id, status, used_gate").in("event_id", ids) : { data: [], error: null }, [ids.join()]);
  const tk = (data ?? []) as { event_id: string; sector_id: string; status: string }[];
  const rows = useMemo(() => avail.map((a) => ({ ...a, id: a.sector_id, ev: (events ?? []).find((e) => e.id === a.event_id)?.name, used: tk.filter((x) => x.sector_id === a.sector_id && x.status === "usada").length, valid: tk.filter((x) => x.sector_id === a.sector_id && x.status !== "anulada").length })), [avail, tk, events]);
  return (
    <Section title="Ingresos por sector" actions={<Link href="/entradas/control"><Button appearance="primary">Abrir control de acceso</Button></Link>}>
      <DataTable rows={rows} empty="Sin eventos." columns={[
        { key: "ev", label: "Evento" }, { key: "name", label: "Sector" }, { key: "gate", label: "Puerta", render: (r) => r.gate ?? "—" },
        { key: "used", label: "Ingresos", render: (r) => `${r.used} / ${r.valid}` },
        { key: "p", label: "%", render: (r) => r.valid ? `${Math.round((r.used / r.valid) * 100)} %` : "—" },
      ]} />
    </Section>
  );
}
