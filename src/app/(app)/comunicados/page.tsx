"use client";

import { Button, Checkbox, Field, Input, Text, Textarea } from "@fluentui/react-components";
import Link from "next/link";
import { useState } from "react";
import { useApp } from "@/components/AppContext";
import { DataTable, FormDialog, Info, PageHeader, Row, Section, StatusBadge, useNotify } from "@/components/ui";
import { fmtDateTime, fromLocalInput } from "@/lib/format";
import { must, sb, useQuery } from "@/lib/hooks";

type Ann = { id: string; title: string; body: string; audience: string[]; channels: string[]; status: string; published_at: string | null; tournament_id: string | null };
const AUD = ["Público", "Delegados", "Árbitros", "Compradores de entradas"];
const CH = ["Portal", "Correo", "Push"];

export default function Comunicados() {
  const app = useApp();
  const notify = useNotify();
  const t = app.tournament;
  const { data, reload } = useQuery(async () => app.org ? sb().from("announcements").select("*").eq("org_id", app.org.id).order("created_at", { ascending: false }) : null, [app.org?.id]);
  const [edit, setEdit] = useState<Partial<Ann> & { schedule?: string } | null>(null);
  if (!app.org) return <><PageHeader title="Comunicados" /><Info>Selecciona una organización.</Info></>;
  const save = async (publish: boolean) => {
    if (!edit?.title || !edit.body) return "Título y mensaje son obligatorios";
    const scheduled = edit.schedule ? fromLocalInput(edit.schedule) : null;
    const row = { org_id: app.org!.id, tournament_id: edit.tournament_id ?? t?.id ?? null, title: edit.title, body: edit.body, audience: edit.audience ?? ["Público"], channels: edit.channels ?? ["Portal"],
      status: publish ? "publicado" : "borrador", published_at: publish ? scheduled ?? new Date().toISOString() : null };
    const saved = must(edit.id ? await sb().from("announcements").update(row).eq("id", edit.id).select().single() : await sb().from("announcements").insert(row).select().single()) as Ann;
    if (publish && (row.channels.includes("Push") || row.channels.includes("Correo"))) await sb().rpc("notify_announcement", { p_announcement: saved.id });
    notify(publish ? "Comunicado publicado" : "Borrador guardado"); reload();
  };
  const toggle = (k: "audience" | "channels", v: string, on: boolean) => setEdit({ ...edit, [k]: on ? [...(edit?.[k] ?? []), v] : (edit?.[k] ?? []).filter((x) => x !== v) });
  return (
    <>
      <PageHeader crumbs={`${t?.name ?? app.org.name} / Comunicados`} title="Comunicados" actions={<>
        {t && <Link href={`/portal/t/${t.id}?tab=avisos`} target="_blank"><Button>Ver portal público</Button></Link>}
        <Button appearance="primary" onClick={() => setEdit({ audience: ["Público"], channels: ["Portal"] })}>Nuevo comunicado</Button></>} />
      <Section>
        <DataTable<Ann> rows={data as Ann[] | null} empty="Sin comunicados." columns={[
          { key: "title", label: "Título", render: (a) => <strong>{a.title}</strong> }, { key: "a", label: "Audiencia", render: (a) => a.audience.join(" + ") },
          { key: "c", label: "Canal", render: (a) => a.channels.join(", ") }, { key: "p", label: "Publicado", render: (a) => fmtDateTime(a.published_at) },
          { key: "s", label: "Estado", render: (a) => <StatusBadge status={a.status} /> },
          { key: "x", label: "", render: (a) => <Button size="small" onClick={() => setEdit(a)}>Editar</Button> },
        ]} />
      </Section>
      {edit && (
        <FormDialog open title={edit.id ? "Editar comunicado" : "Nuevo comunicado"} onOpenChange={(o) => !o && setEdit(null)} submitLabel="Publicar" onSubmit={() => save(true)} width={620}
          secondary={<Button onClick={async () => { const r = await save(false); if (!r) setEdit(null); }}>Guardar borrador</Button>}>
          <Field label="Título" required><Input value={edit.title ?? ""} onChange={(_, d) => setEdit({ ...edit, title: d.value })} placeholder="Cambio de horario de la jornada de vuelta" /></Field>
          <Field label="Mensaje" required><Textarea rows={6} value={edit.body ?? ""} onChange={(_, d) => setEdit({ ...edit, body: d.value })} placeholder="Escribe el comunicado…" /></Field>
          <Field label="Audiencia" required><Row>{AUD.map((a) => <Checkbox key={a} label={a} checked={(edit.audience ?? []).includes(a)} onChange={(_, d) => toggle("audience", a, !!d.checked)} />)}</Row></Field>
          <Field label="Canales"><Row>{CH.map((c) => <Checkbox key={c} label={c} checked={(edit.channels ?? []).includes(c)} onChange={(_, d) => toggle("channels", c, !!d.checked)} />)}</Row></Field>
          <Field label="Programar publicación" hint="Vacío = ahora"><Input type="datetime-local" value={edit.schedule ?? ""} onChange={(_, d) => setEdit({ ...edit, schedule: d.value })} /></Field>
          <Text size={200}>Correo y push llegan como notificación dentro de la app a los usuarios de la audiencia (el envío de correos requiere configurar SMTP).</Text>
        </FormDialog>
      )}
    </>
  );
}
