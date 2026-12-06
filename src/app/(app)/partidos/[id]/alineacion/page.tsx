"use client";

import { Button, Checkbox, Dropdown, Field, Input, Option, Radio } from "@fluentui/react-components";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { MATCH_SEL } from "../../../fixture/Calendario";
import { useApp } from "@/components/AppContext";
import { DataTable, Info, KV, Loading, PageHeader, Section, StatusBadge, useNotify } from "@/components/ui";
import { fmtShort } from "@/lib/format";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Match, Player } from "@/lib/types";

export default function Page() { return <Suspense><Alineacion /></Suspense>; }

function Alineacion() {
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const app = useApp();
  const notify = useNotify();
  const { data } = useQuery(() => sb().from("matches").select(MATCH_SEL + ", tournaments(config)").eq("id", id).single(), [id]);
  const m = data as (Match & { tournaments: { config: Record<string, number> } }) | null;
  const teamId = params.get("team") ?? app.myTeamIds.find((t) => t === m?.home_team_id || t === m?.away_team_id) ?? "";
  const { data: players } = useQuery(async () => teamId ? sb().from("players").select("*").eq("team_id", teamId).eq("active", true).order("number") : null, [teamId]);
  const { data: existing } = useQuery(() => sb().from("lineups").select("*").eq("match_id", id).eq("team_id", teamId), [id, teamId]);
  const { data: sub } = useQuery(() => sb().from("lineup_submissions").select("*").eq("match_id", id).eq("team_id", teamId).maybeSingle(), [id, teamId]);
  const [sel, setSel] = useState<Record<string, "tit" | "sup">>({});
  const [captain, setCaptain] = useState("");
  const [formation, setFormation] = useState("4-4-2");
  const [coach, setCoach] = useState("");

  useEffect(() => {
    const ex = (existing ?? []) as { player_id: string; starter: boolean; captain: boolean }[];
    setSel(Object.fromEntries(ex.map((l) => [l.player_id, l.starter ? "tit" : "sup"])));
    setCaptain(ex.find((l) => l.captain)?.player_id ?? "");
    const s = sub as { formation?: string; coach?: string } | null;
    if (s) { setFormation(s.formation ?? "4-4-2"); setCoach(s.coach ?? ""); }
  }, [existing, sub]);

  if (!m) return <Loading />;
  const cfg = m.tournaments?.config ?? {};
  const maxT = Number(cfg.players ?? 11), maxS = Number(cfg.bench ?? 9);
  const ps = (players ?? []) as Player[];
  const tit = Object.values(sel).filter((v) => v === "tit").length;
  const sup = Object.values(sel).filter((v) => v === "sup").length;
  const blocked = ps.filter((p) => p.eligibility !== "elegible");
  const deadline = m.scheduled_at ? new Date(new Date(m.scheduled_at).getTime() - 30 * 60000) : null;
  const late = deadline ? new Date() > deadline : false;
  const sent = (sub as { status?: string } | null)?.status === "enviada";

  const toggle = (p: Player, kind: "tit" | "sup") => {
    if (p.eligibility !== "elegible") return notify("El sistema rechaza jugadores no inscritos, no habilitados o sancionados.", "error");
    const cur = sel[p.id];
    const next = { ...sel };
    if (cur === kind) delete next[p.id]; else {
      if (kind === "tit" && tit >= maxT && cur !== "tit") return notify(`Máximo ${maxT} titulares`, "warning");
      if (kind === "sup" && sup >= maxS && cur !== "sup") return notify(`Máximo ${maxS} suplentes`, "warning");
      next[p.id] = kind;
    }
    setSel(next);
  };

  const save = async (send: boolean) => {
    if (send && tit < Number(cfg.min_players ?? 7)) return notify(`Necesitas al menos ${cfg.min_players ?? 7} titulares`, "error");
    if (send && late) return notify("El plazo para enviar la alineación venció", "error");
    try {
      must(await sb().from("lineups").delete().eq("match_id", id).eq("team_id", teamId));
      const rows = Object.entries(sel).map(([pid, k]) => ({ match_id: id, team_id: teamId, player_id: pid, starter: k === "tit", captain: pid === captain }));
      if (rows.length) must(await sb().from("lineups").insert(rows));
      must(await sb().from("lineup_submissions").upsert({ match_id: id, team_id: teamId, formation, coach, status: send ? "enviada" : "borrador", submitted_at: send ? new Date().toISOString() : null }));
      notify(send ? "Alineación enviada" : "Borrador guardado");
    } catch (e) { notify((e as Error).message, "error"); }
  };

  return (
    <>
      <PageHeader crumbs={`Mis partidos / ${m.code} ${m.home?.name} vs ${m.away?.name}`} title={`Alineación · ${m.code}`} badge={sent ? "enviada" : m.status}
        actions={<><Button onClick={() => save(false)}>Guardar borrador</Button><Button appearance="primary" onClick={() => save(true)} disabled={late}>Enviar alineación</Button></>} />
      <Info intent={late ? "error" : "info"}>Plazo para enviar: hasta 30 min antes del inicio ({deadline ? fmtShort(deadline.toISOString()) : "—"}). Titulares {tit} / {maxT} · Suplentes {sup} / {maxS}</Info>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(260px,1fr)", gap: 16, marginTop: 16 }}>
        <Section title="Plantilla habilitada" subtitle="Selecciona titulares y suplentes">
          <DataTable<Player> rows={players ? ps : null} columns={[
            { key: "t", label: "Tit.", render: (p) => <Checkbox checked={sel[p.id] === "tit"} disabled={p.eligibility !== "elegible"} onChange={() => toggle(p, "tit")} /> },
            { key: "s", label: "Sup.", render: (p) => <Checkbox checked={sel[p.id] === "sup"} disabled={p.eligibility !== "elegible"} onChange={() => toggle(p, "sup")} /> },
            { key: "n", label: "N.º", render: (p) => p.number ?? "—" },
            { key: "j", label: "Jugador", render: (p) => `${p.first_name} ${p.last_name}` },
            { key: "pos", label: "Posición", render: (p) => p.position ?? "—" },
            { key: "e", label: "Estado", render: (p) => <StatusBadge status={p.eligibility} text={p.eligibility === "elegible" ? "Habilitado" : undefined} /> },
            { key: "c", label: "Cap.", render: (p) => sel[p.id] === "tit" && <Radio checked={captain === p.id} onChange={() => setCaptain(p.id)} aria-label="Capitán" /> },
          ]} />
        </Section>
        <Section title="Resumen">
          <Field label="Formación"><Dropdown value={formation} onOptionSelect={(_, d) => setFormation(d.optionValue!)}>{["4-4-2", "4-3-3", "3-5-2", "4-2-3-1", "5-3-2", "Libre"].map((f) => <Option key={f}>{f}</Option>)}</Dropdown></Field>
          <KV items={[["Capitán", ps.find((p) => p.id === captain) ? `${ps.find((p) => p.id === captain)!.first_name} ${ps.find((p) => p.id === captain)!.last_name}` : "Sin definir"]]} />
          <Field label="Cuerpo técnico"><Input value={coach} onChange={(_, d) => setCoach(d.value)} placeholder="Nombre del DT" /></Field>
          {blocked.length > 0 && <Info intent="warning">{blocked.map((p) => p.first_name + " " + p.last_name).join(", ")} no pueden ser alineados. El sistema rechaza jugadores no inscritos, no habilitados o sancionados.</Info>}
        </Section>
      </div>
    </>
  );
}
