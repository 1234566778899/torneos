"use client";

import { Button, Checkbox, Dropdown, Field, Input, Option, Text, tokens } from "@fluentui/react-components";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { NeedTournament } from "@/components/NeedTournament";
import { DataTable, FormDialog, Grid, Info, Kpi, PageHeader, RouteTabs, Row, Section, Stack, StatusBadge, useNotify } from "@/components/ui";
import { fmtDate, money } from "@/lib/format";
import { must, sb, useQuery } from "@/lib/hooks";
import type { Registration, Team, Tournament } from "@/lib/types";

type Mov = { id: string; date: string; concept: string; type: string; category: string; amount: number; status: string; receipt: string | null };

export default function Page() { return <Suspense><Finanzas /></Suspense>; }

function Finanzas() {
  const params = useSearchParams();
  const [tab, setTab] = useState(params.get("tab") ?? "balance");
  return (
    <NeedTournament title="Finanzas">
      {(t) => (
        <>
          <PageHeader crumbs={`${t.name} / Finanzas`} title="Finanzas" />
          <RouteTabs value={tab} onChange={setTab} tabs={[{ value: "balance", label: "Balance" }, { value: "cuotas", label: "Cuotas de inscripción" }, { value: "gastos", label: "Gastos y premios" }]} />
          {tab === "balance" && <Balance t={t} />}
          {tab === "cuotas" && <Cuotas t={t} />}
          {tab === "gastos" && <Gastos t={t} />}
        </>
      )}
    </NeedTournament>
  );
}

function useMovs(t: Tournament) {
  return useQuery(() => sb().from("finance_movements").select("*").eq("tournament_id", t.id).order("date", { ascending: false }).order("created_at", { ascending: false }), [t.id]);
}

