"use client";

import { Button, Checkbox, Dropdown, Field, Input, Option, Text, Textarea, tokens } from "@fluentui/react-components";
import { useParams } from "next/navigation";
import { useState } from "react";
import { CLAIM_SEL, type Claim } from "../../claims";
import { openDoc } from "@/components/PlayerDialog";
import { useApp } from "@/components/AppContext";
import { DataTable, FormDialog, Info, KV, Loading, PageHeader, Row, Section, Stack } from "@/components/ui";
import { fmtDateTime } from "@/lib/format";
import { must, sb, useQuery } from "@/lib/hooks";

export default function Expediente() {
  const { id } = useParams<{ id: string }>();
  const app = useApp();
  const { data, reload } = useQuery(() => sb().from("claims").select(CLAIM_SEL + ", filed_by_team_id, against_team_id").eq("id", id).single(), [id]);
  const c = data as (Claim & { filed_by_team_id: string; against_team_id: string }) | null;
  const [res, setRes] = useState(false);
  const [f, setF] = useState({ decision: "Fundada", measure: "", basis: "", notify: true });
  if (!c) return <Loading />;
  const within = c.deadline ? new Date(c.created_at) <= new Date(c.deadline) : true;
  const hist = (text: string) => [...(c.history ?? []), { at: new Date().toISOString(), text }];

  const requestDefense = async () => {
    await sb().from("claims").update({ history: hist("Se solicitaron descargos a la parte contraria") }).eq("id", c.id);
    const { data: team } = await sb().from("teams").select("delegate_id").eq("id", c.against_team_id).single();
    if (team?.delegate_id) await sb().rpc("notify_user", { p_user: team.delegate_id, p_title: `Descargos solicitados · ${c.code}`, p_body: c.subject, p_link: null });
    reload();
  };

  return (
    <>
      <PageHeader crumbs={`Disciplina / Reclamaciones / ${c.code}`} title={`Expediente ${c.code}`} badge={c.status}
        actions={app.isOrgAdmin && c.status === "en_revision" && <><Button onClick={requestDefense}>Solicitar descargos</Button><Button appearance="primary" onClick={() => setRes(true)}>Resolver</Button></>} />
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(280px,1fr)", gap: 16 }}>
        <Stack>
          <Section title={c.type === "apelacion" ? "Apelación" : "Reclamación"}>
            <KV items={[
              ["Presentada por", c.filer?.name ?? "—"], ["Contra", c.against?.name ?? "—"],
              ["Partido", c.matches ? `${c.matches.code} · ${c.matches.home?.name} ${c.matches.home_score ?? ""}-${c.matches.away_score ?? ""} ${c.matches.away?.name}${c.matches.home_pens != null ? ` (${c.matches.home_pens}-${c.matches.away_pens} p)` : ""}` : "—"],
              ["Fecha", `${fmtDateTime(c.created_at)} ${within ? "(dentro de plazo de 48 h)" : "(fuera de plazo)"}`],
              ["Asunto", c.subject],
            ]} />
            <Text style={{ whiteSpace: "pre-wrap" }}>{c.description}</Text>
          </Section>
          <Section title="Evidencia" subtitle="Acceso restringido">
            <DataTable rows={(c.evidence ?? []).map((e, i) => ({ ...e, id: String(i) }))} empty="Sin archivos adjuntos." columns={[
              { key: "name", label: "Archivo", render: (e) => <Button appearance="transparent" size="small" onClick={() => openDoc(e.path)}>{e.name}</Button> },
              { key: "by", label: "Subido por" }, { key: "at", label: "Fecha", render: (e) => fmtDateTime(e.at) },
            ]} />
          </Section>
          {c.decision && <Section title="Resolución"><KV items={[["Decisión", c.decision], ["Medida", c.measure ?? "—"], ["Fundamento", c.basis ?? "—"]]} /></Section>}
        </Stack>
        <Section title="Historial">
          {(c.history ?? []).map((h, i) => <Text key={i} size={200}><span style={{ color: tokens.colorNeutralForeground3 }}>{fmtDateTime(h.at)}</span> · {h.text}</Text>)}
          <Text size={200}>Apelación: 72 h desde la notificación.</Text>
        </Section>
      </div>
      <FormDialog open={res} onOpenChange={setRes} title={`Resolver ${c.code}`} submitLabel="Confirmar resolución"
        onSubmit={async () => {
          if (!f.basis.trim()) return "El fundamento es obligatorio";
          const status = f.decision === "Infundada" || f.decision === "Improcedente" ? "rechazada" : "resuelta";
          must(await sb().from("claims").update({ status, decision: f.decision, measure: f.measure, basis: f.basis, history: hist(`Resuelta: ${f.decision}${f.measure ? " · " + f.measure : ""}`) }).eq("id", c.id));
          if (f.notify) for (const team of [c.filed_by_team_id, c.against_team_id]) {
            const { data: tm } = await sb().from("teams").select("delegate_id").eq("id", team).single();
            if (tm?.delegate_id) await sb().rpc("notify_user", { p_user: tm.delegate_id, p_title: `Resolución ${c.code}`, p_body: `${f.decision}. ${f.measure}`, p_link: null });
          }
          reload();
        }}>
        <Field label="Decisión" required><Dropdown value={f.decision} onOptionSelect={(_, d) => setF({ ...f, decision: d.optionValue! })}>{["Fundada", "Fundada en parte", "Infundada", "Improcedente"].map((x) => <Option key={x}>{x}</Option>)}</Dropdown></Field>
        <Field label="Medida"><Input value={f.measure} onChange={(_, d) => setF({ ...f, measure: d.value })} placeholder="Pérdida del partido 0-3 · avanza …" /></Field>
        <Field label="Fundamento" required><Textarea value={f.basis} onChange={(_, d) => setF({ ...f, basis: d.value })} placeholder="Art. 34 · Alineación indebida" /></Field>
        <Info>Si la medida cambia un resultado, aplícala con «Rectificar resultado» en el acta del partido para que quede auditada y se recalculen tabla y llaves.</Info>
        <Checkbox checked={f.notify} onChange={(_, d) => setF({ ...f, notify: !!d.checked })} label="Notificar a ambas partes" />
      </FormDialog>
    </>
  );
}
