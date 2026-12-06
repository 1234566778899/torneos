"use client";

import {
  Button, Card, Checkbox, Dropdown, Field, Input, Option, SpinButton, Switch, Text, Textarea, tokens,
} from "@fluentui/react-components";
import { ArrowDown20Regular, ArrowUp20Regular, Delete20Regular } from "@fluentui/react-icons";
import { useState } from "react";
import { DataTable, FormDialog, Info, Row, Section, StatusBadge } from "@/components/ui";
import { fmtDate, MODALITIES, money, TIEBREAKERS } from "@/lib/format";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Category, Tournament } from "@/lib/types";

export type TournamentDraft = Partial<Tournament> & { config: Record<string, unknown> };

export function defaultConfig(mod: string) {
  const m = MODALITIES[mod] ?? MODALITIES.F11;
  return {
    periods: m.periods, duration: m.duration, rest: m.rest, extra_time: "2x15_elim", penalties: "5_muerte_subita",
    min_rest_hours: 48, players: m.players, min_players: m.min, roster_max: m.roster, bench: m.bench, subs: m.subs, windows: 3, reentry: false,
  };
}

const num = (v: unknown, d = 0) => (typeof v === "number" ? v : Number(v ?? d) || d);

// ------------------------------------------------------------------ Paso 1
export function GeneralForm({ t, set }: { t: TournamentDraft; set: (p: Partial<TournamentDraft>) => void }) {
  const mod = MODALITIES[t.modality ?? "F11"];
  return (
    <>
      <Section title="Datos generales">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12 }}>
          <Field label="Nombre del torneo" required><Input value={t.name ?? ""} onChange={(_, d) => set({ name: d.value })} placeholder="Copa Distrital Lurín 2027" /></Field>
          <Field label="Temporada" required><Input type="number" value={String(t.season ?? new Date().getFullYear())} onChange={(_, d) => set({ season: Number(d.value) })} /></Field>
          <Field label="Zona horaria del torneo" required>
            <Dropdown value={t.timezone ?? "America/Lima"} selectedOptions={[t.timezone ?? "America/Lima"]} onOptionSelect={(_, d) => set({ timezone: d.optionValue })}>
              {["America/Lima", "America/Bogota", "America/Santiago", "America/Mexico_City"].map((z) => <Option key={z}>{z}</Option>)}
            </Dropdown>
          </Field>
          <Field label="Fecha de inicio" required><Input type="date" value={t.start_date ?? ""} onChange={(_, d) => set({ start_date: d.value })} /></Field>
          <Field label="Fecha de fin estimada"><Input type="date" value={t.end_date ?? ""} onChange={(_, d) => set({ end_date: d.value })} /></Field>
          <Field label="Moneda">
            <Dropdown value={t.currency === "USD" ? "USD – Dólar" : "PEN – Sol peruano"} selectedOptions={[t.currency ?? "PEN"]} onOptionSelect={(_, d) => set({ currency: d.optionValue })}>
              <Option value="PEN">PEN – Sol peruano</Option><Option value="USD">USD – Dólar</Option>
            </Dropdown>
          </Field>
        </div>
        <Field label="Descripción"><Textarea value={t.description ?? ""} onChange={(_, d) => set({ description: d.value })} placeholder="Torneo oficial de la liga distrital…" /></Field>
      </Section>
      <Section title="Modalidad" subtitle="Determina valores iniciales editables de plantilla y partido">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(120px,1fr))", gap: 8 }}>
          {Object.entries(MODALITIES).map(([k, m]) => (
            <Card key={k} onClick={() => set({ modality: k, config: { ...defaultConfig(k) } })}
              style={{ padding: 12, cursor: "pointer", border: `2px solid ${t.modality === k ? tokens.colorBrandStroke1 : "transparent"}`, background: t.modality === k ? tokens.colorBrandBackground2 : undefined }}>
              <Text weight="semibold">{m.label}</Text><Text size={200}>{m.sub}</Text>
            </Card>
          ))}
        </div>
        <Info>Valores sugeridos para {mod.label}: {mod.periods} tiempos de {mod.duration} min, {mod.rest} min de descanso, plantilla máx. {mod.roster}{mod.subs < 99 ? `, ${mod.subs} sustituciones` : ", cambios ilimitados"}. Podrás editarlos en el paso 3.</Info>
      </Section>
    </>
  );
}

