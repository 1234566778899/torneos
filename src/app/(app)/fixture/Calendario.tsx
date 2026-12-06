"use client";

import { Button, Checkbox, Dropdown, Field, Input, Option, Radio, RadioGroup, Text } from "@fluentui/react-components";
import { useMemo, useState } from "react";
import { GenerateDialog } from "./Generate";
import { DataTable, FormDialog, Info, Row, Section, Stack, StatusBadge, useNotify } from "@/components/ui";
import { findConflicts } from "@/lib/fixture";
import { fmtShort, fromLocalInput, toLocalInput } from "@/lib/format";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Match, Membership, Phase, Tournament, Venue } from "@/lib/types";

export const MATCH_SEL = "*, home:home_team_id(id,name), away:away_team_id(id,name), venues(name), phases(name, format, penalties, extra_time)";

export function useReferees(orgId: string) {
  return useQuery(() => sb().from("memberships").select("*").eq("org_id", orgId).eq("role", "arbitro").eq("status", "activo"), [orgId]);
}

export function Calendario({ t }: { t: Tournament }) {
  const notify = useNotify();
  const { data, reload } = useQuery(() => sb().from("matches").select(MATCH_SEL).eq("tournament_id", t.id).order("scheduled_at", { nullsFirst: false }), [t.id]);
  const { data: ph } = useQuery(() => sb().from("phases").select("*").eq("tournament_id", t.id).order("ord"), [t.id]);
  const { data: venues } = useQuery(() => sb().from("venues").select("*").eq("org_id", t.org_id), [t.org_id]);
  const phases = (ph ?? []) as Phase[];
  const [phaseId, setPhaseId] = useState("todas");
  const [round, setRound] = useState("todas");
  const [venue, setVenue] = useState("todas");
  const [onlyConflicts, setOnlyConflicts] = useState(false);
  const [edit, setEdit] = useState<Match | null>(null);
  const [regen, setRegen] = useState(false);

  const all = (data ?? []) as Match[];
  const conflicts = useMemo(() => findConflicts(all, Number(t.config?.min_rest_hours ?? 48), Number(t.config?.periods ?? 2) * Number(t.config?.duration ?? 45) + Number(t.config?.rest ?? 15)), [all, t.config]);
  const rounds = [...new Set(all.filter((m) => phaseId === "todas" || m.phase_id === phaseId).map((m) => m.round))].sort((a, b) => a - b);
  const rows = all.filter((m) => (phaseId === "todas" || m.phase_id === phaseId) && (round === "todas" || String(m.round) === round) && (venue === "todas" || m.venue_id === venue) && (!onlyConflicts || conflicts[m.id]));
  const unpublished = all.filter((m) => !m.published);
  const conflictList = Object.entries(conflicts);

  const publish = async () => {
    must(await sb().from("matches").update({ published: true }).eq("tournament_id", t.id).eq("published", false));
    notify(`${unpublished.length} partidos publicados`); reload();
  };
  const phase = phases.find((p) => p.id === phaseId);

  return (
    <Stack>
      <Row justify="space-between">
        <Row>
          <Dropdown value={phaseId === "todas" ? "Fase: Todas" : `Fase: ${phase?.name}`} onOptionSelect={(_, d) => { setPhaseId(d.optionValue!); setRound("todas"); }}>
            <Option value="todas">Todas</Option>{phases.map((p) => <Option key={p.id} value={p.id}>{p.name}</Option>)}
          </Dropdown>
          <Dropdown value={round === "todas" ? "Jornada: Todas" : `Jornada: ${round}`} onOptionSelect={(_, d) => setRound(d.optionValue!)}>
            <Option value="todas">Todas</Option>{rounds.map((r) => <Option key={r} value={String(r)}>{String(r)}</Option>)}
          </Dropdown>
          <Dropdown value={venue === "todas" ? "Sede: Todas" : `Sede: ${((venues ?? []) as Venue[]).find((v) => v.id === venue)?.name}`} onOptionSelect={(_, d) => setVenue(d.optionValue!)}>
            <Option value="todas">Todas</Option>{((venues ?? []) as Venue[]).map((v) => <Option key={v.id} value={v.id}>{v.name}</Option>)}
          </Dropdown>
          <Checkbox label="Solo conflictos" checked={onlyConflicts} onChange={(_, d) => setOnlyConflicts(!!d.checked)} />
        </Row>
        <Row>
          <Button onClick={() => setRegen(true)} disabled={!phase}>Regenerar no iniciados</Button>
          <Button appearance="primary" onClick={publish} disabled={!unpublished.length}>Publicar cambios ({unpublished.length})</Button>
        </Row>
      </Row>
      {conflictList.length > 0 && <Info intent="warning" title={`${conflictList.length} partidos con conflictos:`}>{[...new Set(conflictList.flatMap(([, c]) => c))].join(" · ")}</Info>}
      <Section>
        <DataTable<Match> rows={data ? rows : null} empty="No hay partidos. Genera el fixture desde «Fases y formato»." columns={[
          { key: "code", label: "Partido" },
          { key: "h", label: "Local", render: (m) => m.home?.name ?? "Por definir" },
          { key: "a", label: "Visita", render: (m) => m.away?.name ?? "Por definir" },
          { key: "f", label: "Fecha y hora", render: (m) => fmtShort(m.scheduled_at) },
          { key: "v", label: "Sede / cancha", render: (m) => m.venues ? `${m.venues.name}${m.field ? " · " + m.field : ""}` : "—" },
          { key: "r", label: "Árbitro", render: (m) => m.referee_name ?? "Sin asignar" },
          { key: "s", label: "Estado", render: (m) => <Row gap={4}>{conflicts[m.id] && <StatusBadge status="Conflicto" text="Conflicto" />}<StatusBadge status={m.status} />{!m.published && <StatusBadge status="borrador" text="Sin publicar" />}</Row> },
          { key: "x", label: "", render: (m) => ["programado", "aplazado", "suspendido"].includes(m.status) && <Button size="small" onClick={() => setEdit(m)}>{m.published ? "Reprogramar" : "Editar"}</Button> },
        ]} />
        <Text size={200}>Horarios en {t.timezone} (UTC−05:00). El portal público muestra la última programación publicada.</Text>
      </Section>
      {edit && <RescheduleDialog t={t} m={edit} all={all} venues={(venues ?? []) as Venue[]} onClose={() => setEdit(null)} onDone={reload} />}
      {regen && phase && <GenerateDialog t={t} phase={phase} phases={phases} onClose={() => setRegen(false)} onDone={reload} />}
    </Stack>
  );
}

