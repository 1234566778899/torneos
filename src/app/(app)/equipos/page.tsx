"use client";

import { Button, Card, Field, Input, Subtitle2, Text, tokens } from "@fluentui/react-components";
import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/components/AppContext";
import { Empty, FormDialog, Grid, PageHeader, Row, StatusBadge } from "@/components/ui";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Team } from "@/lib/types";

type T = Team & { players: { count: number }[]; registrations: { status: string; code: string; tournaments: { name: string } }[] };

export default function EquiposPage() {
  const app = useApp();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: "", contact_name: app.profile?.full_name ?? "", phone: "", email: app.profile?.email ?? "", uniform: "", district: "", club: "" });
  const { data, reload } = useQuery(() => sb().from("teams").select("*, players(count), registrations(status, code, tournaments(name))").eq("delegate_id", app.userId).order("created_at"), [app.userId]);
  const teams = (data ?? []) as T[];
  return (
    <>
      <PageHeader crumbs="Mis equipos" title="Mis equipos" subtitle="Equipos que diriges como delegado" actions={<Button appearance="primary" onClick={() => setOpen(true)}>Crear equipo</Button>} />
      {data && teams.length === 0 && <Empty>Aún no tienes equipos. Crea uno para inscribirlo en un torneo.</Empty>}
      <Grid min={280}>
        {teams.map((t) => (
          <Link key={t.id} href={`/equipos/${t.id}`}>
            <Card style={{ padding: 16, gap: 6 }}>
              <Subtitle2>{t.name}</Subtitle2>
              <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>{t.players?.[0]?.count ?? 0} jugadores · {t.uniform || "Uniforme sin definir"}</Text>
              <Row>{t.registrations.map((r) => <span key={r.code}><Text size={200}>{r.tournaments?.name} </Text><StatusBadge status={r.status} /></span>)}</Row>
            </Card>
          </Link>
        ))}
      </Grid>
      <FormDialog open={open} onOpenChange={setOpen} title="Crear equipo" submitLabel="Crear"
        onSubmit={async () => {
          if (!f.name.trim()) return "El nombre es obligatorio";
          must(await sb().from("teams").insert({ ...f, delegate_id: app.userId }));
          await app.reload(); reload();
        }}>
        <Field label="Nombre del equipo" required><Input value={f.name} onChange={(_, d) => setF({ ...f, name: d.value })} placeholder="Defensor Lurín" /></Field>
        <Row><Field label="Contacto" style={{ flex: 1 }}><Input value={f.contact_name} onChange={(_, d) => setF({ ...f, contact_name: d.value })} /></Field>
          <Field label="Teléfono" style={{ flex: 1 }}><Input value={f.phone} onChange={(_, d) => setF({ ...f, phone: d.value })} /></Field></Row>
        <Field label="Correo"><Input value={f.email} onChange={(_, d) => setF({ ...f, email: d.value })} /></Field>
        <Row><Field label="Uniforme" style={{ flex: 1 }}><Input value={f.uniform} onChange={(_, d) => setF({ ...f, uniform: d.value })} placeholder="Azul / blanco" /></Field>
          <Field label="Distrito" style={{ flex: 1 }}><Input value={f.district} onChange={(_, d) => setF({ ...f, district: d.value })} /></Field>
          <Field label="Club" style={{ flex: 1 }}><Input value={f.club} onChange={(_, d) => setF({ ...f, club: d.value })} /></Field></Row>
      </FormDialog>
    </>
  );
}