// ------------------------------------------------------------------ Paso 2
export function CategoriesEditor({ tournamentId, readOnly }: { tournamentId: string; readOnly?: boolean }) {
  const { data, reload } = useQuery(() => sb().from("categories").select("*").eq("tournament_id", tournamentId).order("created_at"), [tournamentId]);
  const [edit, setEdit] = useState<Partial<Category> | null>(null);
  const del = async (id: string) => { await sb().from("categories").delete().eq("id", id); reload(); };
  return (
    <Section title="Categorías del torneo" actions={!readOnly && <Button appearance="primary" onClick={() => setEdit({ name: "", criterion: "Edad", slots: 16, requires_authorization: false, waitlist: true, waitlist_max: 5, fee: 0, documents: "DNI" })}>Agregar categoría</Button>}>
      <DataTable<Category> rows={data as Category[] | null} empty="Agrega al menos una categoría (p. ej. Libre)."
        columns={[
          { key: "name", label: "Categoría" },
          { key: "criterion", label: "Criterio" },
          { key: "r", label: "Regla", render: (c) => c.born_from || c.born_to ? `Nacidos ${c.born_from ? "desde " + fmtDate(c.born_from) : ""} ${c.born_to ? "hasta " + fmtDate(c.born_to) : ""}` : c.gender ?? "Sin restricción" },
          { key: "slots", label: "Cupos" },
          { key: "fee", label: "Cuota", render: (c) => money(c.fee) },
          { key: "a", label: "Requiere autorización", render: (c) => (c.requires_authorization ? "Sí (menores)" : "No") },
          { key: "x", label: "", render: (c) => !readOnly && <Row><Button size="small" onClick={() => setEdit(c)}>Editar</Button><Button size="small" appearance="subtle" icon={<Delete20Regular />} onClick={() => del(c.id)} aria-label="Eliminar" /></Row> },
        ]} />
      {edit && (
        <FormDialog open title={edit.id ? `Editar categoría: ${edit.name}` : "Nueva categoría"} onOpenChange={(o) => !o && setEdit(null)} submitLabel="Guardar"
          onSubmit={async () => {
            if (!edit.name) return "El nombre es obligatorio";
            const row = { ...edit, tournament_id: tournamentId, born_from: edit.born_from || null, born_to: edit.born_to || null, fee_deadline: edit.fee_deadline || null };
            must(edit.id ? await sb().from("categories").update(row).eq("id", edit.id) : await sb().from("categories").insert(row));
            reload();
          }}>
          <Row>
            <Field label="Nombre" required style={{ flex: 1 }}><Input value={edit.name ?? ""} onChange={(_, d) => setEdit({ ...edit, name: d.value })} placeholder="Sub-17" /></Field>
            <Field label="Criterio" required style={{ flex: 1 }}>
              <Dropdown value={edit.criterion ?? ""} selectedOptions={[edit.criterion ?? ""]} onOptionSelect={(_, d) => setEdit({ ...edit, criterion: d.optionValue })}>
                {["Edad", "Género + edad", "Libre", "Máster"].map((o) => <Option key={o}>{o}</Option>)}
              </Dropdown>
            </Field>
          </Row>
          <Row>
            <Field label="Nacidos desde" style={{ flex: 1 }}><Input type="date" value={edit.born_from ?? ""} onChange={(_, d) => setEdit({ ...edit, born_from: d.value })} /></Field>
            <Field label="Nacidos hasta" style={{ flex: 1 }}><Input type="date" value={edit.born_to ?? ""} onChange={(_, d) => setEdit({ ...edit, born_to: d.value })} /></Field>
          </Row>
          <Row>
            <Field label="Cupos de equipos" required style={{ flex: 1 }}><Input type="number" value={String(edit.slots ?? 16)} onChange={(_, d) => setEdit({ ...edit, slots: Number(d.value) })} /></Field>
            <Field label="Cuota (PEN)" style={{ flex: 1 }}><Input type="number" value={String(edit.fee ?? 0)} onChange={(_, d) => setEdit({ ...edit, fee: Number(d.value) })} /></Field>
            <Field label="Fecha límite de pago" style={{ flex: 1 }}><Input type="date" value={edit.fee_deadline ?? ""} onChange={(_, d) => setEdit({ ...edit, fee_deadline: d.value })} /></Field>
          </Row>
          <Field label="Género"><Input value={edit.gender ?? ""} onChange={(_, d) => setEdit({ ...edit, gender: d.value })} placeholder="Mixto / Femenino / Masculino" /></Field>
          <Field label="Documentos requeridos"><Input value={edit.documents ?? ""} onChange={(_, d) => setEdit({ ...edit, documents: d.value })} placeholder="DNI, autorización del responsable" /></Field>
          <Row>
            <Checkbox checked={!!edit.waitlist} onChange={(_, d) => setEdit({ ...edit, waitlist: !!d.checked })} label="Lista de espera" />
            <Field label="Máx. en espera"><Input type="number" value={String(edit.waitlist_max ?? 5)} onChange={(_, d) => setEdit({ ...edit, waitlist_max: Number(d.value) })} style={{ width: 90 }} /></Field>
          </Row>
          <Checkbox checked={!!edit.requires_authorization} onChange={(_, d) => setEdit({ ...edit, requires_authorization: !!d.checked })} label="Exigir autorización del padre, madre o tutor para menores de 18" />
        </FormDialog>
      )}
    </Section>
  );
}