function Balance({ t }: { t: Tournament }) {
  const { data } = useMovs(t);
  const movs = (data ?? []) as Mov[];
  const [type, setType] = useState("todos");
  const [st, setSt] = useState("todos");
  const conf = movs.filter((m) => m.status === "confirmado");
  const inc = conf.filter((m) => m.type === "ingreso").reduce((a, m) => a + Number(m.amount), 0);
  const exp = conf.filter((m) => m.type === "egreso").reduce((a, m) => a + Number(m.amount), 0);
  const pend = movs.filter((m) => m.status !== "confirmado").reduce((a, m) => a + Number(m.amount), 0);
  const months = useMemo(() => {
    const g: Record<string, { i: number; e: number }> = {};
    for (const m of conf) { const k = m.date.slice(0, 7); g[k] ??= { i: 0, e: 0 }; g[k][m.type === "ingreso" ? "i" : "e"] += Number(m.amount); }
    return Object.entries(g).sort();
  }, [conf]);
  const max = Math.max(1, ...months.flatMap(([, v]) => [v.i, v.e]));
  const byCat = useMemo(() => {
    const g: Record<string, number> = {};
    for (const m of conf.filter((x) => x.type === "egreso")) g[m.category] = (g[m.category] ?? 0) + Number(m.amount);
    return Object.entries(g).sort((a, b) => b[1] - a[1]);
  }, [conf]);
  const rows = movs.filter((m) => (type === "todos" || m.type === type) && (st === "todos" || m.status === st));
  const exportCsv = () => {
    const csv = ["Fecha,Concepto,Tipo,Categoría,Importe,Estado", ...rows.map((m) => [m.date, `"${m.concept}"`, m.type, m.category, m.amount, m.status].join(","))].join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv" })); a.download = "movimientos.csv"; a.click();
  };
  return (
    <Stack>
      <Grid>
        <Kpi label="Ingresos confirmados" value={money(inc)} hint="inscripciones + entradas" />
        <Kpi label="Egresos confirmados" value={money(exp)} hint="canchas, arbitraje, operación" />
        <Kpi label="Saldo" value={money(inc - exp)} hint="solo movimientos confirmados" color={inc - exp >= 0 ? tokens.colorPaletteGreenForeground1 : tokens.colorPaletteRedForeground1} />
        <Kpi label="Por confirmar" value={money(pend)} hint="no suma al saldo" />
      </Grid>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(260px,1fr)", gap: 16 }}>
        <Section title="Ingresos vs egresos por mes">
          <div style={{ display: "flex", alignItems: "flex-end", gap: 14, height: 160 }}>
            {months.map(([k, v]) => (
              <div key={k} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4, height: "100%", justifyContent: "flex-end" }}>
                <div style={{ display: "flex", gap: 3, alignItems: "flex-end", height: "100%" }}>
                  <div title={money(v.i)} style={{ width: 14, height: `${(v.i / max) * 100}%`, background: tokens.colorBrandBackground, borderRadius: 3 }} />
                  <div title={money(v.e)} style={{ width: 14, height: `${(v.e / max) * 100}%`, background: tokens.colorPaletteMarigoldBackground3, borderRadius: 3 }} />
                </div>
                <Text size={100}>{k.slice(5)}/{k.slice(2, 4)}</Text>
              </div>
            ))}
            {!months.length && <Text size={200}>Sin movimientos confirmados.</Text>}
          </div>
          <Row gap={16}><Text size={200}>■ <span style={{ color: tokens.colorBrandForeground1 }}>Ingresos</span></Text><Text size={200}>■ <span style={{ color: tokens.colorPaletteMarigoldForeground2 }}>Egresos</span></Text></Row>
        </Section>
        <Section title="Distribución de egresos">
          {byCat.map(([c, v]) => (
            <div key={c}>
              <Row justify="space-between"><Text size={200}>{c}</Text><Text size={200}>{money(v)}</Text></Row>
              <div style={{ height: 6, background: tokens.colorNeutralBackground3, borderRadius: 3 }}><div style={{ width: `${(v / Math.max(1, exp)) * 100}%`, height: 6, background: tokens.colorPaletteMarigoldBackground3, borderRadius: 3 }} /></div>
            </div>
          ))}
          {!byCat.length && <Text size={200}>Sin egresos.</Text>}
        </Section>
      </div>
      <Section title="Movimientos" actions={<Button onClick={exportCsv}>Exportar movimientos</Button>}>
        <Row>
          <Dropdown value={`Tipo: ${type}`} onOptionSelect={(_, d) => setType(d.optionValue!)}>{["todos", "ingreso", "egreso"].map((x) => <Option key={x}>{x}</Option>)}</Dropdown>
          <Dropdown value={`Estado: ${st}`} onOptionSelect={(_, d) => setSt(d.optionValue!)}>{["todos", "confirmado", "pendiente", "por_confirmar"].map((x) => <Option key={x}>{x}</Option>)}</Dropdown>
        </Row>
        <DataTable<Mov> rows={data ? rows : null} empty="Sin movimientos." columns={[
          { key: "d", label: "Fecha", render: (m) => fmtDate(m.date) }, { key: "concept", label: "Concepto" },
          { key: "t", label: "Tipo", render: (m) => m.type === "ingreso" ? "Ingreso" : "Egreso" }, { key: "category", label: "Categoría" },
          { key: "a", label: "Importe", render: (m) => <span style={{ color: m.type === "egreso" ? tokens.colorPaletteRedForeground1 : undefined }}>{m.type === "egreso" ? "− " : ""}{money(m.amount)}</span> },
          { key: "s", label: "Estado", render: (m) => <StatusBadge status={m.status} /> },
        ]} />
      </Section>
    </Stack>
  );
}

type Reg = Registration & { teams: Team; categories: { name: string; fee_deadline: string | null } | null };