export function RescheduleDialog({ t, m, all, venues, onClose, onDone }: { t: Tournament; m: Match; all: Match[]; venues: Venue[]; onClose: () => void; onDone: () => void }) {
  const { data: refs } = useReferees(t.org_id);
  const [mode, setMode] = useState("reprogramar");
  const [when, setWhen] = useState(toLocalInput(m.scheduled_at));
  const [venueId, setVenueId] = useState(m.venue_id ?? "");
  const [field, setField] = useState(m.field ?? "C1");
  const [ref, setRef] = useState<string>(m.referee_user_id ?? "");
  const [reason, setReason] = useState("");
  const [notifyAll, setNotifyAll] = useState(true);
  const referees = (refs ?? []) as Membership[];
  const refName = referees.find((r) => r.user_id === ref)?.display_name ?? referees.find((r) => r.user_id === ref)?.email ?? null;
  const candidate: Match = { ...m, scheduled_at: fromLocalInput(when), venue_id: venueId || null, field, referee_user_id: ref || null, referee_name: refName };
  const c = findConflicts([...all.filter((x) => x.id !== m.id), candidate], Number(t.config?.min_rest_hours ?? 48))[m.id] ?? [];
  const v = venues.find((x) => x.id === venueId);

  return (
    <FormDialog open title="Reprogramar partido" onOpenChange={(o) => !o && onClose()} submitLabel="Guardar" width={580}
      onSubmit={async () => {
        if (m.published && !reason.trim()) return "Indica el motivo";
        const entry = { at: new Date().toISOString(), text: `${mode === "aplazar" ? "Aplazado" : "Reprogramado"}: antes ${fmtShort(m.scheduled_at)}${reason ? " · " + reason : ""}` };
        const patch = mode === "aplazar"
          ? { status: "aplazado", history: [...(m.history ?? []), entry], published: false }
          : { status: m.status === "aplazado" ? "programado" : m.status, scheduled_at: candidate.scheduled_at, venue_id: candidate.venue_id, field, referee_user_id: ref || null, referee_name: refName, history: m.published ? [...(m.history ?? []), entry] : m.history, published: false };
        must(await sb().from("matches").update(patch).eq("id", m.id));
        if (notifyAll && m.published) await sb().rpc("notify_match", { p_match: m.id, p_title: "Partido reprogramado", p_body: `${m.code} ${m.home?.name ?? ""} vs ${m.away?.name ?? ""}: ${mode === "aplazar" ? "aplazado sin fecha" : fmtShort(candidate.scheduled_at)}` });
        onDone();
      }}>
      <Text weight="semibold">{m.code} · {m.home?.name ?? "Por definir"} vs {m.away?.name ?? "Por definir"}</Text>
      <Text size={200}>Horario anterior (se conserva en historial): {fmtShort(m.scheduled_at)} · {m.venues?.name ?? "—"} {m.field ?? ""}</Text>
      <RadioGroup layout="horizontal" value={mode} onChange={(_, d) => setMode(d.value)}><Radio value="reprogramar" label="Reprogramar" /><Radio value="aplazar" label="Aplazar sin fecha" /></RadioGroup>
      {mode === "reprogramar" && <>
        <Field label="Nueva fecha y hora" required><Input type="datetime-local" value={when} onChange={(_, d) => setWhen(d.value)} /></Field>
        <Row>
          <Field label="Sede" required style={{ flex: 1 }}>
            <Dropdown value={v?.name ?? ""} placeholder="Sin sede" onOptionSelect={(_, d) => setVenueId(d.optionValue!)}>{venues.map((x) => <Option key={x.id} value={x.id}>{x.name}</Option>)}</Dropdown>
          </Field>
          <Field label="Cancha" style={{ width: 110 }}>
            <Dropdown value={field} onOptionSelect={(_, d) => setField(d.optionValue!)}>{Array.from({ length: v?.fields ?? 1 }, (_, i) => `C${i + 1}`).map((f) => <Option key={f}>{f}</Option>)}</Dropdown>
          </Field>
        </Row>
        <Field label="Árbitro">
          <Dropdown value={refName ?? "Sin asignar"} onOptionSelect={(_, d) => setRef(d.optionValue!)}>
            <Option value="">Sin asignar</Option>{referees.filter((r) => r.user_id).map((r) => <Option key={r.id} value={r.user_id!}>{r.display_name ?? r.email}</Option>)}
          </Dropdown>
        </Field>
        <Info intent={c.length ? "warning" : "success"}>{c.length ? `Conflictos: ${c.join(" · ")}` : `Sin conflictos: equipos con ${t.config?.min_rest_hours ?? 48} h de descanso ✓ · cancha libre ✓ · árbitro disponible ✓`}</Info>
      </>}
      <Field label="Motivo" required={m.published}><Input value={reason} onChange={(_, d) => setReason(d.value)} placeholder="Superposición de árbitro" /></Field>
      <Checkbox checked={notifyAll} onChange={(_, d) => setNotifyAll(!!d.checked)} label="Notificar a delegados, árbitros y compradores de entradas" />
    </FormDialog>
  );
}
