"use client";

import { Button, Checkbox, Dropdown, Field, Input, Option, Text } from "@fluentui/react-components";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { NeedTournament } from "@/components/NeedTournament";
import { DataTable, FormDialog, Grid, Info, Kpi, PageHeader, RouteTabs, Row, Section, Stack, StatusBadge, useNotify } from "@/components/ui";
import { fmtDateTime, money } from "@/lib/format";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Player, Team, Tournament } from "@/lib/types";
import { CLAIM_SEL, type Claim } from "./claims";

export default function Page() { return <Suspense><Disciplina /></Suspense>; }

function Disciplina() {
  const params = useSearchParams();
  const [tab, setTab] = useState(params.get("tab") ?? "sanciones");
  return (
    <NeedTournament title="Disciplina">
      {(t) => (
        <>
          <PageHeader crumbs={`${t.name} / Disciplina`} title="Disciplina" />
          <RouteTabs value={tab} onChange={setTab} tabs={[{ value: "sanciones", label: "Sanciones" }, { value: "reglas", label: "Reglas de acumulación" }, { value: "reclamaciones", label: "Reclamaciones" }]} />
          {tab === "sanciones" && <Sanciones t={t} />}
          {tab === "reglas" && <Reglas t={t} />}
          {tab === "reclamaciones" && <Reclamaciones t={t} />}
        </>
      )}
    </NeedTournament>
  );
}

type Sanction = { id: string; person_name: string; origin: string; type: string; matches: number; served: number; fine: number; status: string; basis: string | null; created_at: string; player_id: string | null; teams: { name: string } | null };