// ------------------------------------------------------------------ Paso 3
export function SportConfigForm({ t, set, readOnly }: { t: TournamentDraft; set: (p: Partial<TournamentDraft>) => void; readOnly?: boolean }) {
  const c = t.config ?? {};
  const upd = (k: string, v: unknown) => set({ config: { ...c, [k]: v } });
  const nf = (k: string, l: string, req = false) => (
    <Field label={l} required={req}>
      <SpinButton disabled={readOnly} value={num(c[k])} onChange={(_, d) => upd(k, d.value ?? Number(d.displayValue) ?? 0)} min={0} />
    </Field>
  );
  return (
    <>
      <Section title="Partido" subtitle="Los partidos heredan la configuración de su fase">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}>
          {nf("periods", "Número de tiempos", true)}
          {nf("duration", "Duración por tiempo (min)", true)}
          {nf("rest", "Descanso (min)")}
          <Field label="Prórroga">
            <Dropdown disabled={readOnly} value={c.extra_time === "no" ? "Sin prórroga" : "2 × 15 min (solo eliminatorias)"} selectedOptions={[String(c.extra_time ?? "2x15_elim")]} onOptionSelect={(_, d) => upd("extra_time", d.optionValue)}>
              <Option value="2x15_elim">2 × 15 min (solo eliminatorias)</Option><Option value="no">Sin prórroga</Option>
            </Dropdown>
          </Field>
          <Field label="Tanda de penales">
            <Dropdown disabled={readOnly} value={c.penalties === "no" ? "Sin penales" : "5 por equipo + muerte súbita"} selectedOptions={[String(c.penalties ?? "5_muerte_subita")]} onOptionSelect={(_, d) => upd("penalties", d.optionValue)}>
              <Option value="5_muerte_subita">5 por equipo + muerte súbita</Option><Option value="no">Sin penales</Option>
            </Dropdown>
          </Field>
          {nf("min_rest_hours", "Descanso mínimo entre partidos (h)")}
        </div>
      </Section>
      <Section title="Plantilla y sustituciones">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(180px,1fr))", gap: 12 }}>
          {nf("players", "Jugadores en campo", true)}
          {nf("min_players", "Mínimo para iniciar", true)}
          {nf("roster_max", "Plantilla máxima")}
          {nf("bench", "Suplentes por partido")}
          {nf("subs", "Sustituciones permitidas")}
          {nf("windows", "Ventanas de cambio")}
        </div>
        <Switch disabled={readOnly} checked={!!c.reentry} onChange={(_, d) => upd("reentry", d.checked)} label="Permitir reingreso de jugadores sustituidos" />
      </Section>
    </>
  );
}

