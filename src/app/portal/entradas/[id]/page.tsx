"use client";

import { Button, Card, Checkbox, Dropdown, Field, Input, Option, Radio, RadioGroup, SpinButton, Subtitle1, Text, tokens } from "@fluentui/react-components";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DataTable, Info, Loading, Row, Section, Stack } from "@/components/ui";
import { fmtShort, money } from "@/lib/format";
import { sb, useQuery } from "@/lib/hooks";
import { EVENT_SEL, type Avail, type TEvent } from "@/lib/tickets";

export default function Comprar() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data } = useQuery(() => sb().from("ticket_events").select(EVENT_SEL).eq("id", id).single(), [id]);
  const { data: av, reload } = useQuery(() => sb().from("sector_availability").select("*").eq("event_id", id).order("price", { ascending: false }), [id]);
  const { data: me } = useQuery(async () => {
    const { data: u } = await sb().auth.getUser();
    if (!u.user) return { data: null, error: null };
    const { data: p } = await sb().from("profiles").select("full_name, email").eq("id", u.user.id).single();
    return { data: { id: u.user.id, name: p?.full_name ?? "", email: p?.email ?? u.user.email ?? "" }, error: null };
  }, []);
  const ev = data as TEvent | null;
  const [qty, setQty] = useState<Record<string, number>>({});
  const [step, setStep] = useState(1);
  const [buyer, setBuyer] = useState({ name: "", email: "", receipt: "Boleta", method: "Tarjeta", terms: false });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [, tick] = useState(0);
  useEffect(() => { if (me) setBuyer((b) => ({ ...b, name: b.name || me.name, email: b.email || me.email })); }, [me]);
  useEffect(() => { if (!deadline) return; const iv = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(iv); }, [deadline]);
  if (!ev || !av) return <Loading />;
  const sectors = av as Avail[];
  const total = sectors.reduce((a, s) => a + (qty[s.sector_id] ?? 0), 0);
  const subtotal = sectors.reduce((a, s) => a + (qty[s.sector_id] ?? 0) * Number(s.price), 0);
  const fee = total * Number(ev.service_fee);
  const left = deadline ? Math.max(0, deadline - Date.now()) : 0;
  const closed = ev.status !== "en_venta" || (ev.sale_end && new Date(ev.sale_end) < new Date());

  const toPay = () => {
    if (!me) return router.push(`/login?next=/portal/entradas/${id}`);
    if (!total) return setErr("Selecciona al menos una entrada");
    if (total > ev.max_per_order) return setErr(`Máximo ${ev.max_per_order} entradas por compra`);
    setErr(""); setStep(2); setDeadline(Date.now() + ev.hold_minutes * 60000);
  };
  const pay = async () => {
    if (!buyer.name || !buyer.email.includes("@")) return setErr("Completa nombre y correo");
    if (!buyer.terms) return setErr("Debes aceptar los términos de compra");
    if (deadline && Date.now() > deadline) { setStep(1); setDeadline(null); reload(); return setErr("Se venció el tiempo de reserva. Vuelve a seleccionar."); }
    setBusy(true);
    const { data: order, error } = await sb().rpc("buy_tickets", { p_event: ev.id, p_items: sectors.filter((s) => qty[s.sector_id]).map((s) => ({ sector_id: s.sector_id, qty: qty[s.sector_id] })), p_buyer_name: buyer.name, p_buyer_email: buyer.email, p_payment_method: buyer.method, p_receipt: buyer.receipt });
    setBusy(false);
    if (error) { setErr(error.message); reload(); return; }
    router.push(`/portal/compra/${order}`);
  };

  return (
    <Stack>
      <Card style={{ padding: 20 }}>
        <Subtitle1>{ev.name}</Subtitle1>
        <Text>{fmtShort(ev.matches?.scheduled_at)} · {ev.matches?.venues?.name}</Text>
      </Card>
      {closed && <Info intent="warning">La venta para este partido no está disponible.</Info>}
      {err && <Info intent="error">{err}</Info>}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(280px,1fr)", gap: 16 }}>
        {step === 1 ? (
          <Section title="1. Elige tus entradas" subtitle={`Máximo ${ev.max_per_order} por compra`}>
            <DataTable rows={sectors.map((s) => ({ ...s, id: s.sector_id }))} columns={[
              { key: "name", label: "Sector", render: (s) => <><strong>{s.name}</strong>{s.gate && <Text block size={200}>{s.gate}</Text>}</> },
              { key: "p", label: "Precio", render: (s) => money(s.price) },
              { key: "a", label: "Disponibles", render: (s) => s.available > 0 ? s.available : <Text style={{ color: tokens.colorPaletteRedForeground1 }}>Agotado</Text> },
              { key: "q", label: "Cantidad", render: (s) => <SpinButton min={0} max={Math.min(s.available, ev.max_per_order)} value={qty[s.sector_id] ?? 0} disabled={!!closed || s.available <= 0} onChange={(_, d) => setQty({ ...qty, [s.sector_id]: Math.max(0, Number(d.value ?? d.displayValue ?? 0) || 0) })} style={{ width: 90 }} /> },
            ]} />
          </Section>
        ) : (
          <Section title="2. Datos y pago" subtitle={`Reserva: ${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, "0")} min`}>
            <Field label="Nombre completo" required><Input value={buyer.name} onChange={(_, d) => setBuyer({ ...buyer, name: d.value })} /></Field>
            <Field label="Correo (enviaremos tus entradas)" required><Input type="email" value={buyer.email} onChange={(_, d) => setBuyer({ ...buyer, email: d.value })} /></Field>
            <Field label="Comprobante"><Dropdown value={buyer.receipt} onOptionSelect={(_, d) => setBuyer({ ...buyer, receipt: d.optionValue! })}><Option>Boleta</Option><Option>Factura</Option></Dropdown></Field>
            <Field label="Medio de pago">
              <RadioGroup value={buyer.method} onChange={(_, d) => setBuyer({ ...buyer, method: d.value })}>
                <Radio value="Tarjeta" label="Tarjeta de crédito o débito" /><Radio value="Yape / Plin" label="Yape / Plin" /><Radio value="PagoEfectivo" label="PagoEfectivo" />
              </RadioGroup>
            </Field>
            <Info>Modo demostración: la pasarela de pagos aún no está integrada, por lo que el pago se simula y no se solicita ningún dato de tarjeta.</Info>
            <Checkbox checked={buyer.terms} onChange={(_, d) => setBuyer({ ...buyer, terms: !!d.checked })} label="Acepto los términos de compra y la política de devoluciones" />
          </Section>
        )}
        <Section title="Resumen">
          {sectors.filter((s) => qty[s.sector_id]).map((s) => <Row key={s.sector_id} justify="space-between"><Text>{qty[s.sector_id]} × {s.name}</Text><Text>{money(qty[s.sector_id] * Number(s.price))}</Text></Row>)}
          <Row justify="space-between"><Text>Subtotal</Text><Text>{money(subtotal)}</Text></Row>
          <Row justify="space-between"><Text>Cargo por servicio</Text><Text>{money(fee)}</Text></Row>
          <Row justify="space-between"><Text weight="bold">Total</Text><Text weight="bold">{money(subtotal + fee)}</Text></Row>
          {step === 1 ? <Button appearance="primary" disabled={!!closed} onClick={toPay}>{me ? "Continuar" : "Ingresa para comprar"}</Button>
            : <><Button appearance="primary" disabled={busy} onClick={pay}>{busy ? "Procesando…" : `Pagar ${money(subtotal + fee)}`}</Button><Button onClick={() => { setStep(1); setDeadline(null); }}>Volver</Button></>}
          {!me && <Text size={200}>¿No tienes cuenta? <Link href="/registro">Crea una gratis</Link>.</Text>}
        </Section>
      </div>
    </Stack>
  );
}
