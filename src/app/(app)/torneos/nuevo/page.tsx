"use client";

import { Button, Text, tokens } from "@fluentui/react-components";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CategoriesEditor, defaultConfig, GeneralForm, ScoringForm, SportConfigForm, type TournamentDraft } from "../forms";
import { useApp } from "@/components/AppContext";
import { Info, KV, PageHeader, Row, Section, Stack, useNotify } from "@/components/ui";
import { fmtDate, MODALITIES, TIEBREAKERS } from "@/lib/format";
import { sb } from "@/lib/hooks";
import { DEFAULT_REGULATION, DEFAULT_RULES } from "@/lib/tournament-actions";

const STEPS = ["Datos generales", "Categorías", "Config. deportiva", "Puntuación y desempates", "Revisión"];

export default function NuevoTorneo() {
  const app = useApp();
  const router = useRouter();
  const notify = useNotify();
  const [step, setStep] = useState(0);
  const [id, setId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [t, setT] = useState<TournamentDraft>({
    name: "", season: new Date().getFullYear() + 1, timezone: "America/Lima", currency: "PEN", modality: "F11",
    config: defaultConfig("F11"), points_win: 3, points_draw: 1, points_loss: 0, walkover_score: "3-0", tiebreakers: Object.keys(TIEBREAKERS),
  });
  const set = (p: Partial<TournamentDraft>) => setT((x) => ({ ...x, ...p }));

  if (!app.org) return <><PageHeader title="Crear torneo" /><Info>Primero crea o selecciona una organización.</Info></>;

  const save = async (): Promise<string | null> => {
    if (!t.name?.trim()) { setErr("El nombre del torneo es obligatorio."); return null; }
    if (!t.start_date) { setErr("La fecha de inicio es obligatoria."); return null; }
    setErr(null);
    const row = {
      org_id: app.org!.id, name: t.name, season: t.season, timezone: t.timezone, start_date: t.start_date || null, end_date: t.end_date || null,
      currency: t.currency, description: t.description, modality: t.modality, config: t.config, points_win: t.points_win, points_draw: t.points_draw,
      points_loss: t.points_loss, walkover_score: t.walkover_score, tiebreakers: t.tiebreakers,
    };
    if (id) {
      const { error } = await sb().from("tournaments").update(row).eq("id", id);
      if (error) { setErr(error.message); return null; }
      return id;
    }
    const { data, error } = await sb().from("tournaments").insert(row).select().single();
    if (error) { setErr(error.message); return null; }
    await sb().from("regulations").insert({ tournament_id: data.id, version: 1, content: DEFAULT_REGULATION, changes: "Versión inicial" });
    await sb().from("discipline_rules").insert(DEFAULT_RULES.map((r) => ({ ...r, tournament_id: data.id })));
    await sb().from("phases").insert({ tournament_id: data.id, ord: 1, name: "Fase de grupos", format: "grupos", groups_count: 4, advance_per_group: 2 });
    setId(data.id);
    app.reloadTournaments();
    app.setTournamentId(data.id);
    return data.id;
  };

  const next = async () => {
    setBusy(true);
    const ok = await save();
    setBusy(false);
    if (ok) setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const finish = async (publish: boolean) => {
    setBusy(true);
    const tid = await save();
    if (tid && publish) {
      const { count } = await sb().from("categories").select("id", { count: "exact", head: true }).eq("tournament_id", tid);
      if (!count) { setBusy(false); return setErr("Agrega al menos una categoría antes de publicar."); }
      await sb().from("tournaments").update({ status: "publicado", published_at: new Date().toISOString() }).eq("id", tid);
    }
    setBusy(false);
    if (tid) { notify(publish ? "Torneo publicado" : "Borrador guardado"); app.reloadTournaments(); router.push(`/torneos/${tid}`); }
  };

  return (
    <>
      <PageHeader crumbs="Torneos / Nuevo torneo" title="Crear torneo" badge="borrador"
        actions={<><Button onClick={() => finish(false)} disabled={busy}>Guardar borrador</Button><Button appearance="subtle" onClick={() => router.push("/torneos")}>Cancelar</Button></>} />
      <Row gap={4}>
        {STEPS.map((s, i) => (
          <Button key={s} appearance={i === step ? "primary" : "subtle"} size="small" disabled={i > 0 && !id}
            onClick={() => (i === 0 || id) && setStep(i)} style={{ borderRadius: 999 }}>
            {i < step ? "✓" : i + 1} · {s}
          </Button>
        ))}
      </Row>
      <div style={{ height: 16 }} />
      <Stack>
        {step === 0 && <GeneralForm t={t} set={set} />}
        {step === 1 && id && <CategoriesEditor tournamentId={id} />}
        {step === 2 && <SportConfigForm t={t} set={set} />}
        {step === 3 && <ScoringForm t={t} set={set} />}
        {step === 4 && (
          <Section title="Revisión">
            <KV items={[
              ["Nombre", t.name], ["Temporada", String(t.season)], ["Modalidad", MODALITIES[t.modality!]?.label],
              ["Fechas", `${fmtDate(t.start_date)} – ${fmtDate(t.end_date)}`], ["Zona horaria", t.timezone],
              ["Partido", `${t.config.periods} × ${t.config.duration} min · descanso ${t.config.rest} min`],
              ["Plantilla", `${t.config.players} en campo · máx. ${t.config.roster_max} · ${t.config.subs} cambios`],
              ["Puntuación", `V ${t.points_win} · E ${t.points_draw} · D ${t.points_loss} · walkover ${t.walkover_score}`],
              ["Desempates", (t.tiebreakers ?? []).map((k, i) => `${i + 1}. ${TIEBREAKERS[k]}`).join(" · ")],
            ]} />
            <Text style={{ color: tokens.colorNeutralForeground3 }}>Se creó un reglamento v1 de ejemplo, reglas disciplinarias por defecto y una «Fase de grupos». Puedes editarlos luego.</Text>
          </Section>
        )}
        {err && <Info intent="error">{err}</Info>}
        <Row justify="space-between">
          <Button disabled={step === 0} onClick={() => setStep(step - 1)}>Anterior</Button>
          {step < STEPS.length - 1
            ? <Button appearance="primary" onClick={next} disabled={busy}>Siguiente</Button>
            : <Row><Button onClick={() => finish(false)} disabled={busy}>Guardar como borrador</Button><Button appearance="primary" onClick={() => finish(true)} disabled={busy}>Publicar torneo</Button></Row>}
        </Row>
      </Stack>
    </>
  );
}