// ------------------------------------------------------------------ Paso 4
export function ScoringForm({ t, set, readOnly }: { t: TournamentDraft; set: (p: Partial<TournamentDraft>) => void; readOnly?: boolean }) {
  const tb = t.tiebreakers ?? Object.keys(TIEBREAKERS);
  const move = (i: number, dir: number) => {
    const a = [...tb]; const j = i + dir;
    if (j < 0 || j >= a.length) return;
    [a[i], a[j]] = [a[j], a[i]]; set({ tiebreakers: a });
  };
  const missing = Object.keys(TIEBREAKERS).filter((k) => !tb.includes(k));
  return (
    <>
      <Section title="Puntuación">
        <Row gap={12}>
          <Field label="Victoria" required><SpinButton disabled={readOnly} value={t.points_win ?? 3} onChange={(_, d) => set({ points_win: d.value ?? Number(d.displayValue) })} /></Field>
          <Field label="Empate" required><SpinButton disabled={readOnly} value={t.points_draw ?? 1} onChange={(_, d) => set({ points_draw: d.value ?? Number(d.displayValue) })} /></Field>
          <Field label="Derrota" required><SpinButton disabled={readOnly} value={t.points_loss ?? 0} onChange={(_, d) => set({ points_loss: d.value ?? Number(d.displayValue) })} /></Field>
          <Field label="Marcador por walkover">
            <Dropdown disabled={readOnly} value={`${t.walkover_score ?? "3-0"} a favor del presente`} selectedOptions={[t.walkover_score ?? "3-0"]} onOptionSelect={(_, d) => set({ walkover_score: d.optionValue })}>
              {["3-0", "2-0", "1-0", "5-0"].map((v) => <Option key={v} value={v}>{`${v} a favor del presente`}</Option>)}
            </Dropdown>
          </Field>
        </Row>
        <Text size={200}>Se puede editar hasta que el torneo inicie.</Text>
      </Section>
      <Section title="Criterios de desempate" subtitle="Ordena con las flechas">
        {tb.map((k, i) => (
          <Card key={k} appearance="outline" style={{ padding: "6px 10px", flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Text weight="semibold" style={{ width: 20 }}>{i + 1}</Text>
            <Text style={{ flex: 1 }}>{TIEBREAKERS[k] ?? k}</Text>
            {!readOnly && <>
              <Button size="small" appearance="subtle" icon={<ArrowUp20Regular />} onClick={() => move(i, -1)} aria-label="Subir" />
              <Button size="small" appearance="subtle" icon={<ArrowDown20Regular />} onClick={() => move(i, 1)} aria-label="Bajar" />
              <Button size="small" appearance="subtle" icon={<Delete20Regular />} onClick={() => set({ tiebreakers: tb.filter((x) => x !== k) })} aria-label="Quitar" />
            </>}
          </Card>
        ))}
        {!readOnly && missing.length > 0 && (
          <Row>{missing.map((k) => <Button key={k} size="small" onClick={() => set({ tiebreakers: [...tb, k] })}>+ {TIEBREAKERS[k]}</Button>)}</Row>
        )}
        <Info>Si persiste el empate tras todos los criterios, la posición queda «Pendiente de resolución» y requiere resolución auditada (RN-06).</Info>
      </Section>
    </>
  );
}

export function TournamentStateFlow({ status }: { status: string }) {
  const steps = ["borrador", "publicado", "en_curso", "finalizado", "archivado"];
  return (
    <Row gap={6}>
      {steps.map((s, i) => (
        <span key={s} style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <span style={{ opacity: s === status ? 1 : 0.45 }}><StatusBadge status={s} /></span>
          {i < steps.length - 1 && <Text style={{ color: tokens.colorNeutralForeground3 }}>→</Text>}
        </span>
      ))}
      <Text size={200} style={{ color: tokens.colorNeutralForeground3 }}>Cancelado (desde cualquier estado previo a Finalizado){status === "cancelado" ? " · ACTUAL" : ""}</Text>
    </Row>
  );
}