function Cuotas({ t }: { t: Tournament }) {
  const notify = useNotify();
  const { data, reload } = useQuery(() => sb().from("registrations").select("*, teams(*), categories(name, fee_deadline)").eq("tournament_id", t.id).in("status", ["pendiente", "observada", "aprobada", "espera"]).order("submitted_at"), [t.id]);
  const regs = (data ?? []) as Reg[];
  const [conf, setConf] = useState<Reg | null>(null);
  const [f, setF] = useState({ method: "Transferencia BCP", ref: "", date: new Date().toISOString().slice(0, 10), amount: 0 });
  const status = (r: Reg) => r.fee_status === "pendiente" && r.categories?.fee_deadline && r.categories.fee_deadline < new Date().toISOString().slice(0, 10) ? "vencido" : r.fee_status;
  const remind = async (r: Reg) => {
    if (r.teams.delegate_id) await sb().rpc("notify_user", { p_user: r.teams.delegate_id, p_title: "Cuota de inscripción pendiente", p_body: `${r.code}: ${money(r.fee_amount)} · fecha límite ${fmtDate(r.categories?.fee_deadline)}`, p_link: `/equipos/${r.team_id}` });
    notify("Recordatorio enviado");
  };
  return (
    <Stack>
      <Info>El estado «Pagado» exige confirmación del proveedor o de un usuario autorizado (organizador o tesorero). Queda auditado.</Info>
      <Section>
        <DataTable<Reg> rows={data ? regs : null} empty="Sin inscripciones." columns={[
          { key: "t", label: "Equipo", render: (r) => <strong>{r.teams?.name}</strong> }, { key: "c", label: "Categoría", render: (r) => r.categories?.name ?? "—" },
          { key: "a", label: "Importe", render: (r) => money(r.fee_amount) }, { key: "d", label: "Fecha límite", render: (r) => fmtDate(r.categories?.fee_deadline) },
          { key: "m", label: "Medio", render: (r) => r.payment_method ?? "—" }, { key: "ref", label: "Comprobante", render: (r) => r.payment_ref ?? "—" },
          { key: "s", label: "Estado", render: (r) => <StatusBadge status={status(r)} /> },
          { key: "x", label: "", render: (r) => r.fee_status === "pagado" ? null : status(r) === "vencido" ? <Button size="small" onClick={() => remind(r)}>Recordar</Button>
            : <Button size="small" appearance="primary" onClick={() => { setConf(r); setF({ ...f, amount: Number(r.fee_amount), ref: r.payment_ref ?? "", method: r.payment_method ?? "Transferencia BCP" }); }}>{r.fee_status === "por_confirmar" ? "Confirmar" : "Registrar pago"}</Button> },
        ]} />
      </Section>
      {conf && (
        <FormDialog open title="Confirmar pago de inscripción" onOpenChange={(o) => !o && setConf(null)} submitLabel="Confirmar pago"
          secondary={conf.fee_status === "por_confirmar" && <Button onClick={async () => { await sb().from("registrations").update({ fee_status: "pendiente" }).eq("id", conf.id); setConf(null); reload(); }}>Rechazar</Button>}
          onSubmit={async () => {
            if (!f.ref) return "Ingresa el número de operación o recibo";
            must(await sb().from("registrations").update({ fee_status: "pagado", payment_method: f.method, payment_ref: f.ref }).eq("id", conf.id));
            must(await sb().from("finance_movements").insert({ org_id: t.org_id, tournament_id: t.id, date: f.date, concept: `Cuota inscripción · ${conf.teams.name}`, type: "ingreso", category: "Inscripciones", amount: f.amount, status: "confirmado", receipt: f.ref }));
            notify("Pago confirmado"); reload();
          }}>
          <Text weight="semibold">{conf.teams.name} · Cuota {conf.categories?.name} · {money(conf.fee_amount)}</Text>
          <Field label="Medio"><Dropdown value={f.method} onOptionSelect={(_, d) => setF({ ...f, method: d.optionValue! })}>{["Transferencia BCP", "Transferencia Interbank", "Yape / Plin", "Efectivo", "Pasarela en línea"].map((x) => <Option key={x}>{x}</Option>)}</Dropdown></Field>
          <Row><Field label="N.º operación" required><Input value={f.ref} onChange={(_, d) => setF({ ...f, ref: d.value })} /></Field>
            <Field label="Fecha de pago"><Input type="date" value={f.date} onChange={(_, d) => setF({ ...f, date: d.value })} /></Field>
            <Field label="Importe recibido"><Input type="number" value={String(f.amount)} onChange={(_, d) => setF({ ...f, amount: Number(d.value) })} /></Field></Row>
          <Info>Solo usuarios con permiso de tesorería pueden confirmar. Quedará auditado.</Info>
        </FormDialog>
      )}
    </Stack>
  );
}

type Prize = { id: string; name: string; beneficiary: string | null; value: string | null; delivered: boolean };

