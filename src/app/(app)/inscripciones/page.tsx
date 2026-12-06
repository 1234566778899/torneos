"use client";

import { Button, Checkbox, Dropdown, Field, Input, Option, Radio, RadioGroup, Text, Textarea } from "@fluentui/react-components";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { useApp } from "@/components/AppContext";
import { NeedTournament } from "@/components/NeedTournament";
import { DataTable, FormDialog, Grid, Info, Kpi, PageHeader, RouteTabs, Row, Section, Stack, StatusBadge, useNotify } from "@/components/ui";
import { fmtDateTime, fromLocalInput, label, money, toLocalInput } from "@/lib/format";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Category, Player, Registration, Team, Tournament } from "@/lib/types";

type Reg = Registration & { teams: Team & { players: { count: number }[] }; categories: Category | null };

export default function Page() {
  return <Suspense><Inscripciones /></Suspense>;
}

function Inscripciones() {
  const params = useSearchParams();
  const [tab, setTab] = useState(params.get("tab") ?? "solicitudes");
  return (
    <NeedTournament title="Inscripciones">
      {(t) => (
        <>
          <PageHeader crumbs={`${t.name} / Inscripciones`} title="Inscripciones" />
          <RouteTabs value={tab} onChange={setTab} tabs={[{ value: "solicitudes", label: "Solicitudes" }, { value: "convocatoria", label: "Convocatoria" }, { value: "transferencias", label: "Transferencias y retiros" }]} />
          {tab === "solicitudes" && <Solicitudes t={t} />}
          {tab === "convocatoria" && <Convocatoria t={t} />}
          {tab === "transferencias" && <Transferencias t={t} />}
        </>
      )}
    </NeedTournament>
  );
}

