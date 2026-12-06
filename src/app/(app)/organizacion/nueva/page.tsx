"use client";

import { Button, Field, Input } from "@fluentui/react-components";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/AppContext";
import { Info, PageHeader, Section } from "@/components/ui";
import { slugify } from "@/lib/format";
import { sb } from "@/lib/hooks";

export default function NuevaOrg() {
  const app = useApp();
  const router = useRouter();
  const [name, setName] = useState("");
  const [ruc, setRuc] = useState("");
  const [slug, setSlug] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!name.trim()) return setErr("Ingresa el nombre de la organización.");
    setBusy(true); setErr(null);
    const finalSlug = slug || slugify(name);
    const { data, error } = await sb().from("organizations").insert({ name: name.trim(), ruc: ruc || null, slug: finalSlug, created_by: app.userId }).select().single();
    if (error) { setBusy(false); return setErr(error.message.includes("duplicate") ? "Esa dirección del portal ya está en uso." : error.message); }
    await app.reload();
    const { data: m } = await sb().from("memberships").select("id").eq("org_id", data.id).eq("user_id", app.userId).single();
    if (m) app.setCtxKey(m.id);
    router.push("/torneos/nuevo");
  };

  return (
    <>
      <PageHeader crumbs="Organización / Nueva" title="Crear organización" subtitle="Liga, academia o club que organiza torneos. Quedarás como Organizador." />
      <Section style={{ maxWidth: 560 }}>
        <Field label="Nombre público" required><Input value={name} onChange={(_, d) => { setName(d.value); setSlug(slugify(d.value)); }} placeholder="Liga Distrital de Lurín" /></Field>
        <Field label="RUC"><Input value={ruc} onChange={(_, d) => setRuc(d.value)} placeholder="20601234567" /></Field>
        <Field label="Dirección del portal" hint={`torneopro.pe/${slug || "mi-liga"}`}><Input value={slug} onChange={(_, d) => setSlug(slugify(d.value))} /></Field>
        <Info>Empiezas en el plan Gratuito (1 torneo activo, 16 equipos). Puedes cambiar de plan en Organización → Suscripción.</Info>
        {err && <Info intent="error">{err}</Info>}
        <div><Button appearance="primary" onClick={create} disabled={busy}>Crear organización</Button></div>
      </Section>
    </>
  );
}
