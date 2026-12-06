"use client";

import { Button, Dropdown, Field, Input, Option, Text, Textarea } from "@fluentui/react-components";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { MATCH_SEL } from "../../../fixture/Calendario";
import { useApp } from "@/components/AppContext";
import { Info, PageHeader, Section, useNotify } from "@/components/ui";
import { sb, useQuery } from "@/lib/hooks";
import type { Match } from "@/lib/types";

export default function Page() { return <Suspense><Nueva /></Suspense>; }

function Nueva() {
  const app = useApp();
  const router = useRouter();
  const params = useSearchParams();
  const notify = useNotify();
  const fileRef = useRef<HTMLInputElement>(null);
  const isOrg = app.isOrgAdmin && !!app.tournament;
  const { data } = useQuery(() => {
    let q = sb().from("matches").select(MATCH_SEL).in("status", ["finalizado", "validado", "walkover", "suspendido"]).order("scheduled_at", { ascending: false });
    if (isOrg) q = q.eq("tournament_id", app.tournament!.id);
    else if (app.myTeamIds.length) q = q.or(app.myTeamIds.map((id) => `home_team_id.eq.${id},away_team_id.eq.${id}`).join(","));
    else return null;
    return q;
  }, [isOrg, app.myTeamIds.join()]);
  const matches = (data ?? []) as Match[];
  const { data: claims } = useQuery(() => sb().from("claims").select("id, code, subject").in("status", ["resuelta", "rechazada"]), []);
  const [f, setF] = useState({ type: "reclamacion", match: params.get("match") ?? "", filer: params.get("team") ?? "", against: "", subject: "", description: "", parent: "" });
  const [files, setFiles] = useState<File[]>([]);
  const m = matches.find((x) => x.id === f.match);
  useEffect(() => {
    if (!m) return;
    const mine = f.filer || app.myTeamIds.find((id) => id === m.home_team_id || id === m.away_team_id) || m.home_team_id || "";
    setF((x) => ({ ...x, filer: mine, against: mine === m.home_team_id ? m.away_team_id ?? "" : m.home_team_id ?? "" }));
  }, [m?.id]); // eslint-disable-line
  const end = m?.scheduled_at ? new Date(new Date(m.scheduled_at).getTime() + 2 * 3600e3) : null;
  const left = end ? end.getTime() + 48 * 3600e3 - Date.now() : null;
  const teamName = (id: string) => (id === m?.home_team_id ? m?.home?.name : m?.away?.name) ?? "";

  const submit = async () => {
    if (!m || !f.subject || !f.description || !f.filer) return notify("Completa partido, asunto y descripción", "warning");
    if (left !== null && left < 0 && f.type === "reclamacion") return notify("El plazo de 48 h para reclamar venció", "error");
    const evidence = [];
    for (const file of files) {
      const path = `${f.filer}/reclamos/${Date.now()}-${file.name.replace(/[^\w.-]/g, "_")}`;
      const up = await sb().storage.from("documentos").upload(path, file);
      if (up.error) return notify(up.error.message, "error");
      evidence.push({ path, name: file.name, by: teamName(f.filer), at: new Date().toISOString() });
    }
    const { data: c, error } = await sb().from("claims").insert({
      tournament_id: m.tournament_id, match_id: m.id, type: f.type, parent_id: f.parent || null, subject: f.subject, description: f.description,
      filed_by: app.userId, filed_by_team_id: f.filer, against_team_id: f.against || null, evidence,
      deadline: new Date(Date.now() + (f.type === "apelacion" ? 72 : 48) * 3600e3).toISOString(),
      history: [{ at: new Date().toISOString(), text: `Presentada por ${app.profile?.full_name}` }],
    }).select().single();
    if (error) return notify(error.message, "error");
    notify(`Reclamación ${c.code} presentada`);
    router.push(isOrg ? `/disciplina/reclamaciones/${c.id}` : "/panel");
  };

  return (
    <>
      <PageHeader crumbs="Mis partidos / Reclamación" title="Nueva reclamación" actions={<><Button onClick={() => router.back()}>Cancelar</Button><Button appearance="primary" onClick={submit}>Presentar</Button></>} />
      {left !== null && <Info intent={left > 0 ? "info" : "error"}>Plazo para reclamar: 48 h desde el fin del partido. {left > 0 ? `Quedan ${Math.floor(left / 3600e3)} h ${Math.floor((left % 3600e3) / 60000)} min.` : "El plazo venció."}</Info>}
      <Section title="Datos de la reclamación" style={{ maxWidth: 760, marginTop: 16 }}>
        <Field label="Tipo" required><Dropdown value={f.type === "apelacion" ? "Apelación" : "Reclamación"} onOptionSelect={(_, d) => setF({ ...f, type: d.optionValue! })}><Option value="reclamacion">Reclamación</Option><Option value="apelacion">Apelación</Option></Dropdown></Field>
        {f.type === "apelacion" && <Field label="Expediente original" required><Dropdown placeholder="Selecciona" onOptionSelect={(_, d) => setF({ ...f, parent: d.optionValue! })}>{((claims ?? []) as { id: string; code: string; subject: string }[]).map((c) => <Option key={c.id} value={c.id}>{`${c.code} · ${c.subject}`}</Option>)}</Dropdown></Field>}
        <Field label="Partido" required>
          <Dropdown placeholder="Selecciona el partido" value={m ? `${m.code} · ${m.home?.name} vs ${m.away?.name}` : ""} onOptionSelect={(_, d) => setF({ ...f, match: d.optionValue! })}>
            {matches.map((x) => <Option key={x.id} value={x.id}>{`${x.code} · ${x.home?.name} vs ${x.away?.name}`}</Option>)}
          </Dropdown>
        </Field>
        {m && isOrg && <Field label="Presenta"><Dropdown value={teamName(f.filer)} onOptionSelect={(_, d) => setF({ ...f, filer: d.optionValue!, against: d.optionValue === m.home_team_id ? m.away_team_id! : m.home_team_id! })}><Option value={m.home_team_id!}>{m.home?.name ?? ""}</Option><Option value={m.away_team_id!}>{m.away?.name ?? ""}</Option></Dropdown></Field>}
        {m && <Field label="Contra" required><Input value={teamName(f.against)} disabled /></Field>}
        <Field label="Asunto" required><Input value={f.subject} onChange={(_, d) => setF({ ...f, subject: d.value })} placeholder="Alineación indebida de jugador sancionado" /></Field>
        <Field label="Descripción de los hechos" required><Textarea rows={5} value={f.description} onChange={(_, d) => setF({ ...f, description: d.value })} placeholder="Describe lo ocurrido…" /></Field>
        <input ref={fileRef} type="file" multiple hidden accept="image/*,application/pdf" onChange={(e) => setFiles([...files, ...Array.from(e.target.files ?? [])].filter((x) => x.size <= 10 * 1024 * 1024))} />
        <Button onClick={() => fileRef.current?.click()} disabled={!f.filer}>Adjuntar evidencia (PDF, JPG, PNG · máx. 10 MB)</Button>
        {files.map((x) => <Text key={x.name} size={200}>📎 {x.name}</Text>)}
        <Text size={200}>Para apelar una resolución, selecciona tipo «Apelación» y el expediente original (solo si el reglamento lo permite).</Text>
      </Section>
    </>
  );
}
