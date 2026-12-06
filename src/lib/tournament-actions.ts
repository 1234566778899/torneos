import { sb } from "./hooks";
import type { Tournament } from "./types";

/** Duplica configuración, categorías y reglamento (nunca resultados). La copia inicia como Borrador. */
export async function duplicateTournament(t: Tournament) {
  const s = sb();
  const { id: _id, status: _s, published_at: _p, champion_team_id: _c, organizations: _o, ...rest } = t as Tournament & Record<string, unknown>;
  void _id; void _s; void _p; void _c; void _o;
  const { data: copy, error } = await s.from("tournaments").insert({ ...rest, name: `${t.name} (copia)`, status: "borrador", created_at: undefined }).select().single();
  if (error) throw new Error(error.message);
  const { data: cats } = await s.from("categories").select("*").eq("tournament_id", t.id);
  if (cats?.length) await s.from("categories").insert(cats.map(({ id: _i, created_at: _ca, ...c }: Record<string, unknown>) => { void _i; void _ca; return { ...c, tournament_id: copy.id }; }));
  const { data: reg } = await s.from("regulations").select("*").eq("tournament_id", t.id).eq("status", "vigente").maybeSingle();
  if (reg) await s.from("regulations").insert({ tournament_id: copy.id, version: 1, content: reg.content, changes: "Copiado de " + t.name });
  const { data: rules } = await s.from("discipline_rules").select("*").eq("tournament_id", t.id);
  if (rules?.length) await s.from("discipline_rules").insert(rules.map(({ id: _i, created_at: _ca, ...r }: Record<string, unknown>) => { void _i; void _ca; return { ...r, tournament_id: copy.id }; }));
  return copy as Tournament;
}

export const DEFAULT_RULES = [
  { condition: "Acumula 4 amarillas", consequence: "Alerta al delegado", scope: "Torneo", yellow_threshold: 4, suspension_matches: 0 },
  { condition: "Acumula 5 amarillas", consequence: "Suspensión 1 fecha", scope: "Torneo", yellow_threshold: 5, suspension_matches: 1 },
  { condition: "Doble amarilla en un partido", consequence: "Suspensión 1 fecha", scope: "Partido", yellow_threshold: null, suspension_matches: 1 },
  { condition: "Roja directa", consequence: "Suspensión 2 fechas (revisable)", scope: "Partido", yellow_threshold: null, suspension_matches: 2 },
];

export const DEFAULT_REGULATION = `Capítulo I · Disposiciones generales
Art. 1. El presente reglamento rige el torneo. Las reglas de avance y desempate se publican antes de competir y no se modifican sin resolución auditada.

Capítulo II · Inscripción y elegibilidad de jugadores
Art. 6. Solo pueden ser alineados jugadores inscritos, habilitados y sin sanciones vigentes.

Capítulo III · Sistema de competencia y desempates
Art. 11. La clasificación se determina por puntos y, en caso de igualdad, por los criterios de desempate publicados.

Capítulo IV · Disciplina y sanciones
Art. 16. La acumulación de 5 amarillas implica 1 fecha de suspensión. La roja directa implica 2 fechas, revisables.

Capítulo V · Reclamaciones y apelaciones
Art. 21. Las reclamaciones se presentan dentro de las 48 h del fin del partido. La apelación procede dentro de las 72 h de notificada la resolución. La incomparecencia se sanciona con walkover.`;