function Sanciones({ t }: { t: Tournament }) {
  const notify = useNotify();
  const { data, reload } = useQuery(() => sb().from("sanctions").select("*, teams(name)").eq("tournament_id", t.id).order("created_at", { ascending: false }), [t.id]);
  const { data: regs } = useQuery(() => sb().from("registrations").select("team_id, teams(id, name)").eq("tournament_id", t.id).eq("status", "aprobada"), [t.id]);
  const teams = ((regs ?? []) as unknown as { teams: Team }[]).map((r) => r.teams);
  const rows = (data ?? []) as Sanction[];
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ team: "", player: "", official: "", type: "Suspensión por partidos", matches: 1, fine: 0, from: new Date().toISOString().slice(0, 10), basis: "", notify: true });
  const { data: tp } = useQuery(async () => f.team ? sb().from("players").select("*").eq("team_id", f.team).eq("active", true) : null, [f.team]);
  const players = (tp ?? []) as Player[];
  const month = new Date().toISOString().slice(0, 7);

  const fulfil = async (s: Sanction) => {
    const served = s.served + 1;
    await sb().from("sanctions").update({ served, status: served >= s.matches ? "cumplida" : "vigente" }).eq("id", s.id);
    if (served >= s.matches && s.player_id) await sb().from("players").update({ eligibility: "elegible" }).eq("id", s.player_id).eq("eligibility", "sancionado");
    notify("Cumplimiento registrado"); reload();
  };

  return (
    <Stack>
      <Row justify="flex-end"><Button appearance="primary" onClick={() => setOpen(true)}>Registrar sanción</Button></Row>
      <Grid>
        <Kpi label="Suspendidos vigentes" value={rows.filter((r) => r.status === "vigente").length} />
        <Kpi label="En alerta (4 amarillas)" value={rows.filter((r) => r.status === "alerta").length} />
        <Kpi label="Sanciones manuales" value={rows.filter((r) => !/automática|Roja directa|amarillas/.test(r.origin)).length} />
        <Kpi label="Cumplidas este mes" value={rows.filter((r) => r.status === "cumplida" && r.created_at.startsWith(month)).length} />
      </Grid>
      <Section>
        <DataTable<Sanction> rows={data ? rows : null} empty="Sin sanciones. Las automáticas se generan al validar actas." columns={[
          { key: "person_name", label: "Jugador / oficial", render: (s) => <strong>{s.person_name}</strong> },
          { key: "team", label: "Equipo", render: (s) => s.teams?.name ?? "—" },
          { key: "origin", label: "Origen" },
          { key: "x", label: "Sanción", render: (s) => s.status === "alerta" ? "Alerta" : `${s.matches} fecha${s.matches === 1 ? "" : "s"}${s.fine ? ` + ${money(s.fine)}` : ""}` },
          { key: "c", label: "Cumplimiento", render: (s) => s.matches ? `${s.served} / ${s.matches}` : "—" },
          { key: "s", label: "Estado", render: (s) => <StatusBadge status={s.status} /> },
          { key: "a", label: "", render: (s) => s.status === "vigente" && s.matches > 0 && <Button size="small" onClick={() => fulfil(s)}>+1 fecha cumplida</Button> },
        ]} />
        <Info>Un jugador con sanción vigente no puede ser alineado ni habilitado hasta cumplirla (RF-08-03).</Info>
      </Section>
      <FormDialog open={open} onOpenChange={setOpen} title="Registrar sanción manual" submitLabel="Registrar"
        onSubmit={async () => {
          const p = players.find((x) => x.id === f.player);
          const name = p ? `${p.first_name} ${p.last_name}` : f.official;
          if (!f.team || !name || !f.basis) return "Completa equipo, sancionado y fundamento";
          must(await sb().from("sanctions").insert({ tournament_id: t.id, team_id: f.team, player_id: p?.id ?? null, person_name: name, origin: f.basis.split("·")[0].trim() || "Resolución", type: f.type, matches: f.matches, fine: f.fine, from_date: f.from, basis: f.basis, status: "vigente" }));
          if (p && f.matches > 0) await sb().from("players").update({ eligibility: "sancionado" }).eq("id", p.id);
          if (f.notify) {
            const tm = teams.find((x) => x.id === f.team);
            const { data: team } = await sb().from("teams").select("delegate_id").eq("id", f.team).single();
            if (team?.delegate_id) await sb().rpc("notify_user", { p_user: team.delegate_id, p_title: "Sanción registrada", p_body: `${name} (${tm?.name}): ${f.matches} fecha(s). ${f.basis}`, p_link: null });
          }
          reload();
        }}>
        <Field label="Equipo" required><Dropdown placeholder="Selecciona" value={teams.find((x) => x.id === f.team)?.name ?? ""} onOptionSelect={(_, d) => setF({ ...f, team: d.optionValue!, player: "" })}>{teams.map((x) => <Option key={x.id} value={x.id}>{x.name}</Option>)}</Dropdown></Field>
        <Row>
          <Field label="Jugador" style={{ flex: 1 }}><Dropdown placeholder="Selecciona" disabled={!f.team} value={players.find((p) => p.id === f.player) ? `${players.find((p) => p.id === f.player)!.first_name} ${players.find((p) => p.id === f.player)!.last_name}` : ""} onOptionSelect={(_, d) => setF({ ...f, player: d.optionValue! })}>{players.map((p) => <Option key={p.id} value={p.id}>{`${p.first_name} ${p.last_name}`}</Option>)}</Dropdown></Field>
          <Field label="u oficial (DT, delegado)" style={{ flex: 1 }}><Input value={f.official} onChange={(_, d) => setF({ ...f, official: d.value, player: "" })} placeholder="Héctor Chumpitaz (DT)" /></Field>
        </Row>
        <Row>
          <Field label="Tipo" required style={{ flex: 1 }}><Dropdown value={f.type} onOptionSelect={(_, d) => setF({ ...f, type: d.optionValue! })}>{["Suspensión por partidos", "Multa", "Suspensión + multa", "Amonestación"].map((x) => <Option key={x}>{x}</Option>)}</Dropdown></Field>
          <Field label="Partidos" required style={{ width: 90 }}><Input type="number" value={String(f.matches)} onChange={(_, d) => setF({ ...f, matches: Number(d.value) })} /></Field>
          <Field label="Multa (PEN)" style={{ width: 110 }}><Input type="number" value={String(f.fine)} onChange={(_, d) => setF({ ...f, fine: Number(d.value) })} /></Field>
        </Row>
        <Field label="Vigente desde" required><Input type="date" value={f.from} onChange={(_, d) => setF({ ...f, from: d.value })} /></Field>
        <Field label="Fundamento" required><Input value={f.basis} onChange={(_, d) => setF({ ...f, basis: d.value })} placeholder="Art. 41 · Conducta violenta (informe arbitral CF-02)" /></Field>
        <Checkbox checked={f.notify} onChange={(_, d) => setF({ ...f, notify: !!d.checked })} label="Notificar al delegado" />
      </FormDialog>
    </Stack>
  );
}

