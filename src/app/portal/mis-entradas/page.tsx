"use client";

import { Button, Card, Subtitle2, Text, Title2 } from "@fluentui/react-components";
import Link from "next/link";
import { Empty, Info, Loading, Row, Stack, StatusBadge } from "@/components/ui";
import { fmtShort, money } from "@/lib/format";
import { sb, useQuery } from "@/lib/hooks";

type O = { id: string; code: string; status: string; total: number; created_at: string; ticket_events: { name: string; status: string; cancel_message: string | null; matches: { scheduled_at: string } | null }; tickets: { id: string; status: string }[] };

export default function MisEntradas() {
  const { data, error } = useQuery(async () => {
    const { data: u } = await sb().auth.getUser();
    if (!u.user) return { data: null, error: { message: "login" } };
    return sb().from("orders").select("id, code, status, total, created_at, ticket_events(name, status, cancel_message, matches(scheduled_at)), tickets(id, status)").eq("buyer_id", u.user.id).order("created_at", { ascending: false });
  }, []);
  if (error) return <Info>Para ver tus entradas, <Link href="/login?next=/portal/mis-entradas">ingresa a tu cuenta</Link>.</Info>;
  if (!data) return <Loading />;
  const orders = data as O[];
  return (
    <Stack>
      <Title2>Mis entradas</Title2>
      {!orders.length && <Empty>Aún no compraste entradas. <Link href="/portal">Explora torneos</Link>.</Empty>}
      {orders.map((o) => (
        <Card key={o.id} style={{ padding: 16 }}>
          <Row justify="space-between">
            <div>
              <Subtitle2 block>{o.ticket_events.name}</Subtitle2>
              <Text size={200}>{fmtShort(o.ticket_events.matches?.scheduled_at)} · {o.code} · {o.tickets.filter((t) => t.status !== "anulada").length} entradas · {money(o.total)}</Text>
              {o.ticket_events.status === "cancelado" && <Text block size={200}>Evento cancelado: {o.ticket_events.cancel_message}</Text>}
            </div>
            <Row><StatusBadge status={o.status} /><Link href={`/portal/compra/${o.id}`}><Button>Ver QR</Button></Link></Row>
          </Row>
        </Card>
      ))}
    </Stack>
  );
}