function Solicitudes({ t }: { t: Tournament }) {
  const router = useRouter();
  const notify = useNotify();
  const [filter, setFilter] = useState("todas");
  const [catId, setCatId] = useState<string>("todas");
  const { data, reload } = useQuery(() => sb().from("registrations").select("*, teams(*, players(count)), categories(*)").eq("tournament_id", t.id).order("submitted_at"), [t.id]);
  const { data: cats } = useQuery(() => sb().from("categories").select("*").eq("tournament_id", t.id), [t.id]);
  const regs = (data ?? []) as Reg[];
  const categories = (cats ?? []) as Category[];
  const inCat = regs.filter((r) => catId === "todas" || r.category_id === catId);
  const count = (s: string) => inCat.filter((r) => r.status === s).length;
  const cat = categories.find((c) => c.id === catId) ?? categories[0];
  const slots = catId === "todas" ? categories.reduce((a, c) => a + c.slots, 0) : cat?.slots ?? 0;
  const rows = inCat.filter((r) => filter === "todas" || r.status === filter);
  const waitlist = inCat.filter((r) => r.status === "espera");

  const assign = async (r: Reg, exception = false) => {
    if (count("aprobada") >= slots && !exception) return notify("No hay vacantes en la categoría", "error");
    await sb().from("registrations").update({ status: "aprobada", decided_at: new Date().toISOString(), note: exception ? "Asignada con excepción" : null,
      history: [...(r.history ?? []), { at: new Date().toISOString(), text: exception ? "Vacante asignada con excepción registrada" : "Vacante asignada desde lista de espera" }] }).eq("id", r.id);
    notify("Vacante asignada"); reload();
  };

  return (
    <Stack>
      <Grid>
        <Kpi label={`Cupos ${catId === "todas" ? "totales" : cat?.name ?? ""}`} value={`${count("aprobada")} / ${slots}`} hint={`${Math.max(slots - count("aprobada"), 0)} vacantes`} />
        <Kpi label="Pendientes" value={count("pendiente")} />
        <Kpi label="Observadas" value={count("observada")} />
        <Kpi label="Lista de espera" value={count("espera")} />
        <Kpi label="Cierre de inscripción" value={t.reg_close ? fmtDateTime(t.reg_close).slice(0, 10) : "—"}
          hint={t.reg_close ? (new Date(t.reg_close) > new Date() ? `faltan ${Math.ceil((new Date(t.reg_close).getTime() - Date.now()) / 864e5)} días` : "cerrado") : "Configura la convocatoria"} />
      </Grid>
      <Section>
        <Row justify="space-between">
          <Row gap={4}>
            {["todas", "pendiente", "observada", "aprobada", "espera", "rechazada"].map((s) => (
              <Button key={s} size="small" appearance={filter === s ? "primary" : "subtle"} onClick={() => setFilter(s)}>
                {s === "todas" ? `Todas (${inCat.length})` : `${label(s)} (${count(s)})`}
              </Button>
            ))}
          </Row>
          <Dropdown value={catId === "todas" ? "Categoría: Todas" : `Categoría: ${cat?.name}`} onOptionSelect={(_, d) => setCatId(d.optionValue!)}>
            <Option value="todas">Todas</Option>
            {categories.map((c) => <Option key={c.id} value={c.id}>{c.name}</Option>)}
          </Dropdown>
        </Row>
        <DataTable<Reg> rows={data ? rows : null} empty="No hay solicitudes en este filtro." onRowClick={(r) => router.push(`/inscripciones/${r.id}`)}
          columns={[
            { key: "code", label: "N.º" },
            { key: "team", label: "Equipo", render: (r) => <strong>{r.teams?.name}</strong> },
            { key: "del", label: "Delegado", render: (r) => r.teams?.contact_name ?? "—" },
            { key: "cat", label: "Categoría", render: (r) => r.categories?.name ?? "—" },
            { key: "p", label: "Jugadores", render: (r) => r.teams?.players?.[0]?.count ?? 0 },
            { key: "fee", label: "Cuota", render: (r) => <StatusBadge status={r.fee_status} /> },
            { key: "d", label: "Enviada", render: (r) => fmtDateTime(r.submitted_at) },
            { key: "s", label: "Estado", render: (r) => <StatusBadge status={r.status} /> },
            { key: "a", label: "", render: (r) => <Link href={`/inscripciones/${r.id}`}><Button size="small">Revisar</Button></Link> },
          ]} />
      </Section>
      <Section title="Lista de espera" subtitle="Las vacantes se asignan por orden de llegada o por excepción registrada">
        <DataTable<Reg> rows={waitlist} empty="Sin equipos en espera" columns={[
          { key: "o", label: "Orden", render: (r) => waitlist.indexOf(r) + 1 },
          { key: "t", label: "Equipo", render: (r) => r.teams?.name },
          { key: "d", label: "En espera desde", render: (r) => fmtDateTime(r.decided_at ?? r.submitted_at) },
          { key: "a", label: "", render: (r) => waitlist.indexOf(r) === 0 && count("aprobada") < slots
            ? <Button size="small" appearance="primary" onClick={() => assign(r)}>Asignar vacante</Button>
            : <Button size="small" onClick={() => assign(r, true)}>Asignar con excepción</Button> },
        ]} />
      </Section>
    </Stack>
  );
}

