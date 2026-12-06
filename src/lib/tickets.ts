import type { Match } from "./types";

export type TEvent = { id: string; tournament_id: string; match_id: string | null; name: string; sale_start: string | null; sale_end: string | null; capacity: number; hold_minutes: number; max_per_order: number; service_fee: number; status: string; cancel_message: string | null;
  matches: (Match & { venues: { name: string } | null }) | null };
export type Avail = { sector_id: string; event_id: string; name: string; price: number; quota: number; gate: string | null; prefix: string; sold: number; courtesy: number; reserved: number; available: number };
export const EVENT_SEL = "*, matches(code, scheduled_at, venue_id, home:home_team_id(name), away:away_team_id(name), venues(name, capacity))";
