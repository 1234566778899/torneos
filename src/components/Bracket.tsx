"use client";

import { Caption1, Card, Text, tokens } from "@fluentui/react-components";
import { tieWinner } from "@/lib/fixture";
import { fmtShort } from "@/lib/format";
import type { Match, Phase } from "@/lib/types";

type M = Match & { home?: { id: string; name: string } | null; away?: { id: string; name: string } | null };

/** Cuadro de eliminación: columnas por fase, una tarjeta por llave (ida/vuelta agregadas). */
export function Bracket({ phases, matches }: { phases: Phase[]; matches: M[] }) {
  const ko = phases.filter((p) => ["eliminacion", "final"].includes(p.format));
  if (!ko.length) return <Text>No hay fases eliminatorias configuradas.</Text>;
  const last = ko[ko.length - 1];
  const finalTie = matches.filter((m) => m.phase_id === last.id);
  const champion = finalTie.length ? tieWinner(finalTie) : null;
  const champName = champion ? (finalTie[0].home_team_id === champion ? finalTie[0].home?.name : finalTie[0].away?.name) : null;

  return (
    <div style={{ display: "flex", gap: 24, overflowX: "auto", paddingBottom: 8 }}>
      {ko.map((p) => {
        const ms = matches.filter((m) => m.phase_id === p.id);
        const slots = [...new Set(ms.map((m) => m.bracket_slot ?? 0))].sort((a, b) => a - b);
        return (
          <div key={p.id} style={{ display: "flex", flexDirection: "column", justifyContent: "space-around", gap: 12, minWidth: 230 }}>
            <Caption1 style={{ letterSpacing: ".06em", color: tokens.colorNeutralForeground3, textTransform: "uppercase" }}>{p.name}</Caption1>
            {slots.map((slot) => {
              const legs = ms.filter((m) => (m.bracket_slot ?? 0) === slot);
              return <Tie key={slot} legs={legs} />;
            })}
            {!slots.length && <Text size={200}>Sin cruces generados</Text>}
          </div>
        );
      })}
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", minWidth: 180 }}>
        <Caption1 style={{ letterSpacing: ".06em", color: tokens.colorNeutralForeground3 }}>CAMPEÓN</Caption1>
        <Card style={{ padding: 14, background: champName ? "#FFF6D6" : undefined }}><Text weight="bold">{champName ? `🏆 ${champName}` : "Por definir"}</Text></Card>
      </div>
    </div>
  );
}

function Tie({ legs }: { legs: M[] }) {
  const first = legs[0];
  const A = first.home, B = first.away;
  let ga = 0, gb = 0, played = 0;
  for (const m of legs) {
    if (m.home_score == null) continue;
    played++;
    if (m.home_team_id === first.home_team_id) { ga += m.home_score ?? 0; gb += m.away_score ?? 0; } else { ga += m.away_score ?? 0; gb += m.home_score ?? 0; }
  }
  const w = tieWinner(legs);
  const last = legs[legs.length - 1];
  const pens = last.home_pens != null ? `Penales ${last.home_team_id === first.home_team_id ? `${last.home_pens}-${last.away_pens}` : `${last.away_pens}-${last.home_pens}`}` : null;
  const note = legs.some((m) => m.status === "aplazado") ? "Aplazado"
    : pens ?? (legs.length === 2 && played === 2 ? `Global ${ga}-${gb}` : legs.length === 2 && played === 1 ? `Vuelta: ${fmtShort(legs[1].scheduled_at)}` : played === 0 ? fmtShort(first.scheduled_at) : null);
  const row = (name: string | undefined, score: number, id: string | null) => (
    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: w && w === id ? 700 : 400 }}>
      <Text truncate wrap={false} style={{ maxWidth: 170 }}>{name ?? "Por definir"}</Text><Text>{played ? score : ""}</Text>
    </div>
  );
  return (
    <Card style={{ padding: "8px 12px", gap: 2 }}>
      {row(A?.name, ga, first.home_team_id)}
      {row(B?.name, gb, first.away_team_id)}
      {note && <Caption1 style={{ color: tokens.colorNeutralForeground3 }}>{note}</Caption1>}
    </Card>
  );
}