function Convocatoria({ t }: { t: Tournament }) {
  const app = useApp();
  const notify = useNotify();
  const [f, setF] = useState({ reg_open: toLocalInput(t.reg_open), reg_close: toLocalInput(t.reg_close), roster_close: toLocalInput(t.roster_close), allow_exceptions: t.allow_exceptions, requirements: t.requirements ?? [] });
  const [newReq, setNewReq] = useState("");
  const { data: cats, reload } = useQuery(() => sb().from("categories").select("*").eq("tournament_id", t.id).order("created_at"), [t.id]);
  const [edit, setEdit] = useState<Category | null>(null);
  const save = async (publish = false) => {
    const { error } = await sb().from("tournaments").update({
      reg_open: fromLocalInput(f.reg_open), reg_close: fromLocalInput(f.reg_close), roster_close: fromLocalInput(f.roster_close),
      allow_exceptions: f.allow_exceptions, requirements: f.requirements,
      ...(publish && t.status === "borrador" ? { status: "publicado", published_at: new Date().toISOString() } : {}),
    }).eq("id", t.id);
    if (error) return notify(error.message, "error");
    notify(publish ? "Convocatoria publicada en el portal" : "Convocatoria guardada"); app.reloadTournaments();
  };
  return (
    <Stack>
      <Section title="Plazos" actions={<><Button onClick={() => save()}>Guardar</Button><Button appearance="primary" onClick={() => save(true)}>Publicar convocatoria</Button></>}>
        <Row gap={12}>
          <Field label="Apertura de inscripciones" required><Input type="datetime-local" value={f.reg_open} onChange={(_, d) => setF({ ...f, reg_open: d.value })} /></Field>
          <Field label="Cierre de inscripciones" required><Input type="datetime-local" value={f.reg_close} onChange={(_, d) => setF({ ...f, reg_close: d.value })} /></Field>
          <Field label="Cierre de plantillas" required><Input type="datetime-local" value={f.roster_close} onChange={(_, d) => setF({ ...f, roster_close: d.value })} /></Field>
        </Row>
        <Checkbox checked={f.allow_exceptions} onChange={(_, d) => setF({ ...f, allow_exceptions: !!d.checked })} label="Permitir excepciones fuera de plazo (requiere resolución registrada)" />
      </Section>
      <Section title="Cupos y cuotas por categoría">
        <DataTable<Category> rows={cats as Category[] | null} columns={[
          { key: "name", label: "Categoría" }, { key: "slots", label: "Cupos" },
          { key: "w", label: "Lista de espera", render: (c) => c.waitlist ? `Sí · máx. ${c.waitlist_max}` : "No" },
          { key: "fee", label: "Cuota (PEN)", render: (c) => money(c.fee) },
          { key: "dl", label: "Fecha límite de pago", render: (c) => c.fee_deadline ?? "—" },
          { key: "a", label: "", render: (c) => <Button size="small" onClick={() => setEdit(c)}>Editar</Button> },
        ]} />
      </Section>
      <Section title="Requisitos">
        {f.requirements.map((r) => (
          <Row key={r} justify="space-between"><Checkbox checked label={r} onChange={() => setF({ ...f, requirements: f.requirements.filter((x) => x !== r) })} /></Row>
        ))}
        <Row><Input value={newReq} onChange={(_, d) => setNewReq(d.value)} placeholder="Certificado médico" /><Button onClick={() => { if (newReq) { setF({ ...f, requirements: [...f.requirements, newReq] }); setNewReq(""); } }}>Agregar requisito</Button></Row>
      </Section>
      {edit && (
        <FormDialog open title={`Cupos y cuota · ${edit.name}`} onOpenChange={(o) => !o && setEdit(null)} submitLabel="Guardar"
          onSubmit={async () => { must(await sb().from("categories").update({ slots: edit.slots, fee: edit.fee, fee_deadline: edit.fee_deadline || null, waitlist: edit.waitlist, waitlist_max: edit.waitlist_max }).eq("id", edit.id)); reload(); }}>
          <Row>
            <Field label="Cupos"><Input type="number" value={String(edit.slots)} onChange={(_, d) => setEdit({ ...edit, slots: Number(d.value) })} /></Field>
            <Field label="Cuota (PEN)"><Input type="number" value={String(edit.fee)} onChange={(_, d) => setEdit({ ...edit, fee: Number(d.value) })} /></Field>
            <Field label="Fecha límite de pago"><Input type="date" value={edit.fee_deadline ?? ""} onChange={(_, d) => setEdit({ ...edit, fee_deadline: d.value })} /></Field>
          </Row>
          <Row><Checkbox checked={edit.waitlist} onChange={(_, d) => setEdit({ ...edit, waitlist: !!d.checked })} label="Lista de espera" />
            <Field label="Máximo"><Input type="number" value={String(edit.waitlist_max ?? 0)} onChange={(_, d) => setEdit({ ...edit, waitlist_max: Number(d.value) })} /></Field></Row>
        </FormDialog>
      )}
    </Stack>
  );
}

type Tr = { id: string; status: string; restriction: string | null; created_at: string; players: Player; from: { name: string } | null; to: { name: string } | null };

