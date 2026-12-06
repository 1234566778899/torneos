"use client";

import { Button, Dropdown, Field, Input, Option, Text, tokens } from "@fluentui/react-components";
import { Attach20Regular, Checkmark20Regular } from "@fluentui/react-icons";
import { useRef, useState } from "react";
import { FormDialog, Info, Row } from "./ui";
import { age } from "@/lib/format";
import { docsStatus, requiredDocs } from "@/lib/eligibility";
import { must, sb } from "@/lib/hooks";
import type { Category, Player } from "@/lib/types";

type Props = { teamId: string; player?: Partial<Player> | null; category?: Category | null; open: boolean; onClose: () => void; onSaved: () => void };

export function PlayerDialog({ teamId, player, category, open, onClose, onSaved }: Props) {
  const [p, setP] = useState<Partial<Player>>(player ?? { doc_type: "DNI", docs: {} });
  const [files, setFiles] = useState<Record<string, File>>({});
  const [dupMsg, setDupMsg] = useState<string | null>(null);
  const a = age(p.birth_date);
  const minor = a !== null && a < 18;
  const inCat = !category || !p.birth_date || ((!category.born_from || p.birth_date >= category.born_from) && (!category.born_to || p.birth_date <= category.born_to));

  const checkDup = async (doc: string) => {
    if (!doc || doc.length < 6) return setDupMsg(null);
    const { data } = await sb().from("players").select("team_id, teams(name)").eq("doc_number", doc).neq("team_id", teamId).eq("active", true).limit(1);
    const row = data?.[0] as unknown as { teams: { name: string } } | undefined;
    setDupMsg(row ? `Este documento ya está inscrito en ${row.teams?.name}.` : null);
  };

  const submit = async () => {
    if (!p.doc_number || !p.first_name || !p.last_name || !p.birth_date) return "Completa documento, nombres, apellidos y fecha de nacimiento.";
    if (minor && (!p.guardian_name || !p.guardian_doc)) return "Para menores se requiere el nombre y DNI del responsable.";
    const row = {
      team_id: teamId, doc_type: p.doc_type, doc_number: p.doc_number.trim(), first_name: p.first_name.trim(), last_name: p.last_name.trim(),
      birth_date: p.birth_date, number: p.number ?? null, position: p.position ?? null, guardian_name: minor ? p.guardian_name : null, guardian_doc: minor ? p.guardian_doc : null,
    };
    const saved = must(p.id ? await sb().from("players").update(row).eq("id", p.id).select().single() : await sb().from("players").insert(row).select().single()) as Player;
    const docs: Record<string, string> = { ...(saved.docs ?? {}) };
    for (const [k, file] of Object.entries(files)) {
      const path = `${teamId}/${saved.id}/${k}-${Date.now()}-${file.name.replace(/[^\w.-]/g, "_")}`;
      const up = await sb().storage.from("documentos").upload(path, file, { upsert: true });
      if (up.error) throw new Error(`No se pudo subir ${k}: ${up.error.message}`);
      docs[k] = path;
    }
    const ds = docsStatus({ birth_date: saved.birth_date, docs });
    const elig = dupMsg || !inCat ? "no_elegible" : ds === "completos" ? "elegible" : minor && !docs.autorizacion ? "no_elegible" : "pendiente";
    must(await sb().from("players").update({ docs, docs_status: ds, eligibility: saved.eligibility === "sancionado" ? "sancionado" : elig }).eq("id", saved.id));
    onSaved();
  };

  return (
    <FormDialog open={open} onOpenChange={(o) => !o && onClose()} title={p.id ? "Editar jugador" : "Agregar jugador"} submitLabel="Guardar jugador" onSubmit={submit} width={620}>
      <Row>
        <Field label="Tipo de documento" required style={{ width: 160 }}>
          <Dropdown value={p.doc_type ?? "DNI"} selectedOptions={[p.doc_type ?? "DNI"]} onOptionSelect={(_, d) => setP({ ...p, doc_type: d.optionValue })}>
            {["DNI", "CE", "Pasaporte"].map((o) => <Option key={o}>{o}</Option>)}
          </Dropdown>
        </Field>
        <Field label="N.º documento" required style={{ flex: 1 }}><Input value={p.doc_number ?? ""} onChange={(_, d) => setP({ ...p, doc_number: d.value })} onBlur={() => checkDup(p.doc_number ?? "")} /></Field>
      </Row>
      <Row>
        <Field label="Nombres" required style={{ flex: 1 }}><Input value={p.first_name ?? ""} onChange={(_, d) => setP({ ...p, first_name: d.value })} /></Field>
        <Field label="Apellidos" required style={{ flex: 1 }}><Input value={p.last_name ?? ""} onChange={(_, d) => setP({ ...p, last_name: d.value })} /></Field>
      </Row>
      <Row>
        <Field label="Fecha de nacimiento" required style={{ flex: 1 }}><Input type="date" value={p.birth_date ?? ""} onChange={(_, d) => setP({ ...p, birth_date: d.value })} /></Field>
        <Field label="Dorsal" style={{ width: 90 }}><Input type="number" value={p.number != null ? String(p.number) : ""} onChange={(_, d) => setP({ ...p, number: d.value ? Number(d.value) : null })} /></Field>
        <Field label="Posición" style={{ width: 150 }}>
          <Dropdown value={p.position ?? ""} selectedOptions={[p.position ?? ""]} onOptionSelect={(_, d) => setP({ ...p, position: d.optionValue })}>
            {["Arquero", "Defensa", "Volante", "Delantero"].map((o) => <Option key={o}>{o}</Option>)}
          </Dropdown>
        </Field>
      </Row>
      {minor && <>
        <Info>Jugador menor de edad ({a} años): se requiere autorización del responsable. Sus datos no se publicarán en el portal.</Info>
        <Row>
          <Field label="Responsable (nombre)" required style={{ flex: 1 }}><Input value={p.guardian_name ?? ""} onChange={(_, d) => setP({ ...p, guardian_name: d.value })} /></Field>
          <Field label="DNI del responsable" required style={{ flex: 1 }}><Input value={p.guardian_doc ?? ""} onChange={(_, d) => setP({ ...p, guardian_doc: d.value })} /></Field>
        </Row>
      </>}
      <Text weight="semibold">Documentos</Text>
      {requiredDocs({ birth_date: p.birth_date ?? null }).map((d) => (
        <DocInput key={d.key} label={d.label} has={!!p.docs?.[d.key] || !!files[d.key]} fileName={files[d.key]?.name} onFile={(f) => setFiles({ ...files, [d.key]: f })} />
      ))}
      {dupMsg && <Info intent="error">{dupMsg}</Info>}
      {p.birth_date && (
        <Info intent={inCat && !dupMsg ? "success" : "warning"}>
          Validación automática: edad dentro de la categoría {inCat ? "✓" : "✗"} · sin duplicidad en otros equipos {dupMsg ? "✗" : "✓"}
        </Info>
      )}
    </FormDialog>
  );
}

function DocInput({ label, has, fileName, onFile }: { label: string; has: boolean; fileName?: string; onFile: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <Row justify="space-between">
      <Text>{label}</Text>
      <Row>
        {has && <Text size={200} style={{ color: tokens.colorPaletteGreenForeground1 }}><Checkmark20Regular /> {fileName ?? "Adjuntado"}</Text>}
        <input ref={ref} type="file" accept="image/*,application/pdf" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
        <Button size="small" icon={<Attach20Regular />} onClick={() => ref.current?.click()}>{has ? "Reemplazar" : "Adjuntar"}</Button>
      </Row>
    </Row>
  );
}

export async function openDoc(path: string) {
  const { data } = await sb().storage.from("documentos").createSignedUrl(path, 120);
  if (data?.signedUrl) window.open(data.signedUrl, "_blank");
}
