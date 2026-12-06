"use client";

import { Button, Field, Input, Text } from "@fluentui/react-components";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { DataTable, FormDialog, Info, Loading, PageHeader, Row, Section, Stack, StatusBadge, useNotify } from "@/components/ui";
import { fromLocalInput, money, toLocalInput } from "@/lib/format";
import { must, sb, useQuery } from "@/lib/hooks";
import { EVENT_SEL, type Avail, type TEvent } from "@/lib/tickets";

export default function ConfigurarVenta() {
  const { id } = useParams<{ id: string }>();
  const notify = useNotify();
  const { data, reload } = useQuery(() => sb().from("ticket_events").select(EVENT_SEL).eq("id", id).single(), [id]);
  const { data: av, reload: reloadAv } = useQuery(() => sb().from("sector_availability").select("*").eq("event_id", id).order("price", { ascending: false }), [id]);
  const ev = data as TEvent | null;
  const [f, setF] = useState<Partial<TEvent>>({});
  const [edit, setEdit] = useState<Partial<Avail> | null>(null);
  useEffect(() => { if (ev) setF(ev); }, [ev]);
  if (!ev) return <Loading />;
  const sectors = (av ?? []) as Avail[];
  const quota = sectors.reduce((a, s) => a + s.quota, 0);

  const save = async (status?: string) => {
    if (quota > Number(f.capacity)) return notify("La suma de cupos supera el aforo autorizado", "error");
    if (status === "en_venta" && !sectors.length) return notify("Agrega al menos un sector", "error");
    const { error } = await sb().from("ticket_events").update({ name: f.name, sale_start: f.sale_start, sale_end: f.sale_end, capacity: f.capacity, hold_minutes: f.hold_minutes, max_per_order: f.max_per_order, service_fee: f.service_fee, ...(status ? { status } : {}) }).eq("id", ev.id);
    if (error) return notify(error.message, "error");
    notify("Guardado"); reload();
  };

  return (
    <>
      <PageHeader crumbs={`Entradas / Eventos / ${ev.matches?.code ?? ""}`} title={`Venta · ${ev.name}`} badge={ev.status}
        actions={<>
          {ev.status === "en_venta" && <Button onClick={() => save("pausado")}>Pausar venta</Button>}
          {["borrador", "pausado"].includes(ev.status) && <Button onClick={() => save("en_venta")}>Habilitar venta</Button>}
          <Button appearance="primary" onClick={() => save()}>Guardar</Button>
        </>} />
      <Stack>
        <Section title="Evento">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
            <Field label="Nombre" required><Input value={f.name ?? ""} onChange={(_, d) => setF({ ...f, name: d.value })} /></Field>
            <Field label="Inicio de venta" required><Input type="datetime-local" value={toLocalInput(f.sale_start)} onChange={(_, d) => setF({ ...f, sale_start: fromLocalInput(d.value) })} /></Field>
            <Field label="Fin de venta" required><Input type="datetime-local" value={toLocalInput(f.sale_end)} onChange={(_, d) => setF({ ...f, sale_end: fromLocalInput(d.value) })} /></Field>
            <Field label="Aforo autorizado" required><Input type="number" value={String(f.capacity ?? 0)} onChange={(_, d) => setF({ ...f, capacity: Number(d.value) })} /></Field>
            <Field label="Tiempo de reserva (min)"><Input type="number" value={String(f.hold_minutes ?? 10)} onChange={(_, d) => setF({ ...f, hold_minutes: Number(d.value) })} /></Field>
            <Field label="Máx. entradas por compra"><Input type="number" value={String(f.max_per_order ?? 6)} onChange={(_, d) => setF({ ...f, max_per_order: Number(d.value) })} /></Field>
            <Field label="Cargo por servicio por entrada (PEN)"><Input type="number" value={String(f.service_fee ?? 0)} onChange={(_, d) => setF({ ...f, service_fee: Number(d.value) })} /></Field>
          </div>
        </Section>
        <Section title="Sectores" actions={<Button appearance="primary" onClick={() => setEdit({ name: "", price: 10, quota: 100, prefix: "GEN", gate: "" })}>Agregar sector</Button>}>
          <DataTable rows={sectors.map((s) => ({ ...s, id: s.sector_id }))} empty="Sin sectores" columns={[
            { key: "name", label: "Sector", render: (s) => <strong>{s.name}</strong> }, { key: "p", label: "Precio", render: (s) => money(s.price) },
            { key: "quota", label: "Cupo" }, { key: "sold", label: "Vendidas" }, { key: "reserved", label: "Reservadas" }, { key: "courtesy", label: "Cortesías" },
            { key: "available", label: "Disponibles" }, { key: "gate", label: "Puerta", render: (s) => s.gate ?? "—" },
            { key: "a", label: "", render: (s) => <Button size="small" onClick={() => setEdit(s)}>Editar</Button> },
          ]} />
          <Row><Text>Suma de cupos: {quota.toLocaleString("es-PE")} / {Number(f.capacity ?? 0).toLocaleString("es-PE")} aforo</Text><StatusBadge status={quota <= Number(f.capacity) ? "activa" : "vencido"} text={quota <= Number(f.capacity) ? "Dentro del aforo" : "Excede el aforo"} /></Row>
          <Info>Si reduces un cupo por debajo de lo vendido, las compras existentes no se anulan automáticamente (RN-09).</Info>
        </Section>
      </Stack>
      {edit && (
        <FormDialog open title={edit.sector_id ? `Editar sector ${edit.name}` : "Nuevo sector"} onOpenChange={(o) => !o && setEdit(null)} submitLabel="Guardar"
          onSubmit={async () => {
            if (!edit.name) return "Nombre obligatorio";
            const row = { event_id: ev.id, name: edit.name, price: edit.price, quota: edit.quota, prefix: (edit.prefix || edit.name.slice(0, 3)).toUpperCase(), gate: edit.gate || null };
            must(edit.sector_id ? await sb().from("ticket_sectors").update(row).eq("id", edit.sector_id) : await sb().from("ticket_sectors").insert(row));
            reloadAv();
          }}>
          <Field label="Nombre" required><Input value={edit.name ?? ""} onChange={(_, d) => setEdit({ ...edit, name: d.value })} /></Field>
          <Row>
            <Field label="Precio (PEN)"><Input type="number" value={String(edit.price ?? 0)} onChange={(_, d) => setEdit({ ...edit, price: Number(d.value) })} /></Field>
            <Field label="Cupo"><Input type="number" value={String(edit.quota ?? 0)} onChange={(_, d) => setEdit({ ...edit, quota: Number(d.value) })} /></Field>
          </Row>
          <Row>
            <Field label="Prefijo de código"><Input value={edit.prefix ?? ""} onChange={(_, d) => setEdit({ ...edit, prefix: d.value })} placeholder="OCC" /></Field>
            <Field label="Puerta"><Input value={edit.gate ?? ""} onChange={(_, d) => setEdit({ ...edit, gate: d.value })} placeholder="Puerta 2" /></Field>
          </Row>
        </FormDialog>
      )}
    </>
  );
}
