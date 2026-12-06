"use client";

import { Button, Card, Dropdown, Input, Option, Text, Title2, tokens } from "@fluentui/react-components";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppContext";
import { Grid, Info, Kpi, PageHeader, Row, Section, Stack } from "@/components/ui";
import { fmtTime } from "@/lib/format";
import { sb, useQuery } from "@/lib/hooks";
import { EVENT_SEL, type TEvent } from "@/lib/tickets";

type Result = { result: string; code?: string; sector?: string; holder?: string; used_at?: string; gate?: string; at: string };
const MSG: Record<string, [string, string]> = {
  ok: ["ACCESO PERMITIDO", "green"], usada: ["YA UTILIZADA", "red"], otra_puerta: ["NO CORRESPONDE A ESTE ACCESO", "red"],
  anulada: ["ENTRADA ANULADA", "red"], no_existe: ["CÓDIGO NO VÁLIDO", "red"], otro_evento: ["ENTRADA DE OTRO EVENTO", "red"], sin_permiso: ["SIN PERMISO", "red"],
};

declare global { interface Window { BarcodeDetector?: new (o: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> } } }

export default function Control() {
  const app = useApp();
  const ids = app.tournaments.map((t) => t.id);
  const { data } = useQuery(async () => ids.length ? sb().from("ticket_events").select(EVENT_SEL).in("tournament_id", ids).in("status", ["en_venta", "pausado", "finalizado"]).order("created_at", { ascending: false }) : null, [ids.join()]);
  const events = (data ?? []) as TEvent[];
  const [evId, setEvId] = useState("");
  const ev = events.find((e) => e.id === evId) ?? events[0];
  const { data: sectors } = useQuery(async () => ev ? sb().from("ticket_sectors").select("gate").eq("event_id", ev.id) : null, [ev?.id]);
  const gates = [...new Set(((sectors ?? []) as { gate: string | null }[]).map((s) => s.gate).filter(Boolean))] as string[];
  const [gate, setGate] = useState<string>("");
  const [code, setCode] = useState("");
  const [log, setLog] = useState<Result[]>([]);
  const [stats, setStats] = useState({ ok: 0, ko: 0 });
  const [cam, setCam] = useState(false);
  const [noDetector, setNoDetector] = useState(false);
  useEffect(() => setNoDetector(!window.BarcodeDetector), []);
  const videoRef = useRef<HTMLVideoElement>(null);
  const busy = useRef(false);
  const last = useRef<{ c: string; t: number }>({ c: "", t: 0 });

  const check = async (raw: string) => {
    if (!ev || !raw.trim() || busy.current) return;
    if (last.current.c === raw && Date.now() - last.current.t < 3000) return;
    last.current = { c: raw, t: Date.now() };
    busy.current = true;
    const { data: r, error } = await sb().rpc("validate_ticket", { p_code: raw, p_event: ev.id, p_gate: gate || null });
    busy.current = false;
    const res: Result = error ? { result: "no_existe", code: raw, at: new Date().toISOString() } : { ...(r as Result), at: new Date().toISOString() };
    setLog((l) => [res, ...l].slice(0, 12));
    setStats((s) => res.result === "ok" ? { ...s, ok: s.ok + 1 } : { ...s, ko: s.ko + 1 });
    setCode("");
    if (navigator.vibrate) navigator.vibrate(res.result === "ok" ? 80 : [80, 60, 80]);
  };

  useEffect(() => {
    if (!cam) return;
    let stream: MediaStream | null = null; let stop = false;
    (async () => {
      if (!window.BarcodeDetector) return;
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
      const det = new window.BarcodeDetector({ formats: ["qr_code"] });
      const loop = async () => {
        if (stop || !videoRef.current) return;
        try { const codes = await det.detect(videoRef.current); if (codes[0]) await check(codes[0].rawValue); } catch { /* frame */ }
        setTimeout(loop, 350);
      };
      loop();
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [cam, ev?.id, gate]); // eslint-disable-line

  const head = log[0];
  return (
    <>
      <PageHeader crumbs={`${ev?.matches?.code ?? ""} · ${ev?.matches?.venues?.name ?? ""} · ${gate || "Todas las puertas"}`} title="Control de acceso" />
      {!events.length ? <Info>No hay eventos con venta habilitada en tus torneos.</Info> : (
        <Stack>
          <Row>
            <Dropdown value={ev?.name ?? ""} onOptionSelect={(_, d) => setEvId(d.optionValue!)}>{events.map((e) => <Option key={e.id} value={e.id}>{e.name}</Option>)}</Dropdown>
            <Dropdown value={gate || "Todas las puertas"} onOptionSelect={(_, d) => setGate(d.optionValue!)}><Option value="">Todas las puertas</Option>{gates.map((g) => <Option key={g}>{g}</Option>)}</Dropdown>
          </Row>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(300px,1fr))", gap: 16 }}>
            <Section title="Escáner" subtitle="Apunta al código QR">
              {cam ? <video ref={videoRef} muted playsInline style={{ width: "100%", borderRadius: 8, background: "#000", aspectRatio: "4/3" }} />
                : <Button appearance="primary" size="large" onClick={() => setCam(true)}>Activar cámara</Button>}
              {cam && <Button onClick={() => setCam(false)}>Detener cámara</Button>}
              {noDetector && <Text size={200}>Este navegador no soporta lectura de QR por cámara: usa un lector USB o el ingreso manual.</Text>}
              <form onSubmit={(e) => { e.preventDefault(); check(code); }}>
                <Row><Input value={code} onChange={(_, d) => setCode(d.value)} placeholder="Ingreso manual por código (OCC-000812)" style={{ flex: 1 }} autoFocus /><Button type="submit">Validar</Button></Row>
              </form>
            </Section>
            <Stack>
              {head && (
                <Card style={{ padding: 20, background: MSG[head.result]?.[1] === "green" ? tokens.colorPaletteGreenBackground2 : tokens.colorPaletteRedBackground2 }}>
                  <Title2>{head.result === "ok" ? "✓" : "✕"} {MSG[head.result]?.[0] ?? head.result}</Title2>
                  <Text size={500}>{head.code} · {head.sector ?? ""} {head.holder ? `· ${head.holder}` : ""}</Text>
                  {head.result === "ok" && <Text>Ingreso registrado {fmtTime(head.at)}</Text>}
                  {head.result === "usada" && <Text>Primer ingreso: {fmtTime(head.used_at)} · {head.gate ?? ""}</Text>}
                  {head.result === "otra_puerta" && <Text>Dirigir a {head.gate}</Text>}
                </Card>
              )}
              <Grid min={140}><Kpi label="Aceptados (sesión)" value={stats.ok} /><Kpi label="Rechazos (sesión)" value={stats.ko} /></Grid>
              <Section title="Últimas lecturas">
                {log.slice(1).map((r, i) => <Text key={i} size={200}>{fmtTime(r.at)} · {r.code} · {MSG[r.result]?.[0]}</Text>)}
              </Section>
            </Stack>
          </div>
          <Info>Dos lecturas simultáneas del mismo QR solo registran un ingreso.</Info>
        </Stack>
      )}
    </>
  );
}
