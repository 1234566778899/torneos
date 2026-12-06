"use client";

import { Button, Card, Checkbox, Text, tokens } from "@fluentui/react-components";
import Link from "next/link";
import { useEffect } from "react";
import { useApp } from "@/components/AppContext";
import { DataTable, Empty, PageHeader, Row, Section, Stack, useNotify } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";
import { sb, useQuery } from "@/lib/hooks";

type N = { id: string; title: string; body: string | null; link: string | null; read: boolean; created_at: string };
const PREFS: [string, string][] = [["partidos", "Cambios de partidos"], ["inscripciones", "Inscripciones"], ["compras", "Compras y entradas"], ["seguidos", "Equipos y torneos seguidos"], ["avisos", "Avisos del organizador"]];

export default function Notificaciones() {
  const app = useApp();
  const notify = useNotify();
  const { data, reload } = useQuery(() => sb().from("notifications").select("*").eq("user_id", app.userId).order("created_at", { ascending: false }).limit(50), [app.userId]);
  const { data: follows, reload: reloadF } = useQuery(() => sb().from("follows").select("*, tournaments(name), teams(name)").eq("user_id", app.userId), [app.userId]);
  useEffect(() => {
    const ch = sb().channel("notif").on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${app.userId}` }, () => reload()).subscribe();
    return () => { sb().removeChannel(ch); };
  }, [app.userId]); // eslint-disable-line
  const prefs = (app.profile?.notify_prefs ?? {}) as Record<string, boolean>;
  const setPref = async (k: string, v: boolean) => { await sb().from("profiles").update({ notify_prefs: { ...prefs, [k]: v } }).eq("id", app.userId); app.reload(); };
  const readAll = async () => { await sb().from("notifications").update({ read: true }).eq("user_id", app.userId).eq("read", false); reload(); notify("Todo marcado como leído"); };
  const list = (data ?? []) as N[];
  return (
    <>
      <PageHeader crumbs="Inicio / Notificaciones" title="Notificaciones" actions={<Button onClick={readAll}>Marcar todo como leído</Button>} />
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(280px,1fr)", gap: 16 }}>
        <Section title="Recientes">
          {!list.length && <Empty>No tienes notificaciones.</Empty>}
          {list.map((n) => (
            <Card key={n.id} appearance={n.read ? "subtle" : "filled-alternative"} style={{ padding: "10px 12px" }} onClick={async () => { if (!n.read) { await sb().from("notifications").update({ read: true }).eq("id", n.id); reload(); } }}>
              <Row justify="space-between"><Text weight={n.read ? "regular" : "semibold"}>{n.title}</Text><Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>{fmtDateTime(n.created_at)}</Text></Row>
              {n.body && <Text size={200}>{n.body}</Text>}
              {n.link && <Link href={n.link}><Text size={200} style={{ color: tokens.colorBrandForeground1 }}>Ver →</Text></Link>}
            </Card>
          ))}
        </Section>
        <Stack>
          <Section title="Preferencias de notificación">
            <DataTable rows={PREFS.map(([k, l]) => ({ id: k, k, l }))} columns={[
              { key: "l", label: "Evento" },
              { key: "c", label: "Correo", render: (r) => <Checkbox checked={prefs[r.k] !== false} onChange={(_, d) => setPref(r.k, !!d.checked)} /> },
              { key: "p", label: "Push", render: (r) => <Checkbox checked={!!prefs[`push_${r.k}`]} onChange={(_, d) => setPref(`push_${r.k}`, !!d.checked)} /> },
            ]} />
            <Text size={200}>Las comunicaciones operativas necesarias (seguridad, compras, cancelaciones) se envían siempre.</Text>
          </Section>
          <Section title="Siguiendo">
            {((follows ?? []) as { tournament_id: string | null; team_id: string | null; tournaments: { name: string } | null; teams: { name: string } | null }[]).map((f, i) => (
              <Row key={i} justify="space-between"><Text>{f.tournaments?.name ?? f.teams?.name}</Text>
                <Button size="small" appearance="subtle" onClick={async () => { let q = sb().from("follows").delete().eq("user_id", app.userId); q = f.tournament_id ? q.eq("tournament_id", f.tournament_id) : q.eq("team_id", f.team_id!); await q; reloadF(); }}>Dejar de seguir</Button></Row>
            ))}
            {!((follows ?? []) as unknown[]).length && <Text size={200}>Sigue torneos desde el portal público.</Text>}
          </Section>
        </Stack>
      </div>
    </>
  );
}