function Gastos({ t }: { t: Tournament }) {
  const notify = useNotify();
  const { data, reload } = useMovs(t);
  const { data: pz, reload: reloadPz } = useQuery(() => sb().from("prizes").select("*").eq("tournament_id", t.id).order("created_at"), [t.id]);
  const [g, setG] = useState({ concept: "Arbitraje", detail: "", amount: 0, date: new Date().toISOString().slice(0, 10), receipt: "", confirmed: true });
  const [pOpen, setPOpen] = useState(false);
  const [p, setP] = useState({ name: "", beneficiary: "", value: "", money: 0 });
  const expenses = ((data ?? []) as Mov[]).filter((m) => m.type === "egreso");
  const addExpense = async () => {
    if (!g.amount) return notify("Ingresa el importe", "warning");
    const { error } = await sb().from("finance_movements").insert({ org_id: t.org_id, tournament_id: t.id, date: g.date, concept: `${g.concept}${g.detail ? " · " + g.detail : ""}`, type: "egreso", category: g.concept, amount: g.amount, status: g.confirmed ? "confirmado" : "pendiente", receipt: g.receipt || null });
    if (error) return notify(error.message, "error");
    notify("Gasto registrado"); setG({ ...g, detail: "", amount: 0, receipt: "" }); reload();
  };
  const deliver = async (x: Prize) => {
    await sb().from("prizes").update({ delivered: !x.delivered }).eq("id", x.id);
    const amt = Number(String(x.value ?? "").replace(/[^\d.]/g, ""));
    if (!x.delivered && amt > 0) await sb().from("finance_movements").insert({ org_id: t.org_id, tournament_id: t.id, concept: `Premio ${x.name} · ${x.beneficiary}`, type: "egreso", category: "Premios", amount: amt, status: "confirmado" });
    reloadPz(); reload();
  };
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(380px,1fr))", gap: 16 }}>
      <Stack>
        <Section title="Gastos">
          <DataTable<Mov> rows={data ? expenses : null} empty="Sin gastos." columns={[
            { key: "d", label: "Fecha", render: (m) => fmtDate(m.date) }, { key: "concept", label: "Concepto" }, { key: "a", label: "Importe", render: (m) => money(m.amount) },
            { key: "s", label: "Estado", render: (m) => m.status === "confirmado" ? <StatusBadge status="confirmado" /> : <Button size="small" onClick={async () => { await sb().from("finance_movements").update({ status: "confirmado" }).eq("id", m.id); reload(); }}>Confirmar</Button> },
          ]} />
        </Section>
        <Section title="Nuevo gasto">
          <Row>
            <Field label="Concepto" required><Dropdown value={g.concept} onOptionSelect={(_, d) => setG({ ...g, concept: d.optionValue! })}>{["Arbitraje", "Canchas", "Operación y logística", "Implementos", "Seguridad", "Premios", "Otros"].map((x) => <Option key={x}>{x}</Option>)}</Dropdown></Field>
            <Field label="Detalle" style={{ flex: 1 }}><Input value={g.detail} onChange={(_, d) => setG({ ...g, detail: d.value })} placeholder="Cuartos de final (4 partidos)" /></Field>
          </Row>
          <Row>
            <Field label="Importe (PEN)" required><Input type="number" value={String(g.amount)} onChange={(_, d) => setG({ ...g, amount: Number(d.value) })} /></Field>
            <Field label="Fecha" required><Input type="date" value={g.date} onChange={(_, d) => setG({ ...g, date: d.value })} /></Field>
            <Field label="Comprobante"><Input value={g.receipt} onChange={(_, d) => setG({ ...g, receipt: d.value })} placeholder="F001-123" /></Field>
          </Row>
          <Row justify="space-between"><Checkbox checked={g.confirmed} onChange={(_, d) => setG({ ...g, confirmed: !!d.checked })} label="Pago confirmado" /><Button appearance="primary" onClick={addExpense}>Registrar gasto</Button></Row>
        </Section>
      </Stack>
      <Section title="Premios" actions={<Button appearance="primary" onClick={() => setPOpen(true)}>Registrar premio</Button>}>
        <DataTable<Prize> rows={pz as Prize[] | null} empty="Sin premios registrados." columns={[
          { key: "name", label: "Premio", render: (x) => <strong>{x.name}</strong> }, { key: "beneficiary", label: "Beneficiario" }, { key: "value", label: "Valor" },
          { key: "d", label: "Entrega", render: (x) => <Button size="small" appearance={x.delivered ? "subtle" : "primary"} onClick={() => deliver(x)}>{x.delivered ? "Entregado ✓" : "Marcar entregado"}</Button> },
        ]} />
      </Section>
      <FormDialog open={pOpen} onOpenChange={setPOpen} title="Registrar premio" submitLabel="Guardar"
        onSubmit={async () => { if (!p.name) return "Nombre obligatorio"; must(await sb().from("prizes").insert({ tournament_id: t.id, name: p.name, beneficiary: p.beneficiary, value: p.value })); reloadPz(); }}>
        <Field label="Premio" required><Input value={p.name} onChange={(_, d) => setP({ ...p, name: d.value })} placeholder="Goleador" /></Field>
        <Field label="Beneficiario"><Input value={p.beneficiary} onChange={(_, d) => setP({ ...p, beneficiary: d.value })} /></Field>
        <Field label="Valor" hint="Monto (S/ 3000) o descripción (Trofeo)"><Input value={p.value} onChange={(_, d) => setP({ ...p, value: d.value })} /></Field>
      </FormDialog>
    </div>
  );
}