type Rule = { id: string; condition: string; consequence: string; scope: string };

function Reglas({ t }: { t: Tournament }) {
  const { data, reload } = useQuery(() => sb().from("discipline_rules").select("*").eq("tournament_id", t.id).order("created_at"), [t.id]);
  const [edit, setEdit] = useState<Partial<Rule> | null>(null);
  const reset = !!(t.config as Record<string, unknown>)?.reset_yellows_ko;
  const toggleReset = async (v: boolean) => { await sb().from("tournaments").update({ config: { ...t.config, reset_yellows_ko: v } }).eq("id", t.id); };
  return (
    <Section title="Reglas automáticas" actions={<Button appearance="primary" onClick={() => setEdit({ condition: "", consequence: "", scope: "Torneo" })}>Agregar regla</Button>}>
      <DataTable<Rule> rows={data as Rule[] | null} columns={[
        { key: "condition", label: "Condición" }, { key: "consequence", label: "Consecuencia" }, { key: "scope", label: "Ámbito" },
        { key: "a", label: "", render: (r) => <Row gap={4}><Button size="small" onClick={() => setEdit(r)}>Editar</Button><Button size="small" appearance="subtle" onClick={async () => { await sb().from("discipline_rules").delete().eq("id", r.id); reload(); }}>Eliminar</Button></Row> },
      ]} />
      <Checkbox defaultChecked={reset} onChange={(_, d) => toggleReset(!!d.checked)} label="Reiniciar acumulación de amarillas al pasar a fase eliminatoria" />
      <Text size={200}>El motor automático aplica: 4 amarillas → alerta, 5 → 1 fecha, roja directa → 2 fechas (revisable), al validar cada acta.</Text>
      {edit && (
        <FormDialog open title={edit.id ? "Editar regla" : "Nueva regla"} onOpenChange={(o) => !o && setEdit(null)} submitLabel="Guardar"
          onSubmit={async () => { const row = { tournament_id: t.id, condition: edit.condition, consequence: edit.consequence, scope: edit.scope }; must(edit.id ? await sb().from("discipline_rules").update(row).eq("id", edit.id) : await sb().from("discipline_rules").insert(row)); reload(); }}>
          <Field label="Condición" required><Input value={edit.condition ?? ""} onChange={(_, d) => setEdit({ ...edit, condition: d.value })} /></Field>
          <Field label="Consecuencia" required><Input value={edit.consequence ?? ""} onChange={(_, d) => setEdit({ ...edit, consequence: d.value })} /></Field>
          <Field label="Ámbito"><Dropdown value={edit.scope} onOptionSelect={(_, d) => setEdit({ ...edit, scope: d.optionValue })}><Option>Torneo</Option><Option>Partido</Option><Option>Fase</Option></Dropdown></Field>
        </FormDialog>
      )}
    </Section>
  );
}

function Reclamaciones({ t }: { t: Tournament }) {
  const router = useRouter();
  const { data } = useQuery(() => sb().from("claims").select(CLAIM_SEL).eq("tournament_id", t.id).order("created_at", { ascending: false }), [t.id]);
  return (
    <Section actions={<Link href="/disciplina/reclamaciones/nueva"><Button>Registrar reclamación</Button></Link>}>
      <DataTable<Claim> rows={data as Claim[] | null} empty="Sin reclamaciones." onRowClick={(c) => router.push(`/disciplina/reclamaciones/${c.id}`)} columns={[
        { key: "code", label: "Expediente", render: (c) => <strong>{c.code}</strong> },
        { key: "subject", label: "Asunto" },
        { key: "f", label: "Presenta", render: (c) => c.filer?.name ?? "—" },
        { key: "m", label: "Partido", render: (c) => c.matches?.code ?? "—" },
        { key: "d", label: "Presentada", render: (c) => fmtDateTime(c.created_at) },
        { key: "p", label: "Plazo resolución", render: (c) => fmtDateTime(c.deadline) },
        { key: "s", label: "Estado", render: (c) => <StatusBadge status={c.type === "apelacion" && c.status === "en_revision" ? "apelacion" : c.status} /> },
      ]} />
    </Section>
  );
}
