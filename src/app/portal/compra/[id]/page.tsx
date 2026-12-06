"use client";

import { Button, Card, Subtitle1, Text, Title2, tokens } from "@fluentui/react-components";
import Link from "next/link";
import { useParams } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { Grid, Info, Loading, Row, Stack, StatusBadge } from "@/components/ui";
import { fmtDateTime, fmtShort, money } from "@/lib/format";
import { sb, useQuery } from "@/lib/hooks";

type Order = { id: string; code: string; buyer_name: string; buyer_email: string; status: string; subtotal: number; fee: number; total: number; payment_method: string; created_at: string;
  ticket_events: { name: string; matches: { scheduled_at: string; venues: { name: string } | null } | null };
  tickets: { id: string; code: string; qr_token: string; status: string; ticket_sectors: { name: string; gate: string | null } }[] };

export default function Confirmacion() {
  const { id } = useParams<{ id: string }>();
  const { data, error } = useQuery(() => sb().from("orders").select("*, ticket_events(name, matches(scheduled_at, venues(name))), tickets(id, code, qr_token, status, ticket_sectors(name, gate))").eq("id", id).single(), [id]);
  if (error) return <Info intent="error">No encontramos este pedido o no te pertenece. <Link href="/login">Ingresa</Link> con la cuenta con que compraste.</Info>;
  const o = data as Order | null;
  if (!o) return <Loading />;
  return (
    <Stack>
      <Card style={{ padding: 20, background: tokens.colorPaletteGreenBackground1 }}>
        <Title2>¡Compra confirmada!</Title2>
        <Text>Pedido {o.code} · {fmtDateTime(o.created_at)} · {o.payment_method} · Total {money(o.total)}</Text>
        <Text>Presenta el código QR de cada entrada en la puerta indicada. También las encuentras en «Mis entradas».</Text>
      </Card>
      <Subtitle1>{o.ticket_events.name} · {fmtShort(o.ticket_events.matches?.scheduled_at)} · {o.ticket_events.matches?.venues?.name}</Subtitle1>
      <Grid min={230}>
        {o.tickets.map((t) => (
          <Card key={t.id} style={{ padding: 16, alignItems: "center", textAlign: "center", opacity: t.status === "anulada" ? 0.5 : 1 }}>
            <QRCodeSVG value={t.qr_token} size={170} />
            <Text weight="bold" size={400}>{t.code}</Text>
            <Text>{t.ticket_sectors.name}{t.ticket_sectors.gate ? ` · ${t.ticket_sectors.gate}` : ""}</Text>
            <StatusBadge status={t.status} />
          </Card>
        ))}
      </Grid>
      <Row><Button onClick={() => window.print()}>Imprimir entradas</Button><Link href="/portal/mis-entradas"><Button appearance="primary">Ir a mis entradas</Button></Link></Row>
    </Stack>
  );
}
