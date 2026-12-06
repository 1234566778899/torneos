"use client";

import { Button, Checkbox, Dropdown, Field, Option, Radio, RadioGroup, Text, Textarea, tokens } from "@fluentui/react-components";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { openDoc } from "@/components/PlayerDialog";
import { DataTable, FormDialog, Info, KV, Loading, PageHeader, Row, Section, Stack, StatusBadge, useNotify } from "@/components/ui";
import { age, fmtDateTime, maskDoc, money } from "@/lib/format";
import { DOC_KEYS, eligibility, requiredDocs } from "@/lib/eligibility";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Category, Player, Registration, Team } from "@/lib/types";

type Reg = Registration & { teams: Team; categories: Category | null };

const REASONS = ["Faltan documentos obligatorios", "Jugadores fuera de la categoría", "Cupos completos", "Pago de cuota pendiente", "Otro"];

export default function RevisionSolicitud() {
  const { id } = useParams<{ id: string }>();
  const notify = useNotify();
  const { data, reload } = useQuery(() => sb().from("registrations").select("*, teams(*), categories(*)").eq("id", id).single(), [id]);
  const reg = data as Reg | null;
  const { data: players } = useQuery(async () => reg ? sb().from("players").select("*").eq("team_id", reg.team_id).eq("active", true).order("number") : null, [reg?.team_id]);
  // Duplicidad: mismo documento en otro equipo con inscripción en el mismo torneo
  const { data: dups } = useQuery(async () => {
    if (!reg || !players) return null;
    const docs = (players as Player[]).map((p) => p.doc_number);
    if (!docs.length) return { data: {}, error: null };
    const { data: others } = await sb().from("players").select("doc_number, team_id, teams(name, registrations(tournament_id, status))").in("doc_number", docs).neq("team_id", reg.team_id).eq("active", true);
    const map: Record<string, string> = {};
    for (const o of (others ?? []) as unknown as { doc_number: string; teams: { name: string; registrations: { tournament_id: string; status: string }[] } }[]) {
      if (o.teams?.registrations?.some((r) => r.tournament_id === reg.tournament_id && !["rechazada", "retirada"].includes(r.status))) map[o.doc_number] = o.teams.name;
    }
    return { data: map, error: null };
  }, [players]);

  const [decision, setDecision] = useState<string | null>(null);
  const [reason, setReason] = useState(REASONS[0]);
  const [detail, setDetail] = useState("");
  const [notifyDelegate, setNotifyDelegate] = useState(true);

  const list = useMemo(() => ((players ?? []) as Player[]).map((p) => ({ ...p, _e: eligibility(p, reg?.categories, (dups as Record<string, string> | null)?.[p.doc_number]) })), [players, dups, reg]);
  if (!reg) return <Loading />;
  const notEligible = list.filter((p) => p._e.status !== "elegible");

  const decide = async () => {
    const status = decision!;
    if (status !== "aprobada" && !detail.trim()) return "Escribe el detalle para el delegado";
    if (status === "aprobada") {
      const { count } = await sb().from("registrations").select("id", { count: "exact", head: true }).eq("category_id", reg.category_id).eq("status", "aprobada");
      if ((count ?? 0) >= (reg.categories?.slots ?? 999)) return "Cupos completos en la categoría: mueve la solicitud a lista de espera.";
    }
    const text = { aprobada: "Aprobada", observada: `Observada: ${reason}`, rechazada: `Rechazada: ${reason}`, espera: "Movida a lista de espera" }[status];
    must(await sb().from("registrations").update({
      status, note: status === "aprobada" ? null : `${reason}. ${detail}`.trim(), decided_at: new Date().toISOString(),
      history: [...(reg.history ?? []), { at: new Date().toISOString(), text }],
    }).eq("id", reg.id));
    // Persistir la elegibilidad calculada en la ficha del jugador
    for (const p of list) if (p.eligibility !== "sancionado" && p.eligibility !== p._e.status) await sb().from("players").update({ eligibility: p._e.status }).eq("id", p.id);
    if (notifyDelegate && reg.teams.delegate_id) await sb().rpc("notify_user", { p_user: reg.teams.delegate_id, p_title: `Inscripción ${text?.split(":")[0].toLowerCase()}`, p_body: `${reg.code} ${reg.teams.name}${status !== "aprobada" ? `: ${detail}` : ""}`, p_link: `/equipos/${reg.team_id}` });
    notify("Decisión registrada"); reload();
  };

  return (
    <>
      <PageHeader crumbs={`Inscripciones / Solicitudes / ${reg.code}`} title={`Solicitud ${reg.code} · ${reg.teams.name}`} badge={reg.status}
        actions={<>
          <Button onClick={() => setDecision("observada")}>Observar</Button>
          <Button onClick={() => setDecision("rechazada")}>Rechazar</Button>
          <Button onClick={() => setDecision("espera")}>Lista de espera</Button>
          <Button appearance="primary" onClick={() => setDecision("aprobada")}>Aprobar</Button>
        </>} />
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(280px,1fr)", gap: 16 }}>
        <Stack>
          <Section title="Plantilla presentada" subtitle={`${list.length} jugadores`}>
            <DataTable rows={players ? list : null} columns={[
              { key: "n", label: "Jugador", render: (p) => `${p.first_name} ${p.last_name}` },
              { key: "d", label: "DNI", render: (p) => maskDoc(p.doc_number) },
              { key: "a", label: "Edad", render: (p) => age(p.birth_date) ?? "—" },
              { key: "docs", label: "Documentos", render: (p) => <StatusBadge status={requiredDocs(p).every((d) => p.docs?.[d.key]) ? "completos" : "faltan"} /> },
              { key: "e", label: "Elegibilidad", render: (p) => <StatusBadge status={p._e.status} text={p._e.reason} /> },
            ]} />
            {notEligible.length > 0 && <Info intent="warning">{notEligible.length} jugadores no elegibles no podrán ser alineados hasta que se resuelvan sus observaciones (RF-04-07).</Info>}
          </Section>
        </Stack>
        <Stack>
          <Section title="Equipo">
            <KV items={[
              ["Equipo", `${reg.teams.name} · ${reg.categories?.name ?? ""}`], ["Delegado", `${reg.teams.contact_name ?? "—"} · ${reg.teams.phone ?? ""}`],
              ["Correo", reg.teams.email ?? "—"], ["Enviada", fmtDateTime(reg.submitted_at)],
              ["Cuota inscripción", <Row key="f"><StatusBadge status={reg.fee_status} /> {money(reg.fee_amount)}</Row>],
            ]} />
          </Section>
          <Section title="Documentos privados" subtitle="Solo revisores">
            {list.flatMap((p) => DOC_KEYS.filter((d) => !d.minorOnly || (age(p.birth_date) ?? 99) < 18).map((d) => (
              <Row key={p.id + d.key} justify="space-between">
                <Text size={200}>{d.label.split(" ")[0]} · {p.first_name[0]}. {p.last_name.split(" ")[0]}</Text>
                {p.docs?.[d.key] ? <Button size="small" appearance="subtle" onClick={() => openDoc(p.docs[d.key])}>Ver</Button> : <StatusBadge status="faltan" text="Falta" />}
              </Row>
            )))}
          </Section>
          <Section title="Historial">
            {(reg.history ?? []).map((h, i) => <Text key={i} size={200}><span style={{ color: tokens.colorNeutralForeground3 }}>{fmtDateTime(h.at)}</span> · {h.text}</Text>)}
            {reg.note && <Info intent="warning">{reg.note}</Info>}
          </Section>
        </Stack>
      </div>
      {decision && (
        <FormDialog open title={`${{ aprobada: "Aprobar", observada: "Observar", rechazada: "Rechazar", espera: "Mover a lista de espera" }[decision]} solicitud`} onOpenChange={(o) => !o && setDecision(null)} onSubmit={decide}>
          <Text weight="semibold">{reg.code} · {reg.teams.name}</Text>
          <Field label="Decisión">
            <RadioGroup value={decision} onChange={(_, d) => setDecision(d.value)}>
              <Radio value="aprobada" label="Aprobar" /><Radio value="observada" label="Observar (el delegado puede corregir)" />
              <Radio value="rechazada" label="Rechazar" /><Radio value="espera" label="Mover a lista de espera" />
            </RadioGroup>
          </Field>
          {decision !== "aprobada" && <>
            <Field label="Motivo" required><Dropdown value={reason} selectedOptions={[reason]} onOptionSelect={(_, d) => setReason(d.optionValue!)}>{REASONS.map((r) => <Option key={r}>{r}</Option>)}</Dropdown></Field>
            <Field label="Detalle para el delegado" required><Textarea value={detail} onChange={(_, d) => setDetail(d.value)} placeholder="Adjuntar autorización del responsable de … antes del …" /></Field>
          </>}
          {decision === "aprobada" && notEligible.length > 0 && <Info intent="warning">Hay {notEligible.length} jugadores no elegibles: quedarán bloqueados para alineación.</Info>}
          <Checkbox checked={notifyDelegate} onChange={(_, d) => setNotifyDelegate(!!d.checked)} label="Notificar al delegado" />
        </FormDialog>
      )}
    </>
  );
}
