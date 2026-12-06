/* Tipos mínimos de las tablas principales */
export type Org = { id: string; name: string; slug: string; ruc: string | null; plan_id: string; status: string; primary_color: string; secondary_color: string; logo_url: string | null; renews_at: string | null; created_at: string };
export type Membership = { id: string; org_id: string; user_id: string | null; email: string; display_name: string | null; role: string; scope_type: string; scope_id: string | null; scope_label: string | null; status: string; referee_category: string | null; organizations?: Org };
export type Tournament = {
  id: string; org_id: string; name: string; season: number; timezone: string; start_date: string | null; end_date: string | null; currency: string; description: string | null;
  modality: string; status: string; config: Record<string, unknown>; points_win: number; points_draw: number; points_loss: number; walkover_score: string; tiebreakers: string[];
  reg_open: string | null; reg_close: string | null; roster_close: string | null; allow_exceptions: boolean; requirements: string[]; champion_team_id: string | null; published_at: string | null;
  organizations?: Pick<Org, "name" | "slug" | "primary_color" | "logo_url">;
};
export type Category = { id: string; tournament_id: string; name: string; criterion: string; born_from: string | null; born_to: string | null; gender: string | null; slots: number; requires_authorization: boolean; waitlist: boolean; waitlist_max: number | null; fee: number; fee_deadline: string | null; documents: string | null };
export type Team = { id: string; org_id: string | null; name: string; delegate_id: string | null; contact_name: string | null; phone: string | null; email: string | null; uniform: string | null; district: string | null; club: string | null; logo_url: string | null };
export type Player = { id: string; team_id: string; user_id: string | null; doc_type: string; doc_number: string; first_name: string; last_name: string; birth_date: string | null; number: number | null; position: string | null; guardian_name: string | null; guardian_doc: string | null; docs: Record<string, string>; docs_status: string; eligibility: string; active: boolean };
export type Registration = { id: string; code: string; tournament_id: string; category_id: string | null; team_id: string; status: string; note: string | null; fee_amount: number; fee_status: string; payment_method: string | null; payment_ref: string | null; history: { at: string; text: string }[]; submitted_at: string; decided_at: string | null; teams?: Team; categories?: Category; tournaments?: Tournament };
export type Venue = { id: string; org_id: string; name: string; address: string | null; fields: number; capacity: number };
export type Phase = { id: string; tournament_id: string; ord: number; name: string; format: string; legs: number; groups_count: number; advance_per_group: number; extra_time: boolean; penalties: boolean; status: string };
export type Match = {
  id: string; tournament_id: string; phase_id: string | null; code: string; group_name: string | null; round: number; bracket_slot: number | null;
  home_team_id: string | null; away_team_id: string | null; scheduled_at: string | null; venue_id: string | null; field: string | null;
  referee_user_id: string | null; referee_name: string | null; status: string; home_score: number | null; away_score: number | null; home_pens: number | null; away_pens: number | null;
  period: string | null; clock_started_at: string | null; clock_offset_sec: number; observations: string | null; published: boolean; walkover_absent_team_id: string | null; validated_at: string | null;
  history: { at: string; text: string }[];
  home?: { id: string; name: string } | null; away?: { id: string; name: string } | null; venues?: { name: string } | null; phases?: { name: string; format: string; penalties: boolean; extra_time: boolean } | null;
};
export type MatchEvent = { id: string; match_id: string; team_id: string | null; player_id: string | null; assist_player_id: string | null; player_out_id: string | null; type: string; minute: number; period: string | null; note: string | null; created_at: string };
export type Standing = { tournament_id: string; phase_id: string; group_name: string; team_id: string; team_name: string; pj: number; pg: number; pe: number; pp: number; gf: number; gc: number; dg: number; pts: number };
