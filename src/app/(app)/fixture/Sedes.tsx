"use client";

import { Button, Dropdown, Field, Input, Option, Text, tokens } from "@fluentui/react-components";
import { useMemo, useState } from "react";
import { DataTable, FormDialog, Row, Section, Stack } from "@/components/ui";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Match, Tournament, Venue } from "@/lib/types";

const HOURS = ["08:00", "10:00", "13:00", "15:30", "17:30", "19:30"];
const DAYS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

export function Sedes({ t }: { t: Tournament }) {
  const { data, reload } = useQuery(() => sb().from("venues").select("*").eq("org_id", t.org_id).order("name"), [t.org_id]);
  const venues = (data ?? []) as Venue[];
  const [edit, setEdit] = useState<Partial<Venue> | null>(null);
  const [vid, setVid] = useState<string | null>(null);
  const v = venues.find((x) => x.id === vid) ?? venues[0];
  const [field, setField] = useState("C1");
  const [week, setWeek] = useState(() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); });
  const { data: ms } = useQuery(async () => v ? sb().from("matches").select("id, code, scheduled_at, field, status").eq("venue_id", v.id) : null, [v?.id]);

  const grid = useMemo(() => {
    const start = new Date(week + "T00:00:00-05:00").getTime();
    const g: Record<string, string[]> = {};
    for (const m of (ms ?? []) as Match[]) {
      if (!m.scheduled_at || (m.field ?? "C1") !== field || ["aplazado", "suspendido"].includes(m.status)) continue;
      const tms = new Date(m.scheduled_at).getTime();
      if (tms < start || tms >= start + 7 * 864e5) continue;
      const day = Math.floor((tms - start) / 864e5);
      const hhmm = new Date(tms).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "America/Lima" });
      const hour = HOURS.reduce((best, h) => Math.abs(toMin(h) - toMin(hhmm)) < Math.abs(toMin(best) - toMin(hhmm)) ? h : best, HOURS[0]);
      (g[`${day}|${hour}`] ??= []).push(m.code);
    }
    return g;
  }, [ms, week, field]);

  return (
    <Stack>
      <Section title="Sedes" actions={<Button appearance="primary" onClick={() => setEdit({ name: "", fields: 1, capacity: 0 })}>Nueva sede</Button>}>
        <DataTable<Venue> rows={data ? venues : null} empty="Registra tu primera sede" onRowClick={(x) => setVid(x.id)} columns={[
          { key: "name", label: "Sede", render: (x) => <strong>{x.name}</strong> }, { key: "address", label: "Dirección" },
          { key: "fields", label: "Canchas" }, { key: "capacity", label: "Aforo", render: (x) => x.capacity.toLocaleString("es-PE") },
          { key: "a", label: "", render: (x) => <Button size="small" onClick={(e) => { e.stopPropagation(); setEdit(x); }}>Editar</Button> },
        ]} />
      </Section>
      {v && (
        <Section title={`Disponibilidad · ${v.name}`} actions={<Row>
          <Dropdown value={field} onOptionSelect={(_, d) => setField(d.optionValue!)} style={{ minWidth: 80 }}>{Array.from({ length: v.fields }, (_, i) => `C${i + 1}`).map((f) => <Option key={f}>{f}</Option>)}</Dropdown>
          <Input type="date" value={week} onChange={(_, d) => setWeek(d.value)} />
        </Row>}>
          <div style={{ display: "grid", gridTemplateColumns: `70px repeat(7, 1fr)`, gap: 4 }}>
            <span />{DAYS.map((d) => <Text key={d} size={200} weight="semibold" align="center">{d}</Text>)}
            {HOURS.map((h) => (
              <div key={h} style={{ display: "contents" }}>
                <Text size={200}>{h}</Text>
                {DAYS.map((_, di) => {
                  const c = grid[`${di}|${h}`] ?? [];
                  return <div key={di} title={c.join(", ")} style={{ height: 30, borderRadius: 4, display: "grid", placeItems: "center", fontSize: 12,
                    background: c.length > 1 ? tokens.colorPaletteRedBackground2 : c.length ? tokens.colorBrandBackground2 : tokens.colorPaletteGreenBackground1 }}>{c.length > 1 ? "2×" : c[0] ?? ""}</div>;
                })}
              </div>
            ))}
          </div>
          <Row gap={16}>
            <Text size={200}><span style={{ background: tokens.colorPaletteGreenBackground1, padding: "0 8px" }} /> Libre</Text>
            <Text size={200}><span style={{ background: tokens.colorBrandBackground2, padding: "0 8px" }} /> Ocupado</Text>
            <Text size={200}><span style={{ background: tokens.colorPaletteRedBackground2, padding: "0 8px" }} /> 2× = conflicto</Text>
          </Row>
        </Section>
      )}
      {edit && (
        <FormDialog open title={edit.id ? "Editar sede" : "Nueva sede"} onOpenChange={(o) => !o && setEdit(null)} submitLabel="Guardar"
          onSubmit={async () => {
            if (!edit.name) return "El nombre es obligatorio";
            const row = { org_id: t.org_id, name: edit.name, address: edit.address, fields: edit.fields, capacity: edit.capacity };
            must(edit.id ? await sb().from("venues").update(row).eq("id", edit.id) : await sb().from("venues").insert(row)); reload();
          }}>
          <Field label="Nombre" required><Input value={edit.name ?? ""} onChange={(_, d) => setEdit({ ...edit, name: d.value })} /></Field>
          <Field label="Dirección"><Input value={edit.address ?? ""} onChange={(_, d) => setEdit({ ...edit, address: d.value })} /></Field>
          <Row><Field label="Canchas"><Input type="number" value={String(edit.fields ?? 1)} onChange={(_, d) => setEdit({ ...edit, fields: Number(d.value) })} /></Field>
            <Field label="Aforo"><Input type="number" value={String(edit.capacity ?? 0)} onChange={(_, d) => setEdit({ ...edit, capacity: Number(d.value) })} /></Field></Row>
        </FormDialog>
      )}
    </Stack>
  );
}

function toMin(h: string) { const [a, b] = h.split(":").map(Number); return a * 60 + b; }
