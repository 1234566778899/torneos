"use client";

import { Avatar, Card, Text, tokens } from "@fluentui/react-components";
import { useApp } from "@/components/AppContext";
import { DataTable, Grid, Info, Kpi, PageHeader, Row, Section, Stack } from "@/components/ui";
import { sb, useQuery } from "@/lib/hooks";

type Stat = { tournament_id: string; player_id: string; team_name: string; pj: number; goals: number; assists: number; yellows: number; reds: number };

export default function Historial() {
  const app = useApp();
  const { data: mine } = useQuery(() => sb().from("players").select("*, teams(name)").eq("user_id", app.userId), [app.userId]);
  const players = (mine ?? []) as { id: string; first_name: string; last_name: string; number: number | null; position: string | null; teams: { name: string } }[];
  const ids = players.map((p) => p.id);
  const { data } = useQuery(async () => ids.length ? sb().from("player_stats").select("*, tournaments:tournament_id(name, season)").in("player_id", ids) : null, [ids.join()]);
  const rows = (data ?? []) as (Stat & { tournaments: { name: string; season: number } })[];
  const sum = (k: keyof Stat) => rows.reduce((a, r) => a + Number(r[k] ?? 0), 0);
  const p = players[0];
  return (
    <>
      <PageHeader crumbs="Mi perfil / Historial" title="Mi historial deportivo" />
      {!players.length ? <Info>Tu cuenta aún no está vinculada a una ficha de jugador. Pide a tu delegado que te vincule (usa el mismo correo de tu cuenta).</Info> : (
        <Stack>
          <Card style={{ padding: 16 }}>
            <Row gap={16}><Avatar name={`${p.first_name} ${p.last_name}`} size={56} color="colorful" />
              <div><Text size={500} weight="semibold" block>{p.first_name} {p.last_name}</Text><Text style={{ color: tokens.colorNeutralForeground3 }}>{p.position ?? "—"} · {p.teams?.name} · #{p.number ?? "—"}</Text></div></Row>
          </Card>
          <Grid><Kpi label="Partidos" value={sum("pj")} /><Kpi label="Goles" value={sum("goals")} /><Kpi label="Asistencias" value={sum("assists")} /><Kpi label="Tarjetas" value={`${sum("yellows")} 🟨 ${sum("reds")} 🟥`} /></Grid>
          <Section>
            <DataTable rows={rows.map((r) => ({ ...r, id: r.tournament_id + r.player_id }))} empty="Sin partidos oficiales todavía." columns={[
              { key: "s", label: "Temporada", render: (r) => r.tournaments?.season }, { key: "t", label: "Torneo", render: (r) => r.tournaments?.name },
              { key: "team_name", label: "Equipo" }, { key: "pj", label: "PJ" }, { key: "goals", label: "G" }, { key: "assists", label: "A" }, { key: "yellows", label: "TA" }, { key: "reds", label: "TR" },
            ]} />
          </Section>
          <Info>Tu DNI, fecha de nacimiento y documentos nunca se muestran en el portal público.</Info>
        </Stack>
      )}
    </>
  );
}