function Transferencias({ t }: { t: Tournament }) {
  const notify = useNotify();
  const { data: trs, reload } = useQuery(() => sb().from("transfers").select("*, players(*), from:from_team_id(name), to:to_team_id(name)").eq("tournament_id", t.id).order("created_at", { ascending: false }), [t.id]);
  const { data: regs, reload: reloadRegs } = useQuery(() => sb().from("registrations").select("*, teams(*)").eq("tournament_id", t.id), [t.id]);
  const allRegs = (regs ?? []) as Reg[];
  const approved = allRegs.filter((r) => r.status === "aprobada");
  const withdrawn = allRegs.filter((r) => ["retirada", "descalificada"].includes(r.status));
  const [trOpen, setTrOpen] = useState(false);
  const [wdOpen, setWdOpen] = useState(false);
  const [tr, setTr] = useState({ from: "", to: "", player: "" });
  const [wd, setWd] = useState({ team: "", type: "retirada", basis: "", annul: false });
  const { data: fromPlayers } = useQuery(async () => tr.from ? sb().from("players").select("*").eq("team_id", tr.from).eq("active", true) : null, [tr.from]);

  const resolve = async (x: Tr, ok: boolean) => {
    if (ok) {
      const { data: prior } = await sb().from("transfers").select("id").eq("tournament_id", t.id).eq("player_id", x.players.id).eq("status", "autorizada");
      if ((prior ?? []).length >= 1) return notify("Máx. 1 cambio por torneo: este jugador ya fue transferido", "error");
      await sb().from("players").update({ team_id: (x as unknown as { to_team_id: string }).to_team_id }).eq("id", x.players.id);
    }
    await sb().from("transfers").update({ status: ok ? "autorizada" : "rechazada" }).eq("id", x.id);
    notify(ok ? "Transferencia autorizada" : "Transferencia rechazada"); reload();
  };

  const teamsById = useMemo(() => Object.fromEntries(allRegs.map((r) => [r.team_id, r.teams?.name])), [allRegs]);

  return (
    <Stack>
      <Row justify="flex-end"><Button onClick={() => setTrOpen(true)}>Nueva transferencia</Button><Button appearance="primary" onClick={() => setWdOpen(true)}>Retiro / descalificación</Button></Row>
      <Section title="Transferencias de jugadores">
        <DataTable<Tr> rows={trs as Tr[] | null} empty="Sin transferencias" columns={[
          { key: "p", label: "Jugador", render: (x) => `${x.players?.first_name} ${x.players?.last_name}` },
          { key: "f", label: "De", render: (x) => x.from?.name ?? "—" },
          { key: "t", label: "A", render: (x) => x.to?.name ?? "—" },
          { key: "d", label: "Solicitada", render: (x) => fmtDateTime(x.created_at) },
          { key: "r", label: "Restricción", render: (x) => x.restriction ?? "Máx. 1 cambio por torneo" },
          { key: "s", label: "Estado", render: (x) => <StatusBadge status={x.status} /> },
          { key: "a", label: "", render: (x) => x.status === "pendiente" && <Row><Button size="small" appearance="primary" onClick={() => resolve(x, true)}>Autorizar</Button><Button size="small" onClick={() => resolve(x, false)}>Rechazar</Button></Row> },
        ]} />
      </Section>
      <Section title="Retiros y descalificaciones">
        <DataTable<Reg> rows={withdrawn} empty="Sin retiros" columns={[
          { key: "t", label: "Equipo", render: (r) => r.teams?.name },
          { key: "s", label: "Tipo", render: (r) => r.status === "retirada" ? "Retiro voluntario" : "Descalificación" },
          { key: "d", label: "Fecha", render: (r) => fmtDateTime(r.decided_at) },
          { key: "n", label: "Resolución", render: (r) => r.note ?? "—" },
        ]} />
      </Section>
      <FormDialog open={trOpen} onOpenChange={setTrOpen} title="Nueva transferencia" submitLabel="Registrar"
        onSubmit={async () => {
          if (!tr.player || !tr.to) return "Selecciona jugador y equipo destino";
          const late = t.roster_close && new Date(t.roster_close) < new Date();
          must(await sb().from("transfers").insert({ tournament_id: t.id, player_id: tr.player, from_team_id: tr.from, to_team_id: tr.to, restriction: late ? "Fuera de plazo" : "Antes de cierre ✓" }));
          reload();
        }}>
        <Field label="Equipo origen" required><Dropdown placeholder="Selecciona" value={teamsById[tr.from] ?? ""} onOptionSelect={(_, d) => setTr({ ...tr, from: d.optionValue!, player: "" })}>{approved.map((r) => <Option key={r.team_id} value={r.team_id}>{r.teams.name}</Option>)}</Dropdown></Field>
        <Field label="Jugador" required><Dropdown placeholder="Selecciona" disabled={!tr.from} value={((fromPlayers ?? []) as Player[]).find((p) => p.id === tr.player)?.last_name ?? ""} onOptionSelect={(_, d) => setTr({ ...tr, player: d.optionValue! })}>{((fromPlayers ?? []) as Player[]).map((p) => <Option key={p.id} value={p.id}>{`${p.first_name} ${p.last_name}`}</Option>)}</Dropdown></Field>
        <Field label="Equipo destino" required><Dropdown placeholder="Selecciona" value={teamsById[tr.to] ?? ""} onOptionSelect={(_, d) => setTr({ ...tr, to: d.optionValue! })}>{approved.filter((r) => r.team_id !== tr.from).map((r) => <Option key={r.team_id} value={r.team_id}>{r.teams.name}</Option>)}</Dropdown></Field>
      </FormDialog>
      <FormDialog open={wdOpen} onOpenChange={setWdOpen} title="Retirar o descalificar equipo" submitLabel="Confirmar" danger
        onSubmit={async () => {
          const r = approved.find((x) => x.team_id === wd.team);
          if (!r || !wd.basis) return "Selecciona el equipo y registra el fundamento";
          const [h, a] = t.walkover_score.split("-").map(Number);
          const { data: pend } = await sb().from("matches").select("id, home_team_id, away_team_id").eq("tournament_id", t.id).in("status", ["programado", "aplazado", "suspendido"]).or(`home_team_id.eq.${wd.team},away_team_id.eq.${wd.team}`);
          for (const m of pend ?? []) {
            const absentHome = m.home_team_id === wd.team;
            await sb().from("matches").update({ status: "walkover", walkover_absent_team_id: wd.team, home_score: absentHome ? a : h, away_score: absentHome ? h : a }).eq("id", m.id);
          }
          if (wd.annul) {
            const { data: prev } = await sb().from("matches").select("id").eq("tournament_id", t.id).in("status", ["validado"]).or(`home_team_id.eq.${wd.team},away_team_id.eq.${wd.team}`);
            for (const m of prev ?? []) await sb().from("matches").update({ status: "suspendido", observations: "Resultado anulado por descalificación" }).eq("id", m.id);
          }
          must(await sb().from("registrations").update({ status: wd.type, note: wd.basis, decided_at: new Date().toISOString() }).eq("id", r.id));
          notify(`${(pend ?? []).length} partidos pendientes resueltos por walkover`); reloadRegs();
        }}>
        <Field label="Equipo" required><Dropdown placeholder="Selecciona" value={teamsById[wd.team] ?? ""} onOptionSelect={(_, d) => setWd({ ...wd, team: d.optionValue! })}>{approved.map((r) => <Option key={r.team_id} value={r.team_id}>{r.teams.name}</Option>)}</Dropdown></Field>
        <RadioGroup layout="horizontal" value={wd.type} onChange={(_, d) => setWd({ ...wd, type: d.value })}><Radio value="retirada" label="Retiro voluntario" /><Radio value="descalificada" label="Descalificación" /></RadioGroup>
        <Field label="Fundamento / resolución" required><Textarea value={wd.basis} onChange={(_, d) => setWd({ ...wd, basis: d.value })} placeholder="Art. 34 · Alineación indebida reiterada" /></Field>
        <Text>Partidos pendientes: walkover {t.walkover_score} a favor del rival</Text>
        <Checkbox checked={wd.annul} onChange={(_, d) => setWd({ ...wd, annul: !!d.checked })} label="Anular resultados previos (afecta la tabla)" />
        <Info intent="warning">Se recalcularán tabla y estadísticas. Si la fase eliminatoria ya inició, no se regenerará automáticamente (RN-07).</Info>
      </FormDialog>
    </Stack>
  );
}
