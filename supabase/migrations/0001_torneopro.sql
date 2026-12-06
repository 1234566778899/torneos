-- =====================================================================
-- TorneoPro · esquema inicial
-- Gestión de torneos de fútbol: organizaciones, torneos, inscripciones,
-- fixture, partidos, clasificación, disciplina, entradas y finanzas.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Perfiles y planes
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  phone text,
  doc_type text default 'DNI',
  doc_number text,
  birth_date date,
  locale text default 'es-PE',
  timezone text default 'America/Lima',
  notify_prefs jsonb not null default '{"partidos":true,"inscripciones":true,"push_resultados":false}',
  is_platform_admin boolean not null default false,
  avatar_url text,
  created_at timestamptz not null default now()
);

create table if not exists public.plans (
  id text primary key,
  name text not null,
  price numeric(10,2) not null default 0,
  max_tournaments int,           -- null = ilimitado
  max_teams int,
  ticket_fee_pct numeric(5,2),   -- null = sin venta de entradas
  custom_brand boolean not null default false,
  sort int not null default 0
);

insert into public.plans (id, name, price, max_tournaments, max_teams, ticket_fee_pct, custom_brand, sort) values
  ('gratuito', 'Gratuito', 0, 1, 16, null, false, 1),
  ('basico', 'Básico', 149, 3, 64, 5, false, 2),
  ('pro', 'Pro', 399, null, null, 3, true, 3)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- Organizaciones y permisos
-- ---------------------------------------------------------------------
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  ruc text,
  plan_id text not null default 'gratuito' references public.plans(id),
  status text not null default 'activa' check (status in ('activa','suspendida')),
  suspend_reason text,
  primary_color text default '#1F3A5F',
  secondary_color text default '#F2C94C',
  logo_url text,
  renews_at date default (current_date + 30),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.memberships (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid references auth.users(id) on delete cascade,
  email text not null,
  display_name text,
  role text not null check (role in ('organizador','arbitro','delegado','controlador','tesorero')),
  scope_type text not null default 'org' check (scope_type in ('org','torneo','equipo','recurso')),
  scope_id uuid,
  scope_label text,
  referee_category text,
  status text not null default 'invitado' check (status in ('activo','invitado','suspendido')),
  invited_at timestamptz not null default now(),
  expires_at timestamptz default (now() + interval '7 days'),
  created_at timestamptz not null default now()
);
create index if not exists memberships_user_idx on public.memberships(user_id);
create index if not exists memberships_org_idx on public.memberships(org_id);

create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  org_id uuid references public.organizations(id) on delete cascade,
  actor_id uuid,
  actor_name text,
  entity text not null,
  entity_id text,
  action text not null,
  change text,
  created_at timestamptz not null default now()
);
create index if not exists audit_org_idx on public.audit_log(org_id, created_at desc);

-- ---------------------------------------------------------------------
-- Funciones de permisos (security definer para evitar recursión RLS)
-- ---------------------------------------------------------------------
create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_platform_admin from profiles where id = auth.uid()), false)
$$;

create or replace function public.is_org_member(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or exists (
    select 1 from memberships m
    where m.org_id = p_org and m.user_id = auth.uid() and m.status = 'activo')
$$;

create or replace function public.has_org_role(p_org uuid, p_roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_platform_admin() or exists (
    select 1 from memberships m
    where m.org_id = p_org and m.user_id = auth.uid() and m.status = 'activo'
      and m.role = any(p_roles))
$$;

create or replace function public.is_org_admin(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_org_role(p_org, array['organizador'])
$$;

-- ---------------------------------------------------------------------
-- Torneos y reglamentos
-- ---------------------------------------------------------------------
create table if not exists public.tournaments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  season int not null default extract(year from now())::int,
  timezone text not null default 'America/Lima',
  start_date date,
  end_date date,
  currency text not null default 'PEN',
  description text,
  modality text not null default 'F11',
  status text not null default 'borrador'
    check (status in ('borrador','publicado','en_curso','finalizado','archivado','cancelado')),
  config jsonb not null default '{}'::jsonb,
  points_win int not null default 3,
  points_draw int not null default 1,
  points_loss int not null default 0,
  walkover_score text not null default '3-0',
  tiebreakers text[] not null default array['h2h_pts','dg','gf','h2h_dg','fair_play','sorteo'],
  reg_open timestamptz,
  reg_close timestamptz,
  roster_close timestamptz,
  allow_exceptions boolean not null default false,
  requirements text[] not null default array['Constancia de inscripción del club','DNI de cada jugador','Foto tamaño carné','Autorización del responsable (menores de 18)'],
  champion_team_id uuid,
  published_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists tournaments_org_idx on public.tournaments(org_id);

create or replace function public.tournament_org(p_tournament uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select org_id from tournaments where id = p_tournament
$$;

create or replace function public.tournament_is_public(p_tournament uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from tournaments where id = p_tournament
    and status in ('publicado','en_curso','finalizado'))
$$;

create or replace function public.can_read_tournament(p_tournament uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.tournament_is_public(p_tournament) or public.is_org_member(public.tournament_org(p_tournament))
$$;

create or replace function public.can_admin_tournament(p_tournament uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_org_admin(public.tournament_org(p_tournament))
$$;

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  name text not null,
  criterion text not null default 'Edad',
  born_from date,
  born_to date,
  gender text,
  slots int not null default 16,
  requires_authorization boolean not null default false,
  waitlist boolean not null default true,
  waitlist_max int default 5,
  fee numeric(10,2) not null default 0,
  fee_deadline date,
  documents text default 'DNI',
  created_at timestamptz not null default now()
);

create table if not exists public.regulations (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  version int not null,
  content text not null default '',
  changes text,
  status text not null default 'vigente' check (status in ('vigente','reemplazada')),
  published_at timestamptz not null default now(),
  unique (tournament_id, version)
);

-- ---------------------------------------------------------------------
-- Equipos, jugadores e inscripciones
-- ---------------------------------------------------------------------
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations(id) on delete set null,
  name text not null,
  delegate_id uuid references auth.users(id) on delete set null,
  contact_name text,
  phone text,
  email text,
  uniform text,
  district text,
  club text,
  logo_url text,
  created_at timestamptz not null default now()
);

create or replace function public.is_team_delegate(p_team uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from teams where id = p_team and delegate_id = auth.uid())
$$;

create or replace function public.team_org(p_team uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select org_id from teams where id = p_team
$$;

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  doc_type text not null default 'DNI',
  doc_number text not null,
  first_name text not null,
  last_name text not null,
  birth_date date,
  number int,
  position text,
  guardian_name text,
  guardian_doc text,
  docs jsonb not null default '{}'::jsonb,
  docs_status text not null default 'faltan' check (docs_status in ('completos','faltan','revision')),
  eligibility text not null default 'pendiente' check (eligibility in ('elegible','pendiente','no_elegible','sancionado')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists players_team_idx on public.players(team_id);

create sequence if not exists public.registration_seq start 100;
create table if not exists public.registrations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('INS-' || lpad(nextval('public.registration_seq')::text, 4, '0')),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  category_id uuid references public.categories(id) on delete set null,
  team_id uuid not null references public.teams(id) on delete cascade,
  status text not null default 'pendiente'
    check (status in ('pendiente','observada','aprobada','rechazada','espera','retirada','descalificada')),
  note text,
  fee_amount numeric(10,2) not null default 0,
  fee_status text not null default 'pendiente' check (fee_status in ('pendiente','por_confirmar','pagado','vencido')),
  payment_method text,
  payment_ref text,
  history jsonb not null default '[]'::jsonb,
  submitted_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (tournament_id, team_id)
);

create table if not exists public.transfers (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  from_team_id uuid references public.teams(id),
  to_team_id uuid references public.teams(id),
  status text not null default 'pendiente' check (status in ('pendiente','autorizada','rechazada')),
  restriction text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Sedes, fases y partidos
-- ---------------------------------------------------------------------
create table if not exists public.venues (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  address text,
  fields int not null default 1,
  capacity int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.phases (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  ord int not null default 1,
  name text not null,
  format text not null default 'grupos' check (format in ('grupos','liga','eliminacion','final')),
  legs int not null default 1,
  groups_count int not null default 1,
  advance_per_group int not null default 2,
  extra_time boolean not null default false,
  penalties boolean not null default false,
  status text not null default 'programada' check (status in ('programada','en_curso','finalizada')),
  created_at timestamptz not null default now()
);

create table if not exists public.phase_teams (
  phase_id uuid not null references public.phases(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  group_name text not null default 'A',
  seed int,
  pot int,
  primary key (phase_id, team_id)
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  phase_id uuid references public.phases(id) on delete cascade,
  code text not null,
  group_name text,
  round int not null default 1,
  bracket_slot int,
  home_team_id uuid references public.teams(id),
  away_team_id uuid references public.teams(id),
  scheduled_at timestamptz,
  venue_id uuid references public.venues(id) on delete set null,
  field text,
  referee_user_id uuid references auth.users(id) on delete set null,
  referee_name text,
  status text not null default 'programado'
    check (status in ('programado','en_curso','finalizado','validado','aplazado','suspendido','walkover')),
  home_score int,
  away_score int,
  home_pens int,
  away_pens int,
  period text,
  clock_started_at timestamptz,
  clock_offset_sec int not null default 0,
  observations text,
  published boolean not null default true,
  walkover_absent_team_id uuid references public.teams(id),
  validated_at timestamptz,
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists matches_tournament_idx on public.matches(tournament_id, scheduled_at);

create table if not exists public.lineups (
  match_id uuid not null references public.matches(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  starter boolean not null default true,
  captain boolean not null default false,
  primary key (match_id, player_id)
);

create table if not exists public.lineup_submissions (
  match_id uuid not null references public.matches(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  formation text,
  coach text,
  status text not null default 'borrador' check (status in ('borrador','enviada')),
  submitted_at timestamptz,
  primary key (match_id, team_id)
);

create table if not exists public.match_events (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  team_id uuid references public.teams(id),
  player_id uuid references public.players(id) on delete set null,
  assist_player_id uuid references public.players(id) on delete set null,
  player_out_id uuid references public.players(id) on delete set null,
  type text not null check (type in ('gol','autogol','penal','amarilla','roja','sustitucion','incidencia')),
  minute int not null default 0,
  period text,
  note text,
  client_key text unique,           -- idempotencia: un doble clic no duplica el evento
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists events_match_idx on public.match_events(match_id, minute);

create or replace function public.match_tournament(p_match uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select tournament_id from matches where id = p_match
$$;

create or replace function public.is_match_referee(p_match uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from matches where id = p_match and referee_user_id = auth.uid())
$$;

-- ---------------------------------------------------------------------
-- Disciplina y reclamaciones
-- ---------------------------------------------------------------------
create table if not exists public.discipline_rules (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  condition text not null,
  consequence text not null,
  scope text not null default 'Torneo',
  yellow_threshold int,
  suspension_matches int,
  created_at timestamptz not null default now()
);

create table if not exists public.sanctions (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  player_id uuid references public.players(id) on delete cascade,
  team_id uuid references public.teams(id) on delete cascade,
  person_name text not null,
  origin text not null,
  type text not null default 'Suspensión por partidos',
  matches int not null default 1,
  served int not null default 0,
  fine numeric(10,2) not null default 0,
  from_date date default current_date,
  basis text,
  status text not null default 'vigente' check (status in ('vigente','alerta','cumplida')),
  created_at timestamptz not null default now()
);

create sequence if not exists public.claim_seq start 1;
create table if not exists public.claims (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('R-' || lpad(nextval('public.claim_seq')::text, 3, '0')),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  match_id uuid references public.matches(id) on delete set null,
  type text not null default 'reclamacion' check (type in ('reclamacion','apelacion')),
  parent_id uuid references public.claims(id),
  subject text not null,
  description text,
  filed_by uuid default auth.uid(),
  filed_by_team_id uuid references public.teams(id),
  against_team_id uuid references public.teams(id),
  status text not null default 'en_revision' check (status in ('en_revision','resuelta','rechazada','apelacion')),
  decision text,
  measure text,
  basis text,
  evidence jsonb not null default '[]'::jsonb,
  deadline timestamptz default (now() + interval '48 hours'),
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Entradas
-- ---------------------------------------------------------------------
create table if not exists public.ticket_events (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  match_id uuid references public.matches(id) on delete set null,
  name text not null,
  sale_start timestamptz,
  sale_end timestamptz,
  capacity int not null default 0,
  hold_minutes int not null default 10,
  max_per_order int not null default 6,
  service_fee numeric(10,2) not null default 1.50,
  status text not null default 'borrador' check (status in ('borrador','en_venta','pausado','cancelado','finalizado')),
  cancel_message text,
  created_at timestamptz not null default now()
);

create table if not exists public.ticket_sectors (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.ticket_events(id) on delete cascade,
  name text not null,
  prefix text not null default 'GEN',
  price numeric(10,2) not null default 0,
  quota int not null default 0,
  gate text,
  created_at timestamptz not null default now()
);

create sequence if not exists public.order_seq start 4000;
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('PED-' || extract(year from now())::int || '-' || lpad(nextval('public.order_seq')::text, 6, '0')),
  event_id uuid not null references public.ticket_events(id) on delete cascade,
  buyer_id uuid references auth.users(id) on delete set null,
  buyer_name text not null,
  buyer_email text not null,
  receipt_type text default 'Boleta',
  payment_method text,
  status text not null default 'confirmado' check (status in ('reservado','pendiente','confirmado','reembolsado','cortesia','expirado')),
  subtotal numeric(10,2) not null default 0,
  fee numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  refund_amount numeric(10,2),
  created_at timestamptz not null default now()
);

create sequence if not exists public.ticket_seq start 100;
create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  qr_token text not null unique default encode(gen_random_bytes(12), 'hex'),
  order_id uuid not null references public.orders(id) on delete cascade,
  event_id uuid not null references public.ticket_events(id) on delete cascade,
  sector_id uuid not null references public.ticket_sectors(id) on delete cascade,
  holder_name text,
  status text not null default 'valida' check (status in ('valida','usada','anulada')),
  used_at timestamptz,
  used_gate text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Finanzas
-- ---------------------------------------------------------------------
create table if not exists public.finance_movements (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  tournament_id uuid references public.tournaments(id) on delete cascade,
  date date not null default current_date,
  concept text not null,
  type text not null check (type in ('ingreso','egreso')),
  category text not null default 'Otros',
  amount numeric(12,2) not null,
  status text not null default 'confirmado' check (status in ('confirmado','pendiente','por_confirmar')),
  receipt text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create table if not exists public.prizes (
  id uuid primary key default gen_random_uuid(),
  tournament_id uuid not null references public.tournaments(id) on delete cascade,
  name text not null,
  beneficiary text,
  value text,
  delivered boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Comunicaciones, portal y soporte
-- ---------------------------------------------------------------------
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  tournament_id uuid references public.tournaments(id) on delete cascade,
  title text not null,
  body text not null default '',
  audience text[] not null default array['Público'],
  channels text[] not null default array['Portal'],
  status text not null default 'borrador' check (status in ('borrador','publicado')),
  published_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text,
  link text,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.follows (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  tournament_id uuid references public.tournaments(id) on delete cascade,
  team_id uuid references public.teams(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, tournament_id, team_id)
);

create sequence if not exists public.mod_seq start 80;
create table if not exists public.moderation_reports (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('MOD-' || lpad(nextval('public.mod_seq')::text, 3, '0')),
  org_id uuid references public.organizations(id) on delete cascade,
  tournament_id uuid references public.tournaments(id) on delete cascade,
  match_id uuid references public.matches(id) on delete set null,
  type text not null,
  description text not null,
  origin text default 'Portal público',
  contact_email text,
  reporter_id uuid default auth.uid(),
  status text not null default 'nuevo' check (status in ('nuevo','en_revision','resuelto','descartado')),
  measure text,
  created_at timestamptz not null default now()
);

create sequence if not exists public.support_seq start 1200;
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('SUP-' || nextval('public.support_seq')::text),
  org_id uuid references public.organizations(id) on delete cascade,
  user_id uuid default auth.uid() references auth.users(id) on delete cascade,
  category text not null,
  subject text not null,
  description text,
  status text not null default 'abierto' check (status in ('abierto','en_proceso','cerrado')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create sequence if not exists public.privacy_seq start 40;
create table if not exists public.privacy_requests (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('PRIV-' || lpad(nextval('public.privacy_seq')::text, 5, '0')),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type text not null check (type in ('exportacion','eliminacion')),
  status text not null default 'en_revision' check (status in ('en_revision','completada','rechazada')),
  created_at timestamptz not null default now()
);

create table if not exists public.catalog_items (
  id uuid primary key default gen_random_uuid(),
  catalog text not null,
  code text not null,
  description text not null,
  active boolean not null default true,
  unique (catalog, code)
);
insert into public.catalog_items (catalog, code, description) values
  ('motivos_sancion','S-01','Acumulación de amarillas'),
  ('motivos_sancion','S-02','Conducta violenta'),
  ('motivos_sancion','S-03','Alineación indebida'),
  ('motivos_sancion','S-04','Agresión al árbitro'),
  ('motivos_suspension','O-01','Falta de pago de suscripción'),
  ('motivos_suspension','O-02','Incumplimiento de términos'),
  ('motivos_suspension','O-03','Solicitud de la organización'),
  ('tipos_documento','DNI','Documento Nacional de Identidad'),
  ('tipos_documento','CE','Carné de extranjería'),
  ('tipos_documento','PAS','Pasaporte'),
  ('tipos_incidencia','I-01','Invasión de campo'),
  ('tipos_incidencia','I-02','Suspensión por clima'),
  ('tipos_incidencia','I-03','Lesión')
on conflict do nothing;

-- =====================================================================
-- Vistas públicas (no exponen datos privados de jugadores)
-- =====================================================================
create or replace view public.people as
  select id, full_name from public.profiles;

create or replace view public.player_public as
  select p.id, p.team_id, p.first_name, p.last_name, p.number, p.position
  from public.players p;

-- Tabla de posiciones: solo resultados oficiales (validado / walkover)
create or replace view public.standings as
with official as (
  select m.* from public.matches m where m.status in ('validado','walkover')
    and m.home_score is not null and m.away_score is not null
),
rows as (
  select tournament_id, phase_id, group_name, home_team_id team_id, home_score gf, away_score gc from official
  union all
  select tournament_id, phase_id, group_name, away_team_id, away_score, home_score from official
),
teams_in_phase as (
  select ph.tournament_id, pt.phase_id, pt.group_name, pt.team_id
  from public.phase_teams pt join public.phases ph on ph.id = pt.phase_id
)
select tp.tournament_id, tp.phase_id, tp.group_name, tp.team_id, t.name team_name,
  count(r.team_id)::int pj,
  count(*) filter (where r.gf > r.gc)::int pg,
  count(*) filter (where r.gf = r.gc)::int pe,
  count(*) filter (where r.gf < r.gc)::int pp,
  coalesce(sum(r.gf),0)::int gf,
  coalesce(sum(r.gc),0)::int gc,
  (coalesce(sum(r.gf),0) - coalesce(sum(r.gc),0))::int dg,
  (count(*) filter (where r.gf > r.gc) * tr.points_win
   + count(*) filter (where r.gf = r.gc) * tr.points_draw
   + count(*) filter (where r.gf < r.gc) * tr.points_loss)::int pts
from teams_in_phase tp
join public.teams t on t.id = tp.team_id
join public.tournaments tr on tr.id = tp.tournament_id
left join rows r on r.team_id = tp.team_id and r.phase_id = tp.phase_id
group by tp.tournament_id, tp.phase_id, tp.group_name, tp.team_id, t.name, tr.points_win, tr.points_draw, tr.points_loss;

-- Goleadores y asistencias (actas aprobadas; sin autogoles ni walkover)
create or replace view public.player_stats as
select m.tournament_id, p.id player_id, p.first_name || ' ' || p.last_name player_name,
  p.team_id, t.name team_name,
  count(distinct m.id) filter (where e.player_id = p.id or e.assist_player_id = p.id)::int pj,
  count(*) filter (where e.type in ('gol','penal') and e.player_id = p.id)::int goals,
  count(*) filter (where e.type in ('gol','penal') and e.assist_player_id = p.id)::int assists,
  count(*) filter (where e.type = 'amarilla' and e.player_id = p.id)::int yellows,
  count(*) filter (where e.type = 'roja' and e.player_id = p.id)::int reds
from public.match_events e
join public.matches m on m.id = e.match_id and m.status = 'validado'
join public.players p on p.id in (e.player_id, e.assist_player_id)
join public.teams t on t.id = p.team_id
group by m.tournament_id, p.id, p.first_name, p.last_name, p.team_id, t.name;

-- Disponibilidad de entradas por sector
create or replace view public.sector_availability as
select s.id sector_id, s.event_id, s.name, s.price, s.quota, s.gate, s.prefix,
  count(tk.id) filter (where tk.status <> 'anulada' and o.status = 'confirmado')::int sold,
  count(tk.id) filter (where tk.status <> 'anulada' and o.status = 'cortesia')::int courtesy,
  count(tk.id) filter (where tk.status <> 'anulada' and o.status in ('reservado','pendiente'))::int reserved,
  (s.quota - count(tk.id) filter (where tk.status <> 'anulada' and o.status in ('confirmado','cortesia','reservado','pendiente')))::int available
from public.ticket_sectors s
left join public.tickets tk on tk.sector_id = s.id
left join public.orders o on o.id = tk.order_id
group by s.id;

-- =====================================================================
-- Triggers
-- =====================================================================

-- Perfil automático al registrarse
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), new.email)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Quien crea una organización queda como organizador
create or replace function public.handle_new_org() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.memberships (org_id, user_id, email, display_name, role, scope_type, scope_label, status)
  select new.id, auth.uid(), coalesce(p.email, ''), p.full_name, 'organizador', 'org', 'Toda la organización', 'activo'
  from public.profiles p where p.id = auth.uid();
  return new;
end $$;
drop trigger if exists on_org_created on public.organizations;
create trigger on_org_created after insert on public.organizations
  for each row execute function public.handle_new_org();

-- Auditoría genérica de cambios sensibles
create or replace function public.audit_changes() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
  v_entity text := TG_ARGV[0];
  v_label text;
  v_change text := '';
  v_col text;
  v_old jsonb := case when TG_OP <> 'INSERT' then to_jsonb(old) else '{}'::jsonb end;
  v_new jsonb := case when TG_OP <> 'DELETE' then to_jsonb(new) else '{}'::jsonb end;
  v_row jsonb := case when TG_OP = 'DELETE' then v_old else v_new end;
  v_actor text;
begin
  for i in 1 .. TG_NARGS - 1 loop
    v_col := TG_ARGV[i];
    if TG_OP = 'UPDATE' and (v_old->v_col) is distinct from (v_new->v_col) then
      v_change := v_change || case when v_change = '' then '' else ' · ' end
        || v_col || ': ' || coalesce(v_old->>v_col, '—') || ' → ' || coalesce(v_new->>v_col, '—');
    end if;
  end loop;
  if TG_OP = 'UPDATE' and v_change = '' then return new; end if;

  v_org := coalesce((v_row->>'org_id')::uuid,
    case when v_row ? 'tournament_id' then public.tournament_org((v_row->>'tournament_id')::uuid) end);
  v_label := coalesce(v_row->>'code', v_row->>'name', v_row->>'email', v_row->>'person_name', v_row->>'concept', v_row->>'id');
  select full_name into v_actor from profiles where id = auth.uid();

  insert into public.audit_log (org_id, actor_id, actor_name, entity, entity_id, action, change)
  values (v_org, auth.uid(), coalesce(v_actor, 'Sistema'), v_entity || ' ' || coalesce(v_label, ''),
    v_row->>'id',
    case TG_OP when 'INSERT' then 'Creación' when 'DELETE' then 'Eliminación' else 'Modificación' end,
    nullif(v_change, ''));
  return coalesce(new, old);
end $$;

drop trigger if exists audit_tournaments on public.tournaments;
create trigger audit_tournaments after update on public.tournaments
  for each row execute function public.audit_changes('Torneo', 'status', 'points_win', 'points_draw', 'tiebreakers');
drop trigger if exists audit_matches on public.matches;
create trigger audit_matches after update on public.matches
  for each row execute function public.audit_changes('Partido', 'status', 'home_score', 'away_score', 'scheduled_at', 'referee_name');
drop trigger if exists audit_memberships on public.memberships;
create trigger audit_memberships after insert or update or delete on public.memberships
  for each row execute function public.audit_changes('Miembro', 'role', 'status', 'scope_label');
drop trigger if exists audit_registrations on public.registrations;
create trigger audit_registrations after update on public.registrations
  for each row execute function public.audit_changes('Inscripción', 'status', 'fee_status');
drop trigger if exists audit_sanctions on public.sanctions;
create trigger audit_sanctions after insert or update on public.sanctions
  for each row execute function public.audit_changes('Sanción', 'status', 'matches');
drop trigger if exists audit_finance on public.finance_movements;
create trigger audit_finance after insert or update on public.finance_movements
  for each row execute function public.audit_changes('Movimiento', 'status', 'amount');
drop trigger if exists audit_orgs on public.organizations;
create trigger audit_orgs after update on public.organizations
  for each row execute function public.audit_changes('Organización', 'status', 'plan_id', 'name');

-- Sanción automática por tarjetas (RF-08-01): al validar un acta
create or replace function public.apply_card_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record; v_yellows int;
begin
  if new.status = 'validado' and old.status is distinct from 'validado' then
    -- cumplimiento: los equipos que jugaron este partido cumplen una fecha de sus sanciones vigentes
    update sanctions s set served = served + 1,
      status = case when served + 1 >= matches then 'cumplida' else 'vigente' end
    where s.tournament_id = new.tournament_id and s.status = 'vigente'
      and s.team_id in (new.home_team_id, new.away_team_id)
      and s.created_at < coalesce(new.scheduled_at, now());

    -- rojas directas
    for r in select e.player_id, e.team_id, p.first_name || ' ' || p.last_name nm from match_events e
      join players p on p.id = e.player_id where e.match_id = new.id and e.type = 'roja' loop
      insert into sanctions (tournament_id, player_id, team_id, person_name, origin, matches, status)
      values (new.tournament_id, r.player_id, r.team_id, r.nm, 'Roja directa ' || new.code, 2, 'vigente');
      update players set eligibility = 'sancionado' where id = r.player_id;
    end loop;

    -- acumulación de amarillas
    for r in select distinct e.player_id, e.team_id, p.first_name || ' ' || p.last_name nm from match_events e
      join players p on p.id = e.player_id where e.match_id = new.id and e.type = 'amarilla' loop
      select count(*) into v_yellows from match_events e join matches m on m.id = e.match_id
        where e.player_id = r.player_id and e.type = 'amarilla' and m.tournament_id = new.tournament_id and m.status = 'validado';
      if v_yellows > 0 and v_yellows % 5 = 0 then
        insert into sanctions (tournament_id, player_id, team_id, person_name, origin, matches, status)
        values (new.tournament_id, r.player_id, r.team_id, r.nm, v_yellows || ' amarillas (automática)', 1, 'vigente');
        update players set eligibility = 'sancionado' where id = r.player_id;
      elsif v_yellows % 5 = 4 then
        insert into sanctions (tournament_id, player_id, team_id, person_name, origin, type, matches, status)
        values (new.tournament_id, r.player_id, r.team_id, r.nm, '4 amarillas', 'Alerta', 0, 'alerta');
      end if;
    end loop;

    -- restaurar elegibilidad de quienes ya cumplieron
    update players p set eligibility = 'elegible'
    where p.eligibility = 'sancionado' and p.team_id in (new.home_team_id, new.away_team_id)
      and not exists (select 1 from sanctions s where s.player_id = p.id and s.status = 'vigente');
  end if;
  return new;
end $$;
drop trigger if exists match_validated on public.matches;
create trigger match_validated after update of status on public.matches
  for each row execute function public.apply_card_rules();

-- =====================================================================
-- RPC
-- =====================================================================

-- Aceptar invitaciones pendientes para el correo del usuario
create or replace function public.accept_invitations() returns int
language plpgsql security definer set search_path = public as $$
declare v_email text; v_count int;
begin
  select email into v_email from auth.users where id = auth.uid();
  update memberships set user_id = auth.uid(), status = 'activo',
    display_name = coalesce(display_name, (select full_name from profiles where id = auth.uid()))
  where lower(email) = lower(v_email) and status = 'invitado' and user_id is null
    and (expires_at is null or expires_at > now());
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- Compra de entradas atómica (pago simulado hasta integrar la pasarela)
create or replace function public.buy_tickets(
  p_event uuid, p_items jsonb, p_buyer_name text, p_buyer_email text,
  p_payment_method text default 'Tarjeta', p_receipt text default 'Boleta', p_courtesy boolean default false
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_ev ticket_events%rowtype;
  v_item jsonb; v_sector ticket_sectors%rowtype;
  v_qty int; v_total_qty int := 0; v_avail int;
  v_order uuid; v_subtotal numeric := 0; v_fee numeric := 0;
begin
  select * into v_ev from ticket_events where id = p_event for update;
  if not found then raise exception 'Evento no encontrado'; end if;
  if p_courtesy then
    if not public.can_admin_tournament(v_ev.tournament_id) then raise exception 'Sin permiso para emitir cortesías'; end if;
  else
    if v_ev.status <> 'en_venta' then raise exception 'La venta no está habilitada'; end if;
    if v_ev.sale_end is not null and now() > v_ev.sale_end then raise exception 'La venta ya cerró'; end if;
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'qty')::int;
    if v_qty is null or v_qty <= 0 then continue; end if;
    v_total_qty := v_total_qty + v_qty;
    select * into v_sector from ticket_sectors where id = (v_item->>'sector_id')::uuid and event_id = p_event;
    if not found then raise exception 'Sector inválido'; end if;
    select available into v_avail from sector_availability where sector_id = v_sector.id;
    if v_avail < v_qty then raise exception 'Solo quedan % entradas en %', v_avail, v_sector.name; end if;
    v_subtotal := v_subtotal + v_sector.price * v_qty;
  end loop;
  if v_total_qty = 0 then raise exception 'Selecciona al menos una entrada'; end if;
  if not p_courtesy and v_total_qty > v_ev.max_per_order then
    raise exception 'Máximo % entradas por compra', v_ev.max_per_order;
  end if;

  if p_courtesy then v_subtotal := 0; else v_fee := v_ev.service_fee * v_total_qty; end if;

  insert into orders (event_id, buyer_id, buyer_name, buyer_email, payment_method, receipt_type, status, subtotal, fee, total)
  values (p_event, auth.uid(), p_buyer_name, p_buyer_email, p_payment_method, p_receipt,
    case when p_courtesy then 'cortesia' else 'confirmado' end, v_subtotal, v_fee, v_subtotal + v_fee)
  returning id into v_order;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := coalesce((v_item->>'qty')::int, 0);
    if v_qty <= 0 then continue; end if;
    select * into v_sector from ticket_sectors where id = (v_item->>'sector_id')::uuid;
    for i in 1..v_qty loop
      insert into tickets (code, order_id, event_id, sector_id, holder_name)
      values (v_sector.prefix || '-' || lpad(nextval('ticket_seq')::text, 6, '0'), v_order, p_event, v_sector.id, p_buyer_name);
    end loop;
  end loop;

  if not p_courtesy then
    insert into finance_movements (org_id, tournament_id, concept, type, category, amount, status)
    select t.org_id, t.id, 'Venta entradas ' || v_ev.name, 'ingreso', 'Entradas', v_subtotal, 'confirmado'
    from tournaments t where t.id = v_ev.tournament_id;
  end if;
  return v_order;
end $$;

-- Validación de acceso por QR o código (atómica: dos lecturas = un ingreso)
create or replace function public.validate_ticket(p_code text, p_event uuid, p_gate text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t tickets%rowtype; v_s ticket_sectors%rowtype; v_org uuid;
begin
  select public.tournament_org(tournament_id) into v_org from ticket_events where id = p_event;
  if not public.has_org_role(v_org, array['organizador','controlador']) then
    return jsonb_build_object('result','sin_permiso');
  end if;
  select * into v_t from tickets where (code = upper(trim(p_code)) or qr_token = trim(p_code)) for update;
  if not found then return jsonb_build_object('result','no_existe','code',p_code); end if;
  select * into v_s from ticket_sectors where id = v_t.sector_id;
  if v_t.event_id <> p_event then
    return jsonb_build_object('result','otro_evento','code',v_t.code,'sector',v_s.name);
  end if;
  if v_t.status = 'anulada' then
    return jsonb_build_object('result','anulada','code',v_t.code,'sector',v_s.name);
  end if;
  if p_gate is not null and v_s.gate is not null and v_s.gate <> p_gate then
    return jsonb_build_object('result','otra_puerta','code',v_t.code,'sector',v_s.name,'gate',v_s.gate);
  end if;
  if v_t.status = 'usada' then
    return jsonb_build_object('result','usada','code',v_t.code,'sector',v_s.name,'used_at',v_t.used_at,'gate',v_t.used_gate);
  end if;
  update tickets set status = 'usada', used_at = now(), used_gate = p_gate where id = v_t.id;
  return jsonb_build_object('result','ok','code',v_t.code,'sector',v_s.name,'holder',v_t.holder_name,'used_at',now());
end $$;

-- =====================================================================
-- RLS
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.plans enable row level security;
alter table public.organizations enable row level security;
alter table public.memberships enable row level security;
alter table public.audit_log enable row level security;
alter table public.tournaments enable row level security;
alter table public.categories enable row level security;
alter table public.regulations enable row level security;
alter table public.teams enable row level security;
alter table public.players enable row level security;
alter table public.registrations enable row level security;
alter table public.transfers enable row level security;
alter table public.venues enable row level security;
alter table public.phases enable row level security;
alter table public.phase_teams enable row level security;
alter table public.matches enable row level security;
alter table public.lineups enable row level security;
alter table public.lineup_submissions enable row level security;
alter table public.match_events enable row level security;
alter table public.discipline_rules enable row level security;
alter table public.sanctions enable row level security;
alter table public.claims enable row level security;
alter table public.ticket_events enable row level security;
alter table public.ticket_sectors enable row level security;
alter table public.orders enable row level security;
alter table public.tickets enable row level security;
alter table public.finance_movements enable row level security;
alter table public.prizes enable row level security;
alter table public.announcements enable row level security;
alter table public.notifications enable row level security;
alter table public.follows enable row level security;
alter table public.moderation_reports enable row level security;
alter table public.support_tickets enable row level security;
alter table public.privacy_requests enable row level security;
alter table public.catalog_items enable row level security;

-- Las vistas de estadísticas corren con permisos del dueño (no exponen columnas privadas)
grant select on public.people, public.player_public, public.standings, public.player_stats, public.sector_availability to anon, authenticated;

do $$ declare r record; begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- profiles
create policy profiles_self_read on public.profiles for select using (id = auth.uid() or public.is_platform_admin());
create policy profiles_self_update on public.profiles for update using (id = auth.uid())
  with check (id = auth.uid() and is_platform_admin = (select p.is_platform_admin from public.profiles p where p.id = auth.uid()));

-- plans / catálogos
create policy plans_read on public.plans for select using (true);
create policy plans_admin on public.plans for all using (public.is_platform_admin()) with check (public.is_platform_admin());
create policy catalog_read on public.catalog_items for select using (true);
create policy catalog_admin on public.catalog_items for all using (public.is_platform_admin()) with check (public.is_platform_admin());

-- organizations
create policy orgs_read on public.organizations for select using (true);
create policy orgs_insert on public.organizations for insert to authenticated with check (created_by = auth.uid());
create policy orgs_update on public.organizations for update using (public.is_org_admin(id));
create policy orgs_delete on public.organizations for delete using (public.is_platform_admin());

-- memberships
create policy members_read on public.memberships for select using (user_id = auth.uid() or public.is_org_member(org_id));
create policy members_write on public.memberships for all using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));

-- audit
create policy audit_read on public.audit_log for select using (public.is_org_admin(org_id));

-- tournaments
create policy tournaments_read on public.tournaments for select
  using (status in ('publicado','en_curso','finalizado') or public.is_org_member(org_id));
create policy tournaments_write on public.tournaments for all
  using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));

-- hijos de torneo con lectura pública
create policy categories_read on public.categories for select using (public.can_read_tournament(tournament_id));
create policy categories_write on public.categories for all using (public.can_admin_tournament(tournament_id)) with check (public.can_admin_tournament(tournament_id));
create policy regulations_read on public.regulations for select using (public.can_read_tournament(tournament_id));
create policy regulations_write on public.regulations for all using (public.can_admin_tournament(tournament_id)) with check (public.can_admin_tournament(tournament_id));
create policy phases_read on public.phases for select using (public.can_read_tournament(tournament_id));
create policy phases_write on public.phases for all using (public.can_admin_tournament(tournament_id)) with check (public.can_admin_tournament(tournament_id));
create policy phase_teams_read on public.phase_teams for select using (true);
create policy phase_teams_write on public.phase_teams for all
  using (public.can_admin_tournament((select tournament_id from public.phases where id = phase_id)))
  with check (public.can_admin_tournament((select tournament_id from public.phases where id = phase_id)));
create policy matches_read on public.matches for select using (
  (published and public.can_read_tournament(tournament_id)) or public.is_org_member(public.tournament_org(tournament_id)) or referee_user_id = auth.uid());
create policy matches_admin on public.matches for all using (public.can_admin_tournament(tournament_id)) with check (public.can_admin_tournament(tournament_id));
create policy matches_referee on public.matches for update using (referee_user_id = auth.uid()) with check (referee_user_id = auth.uid() and status <> 'validado');
create policy events_read on public.match_events for select using (public.can_read_tournament(public.match_tournament(match_id)) or public.is_match_referee(match_id));
create policy events_write on public.match_events for all
  using (public.is_match_referee(match_id) or public.can_admin_tournament(public.match_tournament(match_id)))
  with check (public.is_match_referee(match_id) or public.can_admin_tournament(public.match_tournament(match_id)));
create policy rules_read on public.discipline_rules for select using (public.can_read_tournament(tournament_id));
create policy rules_write on public.discipline_rules for all using (public.can_admin_tournament(tournament_id)) with check (public.can_admin_tournament(tournament_id));
create policy prizes_read on public.prizes for select using (public.can_read_tournament(tournament_id));
create policy prizes_write on public.prizes for all using (public.can_admin_tournament(tournament_id)) with check (public.can_admin_tournament(tournament_id));
create policy tevents_read on public.ticket_events for select using (status <> 'borrador' or public.is_org_member(public.tournament_org(tournament_id)));
create policy tevents_write on public.ticket_events for all using (public.can_admin_tournament(tournament_id)) with check (public.can_admin_tournament(tournament_id));
create policy sectors_read on public.ticket_sectors for select using (true);
create policy sectors_write on public.ticket_sectors for all
  using (public.can_admin_tournament((select tournament_id from public.ticket_events where id = event_id)))
  with check (public.can_admin_tournament((select tournament_id from public.ticket_events where id = event_id)));

-- equipos y jugadores
create policy teams_read on public.teams for select using (true);
create policy teams_insert on public.teams for insert to authenticated with check (delegate_id = auth.uid() or public.is_org_admin(org_id));
create policy teams_update on public.teams for update using (delegate_id = auth.uid() or public.is_org_admin(org_id));
create policy teams_delete on public.teams for delete using (public.is_org_admin(org_id));
create policy players_read on public.players for select using (
  public.is_team_delegate(team_id) or public.is_org_member(public.team_org(team_id)) or user_id = auth.uid()
  or exists (select 1 from public.registrations r where r.team_id = players.team_id and public.is_org_member(public.tournament_org(r.tournament_id))));
create policy players_write on public.players for all
  using (public.is_team_delegate(team_id) or public.is_org_admin(public.team_org(team_id))
    or exists (select 1 from public.registrations r where r.team_id = players.team_id and public.can_admin_tournament(r.tournament_id)))
  with check (public.is_team_delegate(team_id) or public.is_org_admin(public.team_org(team_id))
    or exists (select 1 from public.registrations r where r.team_id = players.team_id and public.can_admin_tournament(r.tournament_id)));
create policy lineups_read on public.lineups for select using (true);
create policy lineups_write on public.lineups for all
  using (public.is_team_delegate(team_id) or public.can_admin_tournament(public.match_tournament(match_id)))
  with check (public.is_team_delegate(team_id) or public.can_admin_tournament(public.match_tournament(match_id)));
create policy lsub_read on public.lineup_submissions for select using (true);
create policy lsub_write on public.lineup_submissions for all
  using (public.is_team_delegate(team_id) or public.can_admin_tournament(public.match_tournament(match_id)))
  with check (public.is_team_delegate(team_id) or public.can_admin_tournament(public.match_tournament(match_id)));

-- inscripciones
create policy reg_read on public.registrations for select using (
  public.is_team_delegate(team_id) or public.is_org_member(public.tournament_org(tournament_id))
  or (status = 'aprobada' and public.tournament_is_public(tournament_id)));
create policy reg_insert on public.registrations for insert to authenticated with check (
  (public.is_team_delegate(team_id) and status = 'pendiente') or public.can_admin_tournament(tournament_id));
create policy reg_update on public.registrations for update using (
  public.can_admin_tournament(tournament_id) or (public.is_team_delegate(team_id) and status in ('pendiente','observada')));
create policy transfers_rw on public.transfers for all
  using (public.can_admin_tournament(tournament_id)) with check (public.can_admin_tournament(tournament_id));

-- sedes
create policy venues_read on public.venues for select using (true);
create policy venues_write on public.venues for all using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));

-- disciplina
create policy sanctions_read on public.sanctions for select using (
  public.is_org_member(public.tournament_org(tournament_id)) or public.is_team_delegate(team_id));
create policy sanctions_write on public.sanctions for all using (public.can_admin_tournament(tournament_id)) with check (public.can_admin_tournament(tournament_id));
create policy claims_read on public.claims for select using (
  public.is_org_member(public.tournament_org(tournament_id)) or filed_by = auth.uid()
  or public.is_team_delegate(filed_by_team_id) or public.is_team_delegate(against_team_id));
create policy claims_insert on public.claims for insert to authenticated with check (
  filed_by = auth.uid() and (public.is_team_delegate(filed_by_team_id) or public.can_admin_tournament(tournament_id)));
create policy claims_update on public.claims for update using (public.can_admin_tournament(tournament_id));

-- entradas
create policy orders_read on public.orders for select using (
  buyer_id = auth.uid() or public.is_org_member(public.tournament_org((select tournament_id from public.ticket_events where id = event_id))));
create policy orders_update on public.orders for update using (
  public.can_admin_tournament((select tournament_id from public.ticket_events where id = event_id)));
create policy tickets_read on public.tickets for select using (
  exists (select 1 from public.orders o where o.id = order_id and o.buyer_id = auth.uid())
  or public.is_org_member(public.tournament_org((select tournament_id from public.ticket_events where id = event_id))));
create policy tickets_update on public.tickets for update using (
  public.can_admin_tournament((select tournament_id from public.ticket_events where id = event_id)));

-- finanzas
create policy finance_read on public.finance_movements for select using (public.has_org_role(org_id, array['organizador','tesorero']));
create policy finance_write on public.finance_movements for all
  using (public.has_org_role(org_id, array['organizador','tesorero'])) with check (public.has_org_role(org_id, array['organizador','tesorero']));

-- comunicaciones
create policy ann_read on public.announcements for select using (status = 'publicado' or public.is_org_member(org_id));
create policy ann_write on public.announcements for all using (public.is_org_admin(org_id)) with check (public.is_org_admin(org_id));
create policy notif_own on public.notifications for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy follows_own on public.follows for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy mod_insert on public.moderation_reports for insert with check (true);
create policy mod_read on public.moderation_reports for select using (public.is_platform_admin() or public.is_org_member(org_id));
create policy mod_update on public.moderation_reports for update using (public.is_platform_admin());
create policy support_rw on public.support_tickets for all
  using (user_id = auth.uid() or public.is_platform_admin()) with check (user_id = auth.uid() or public.is_platform_admin());
create policy privacy_rw on public.privacy_requests for all
  using (user_id = auth.uid() or public.is_platform_admin()) with check (user_id = auth.uid() or public.is_platform_admin());

-- =====================================================================
-- Realtime (resultados en vivo sin recargar, RF-06-14)
-- =====================================================================
do $$ begin
  begin alter publication supabase_realtime add table public.matches; exception when others then null; end;
  begin alter publication supabase_realtime add table public.match_events; exception when others then null; end;
  begin alter publication supabase_realtime add table public.notifications; exception when others then null; end;
end $$;

-- =====================================================================
-- Storage: documentos privados y marca
-- =====================================================================
insert into storage.buckets (id, name, public) values ('documentos', 'documentos', false) on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('marca', 'marca', true) on conflict (id) do nothing;

drop policy if exists "docs_rw" on storage.objects;
create policy "docs_rw" on storage.objects for all to authenticated
  using (bucket_id = 'documentos' and (
    public.is_team_delegate(((storage.foldername(name))[1])::uuid)
    or public.is_org_member(public.team_org(((storage.foldername(name))[1])::uuid))
    or exists (select 1 from public.registrations r where r.team_id = ((storage.foldername(name))[1])::uuid
      and public.is_org_member(public.tournament_org(r.tournament_id)))))
  with check (bucket_id = 'documentos' and (
    public.is_team_delegate(((storage.foldername(name))[1])::uuid)
    or public.is_org_member(public.team_org(((storage.foldername(name))[1])::uuid))));

drop policy if exists "marca_read" on storage.objects;
create policy "marca_read" on storage.objects for select using (bucket_id = 'marca');
drop policy if exists "marca_write" on storage.objects;
create policy "marca_write" on storage.objects for insert to authenticated with check (bucket_id = 'marca');
drop policy if exists "marca_update" on storage.objects;
create policy "marca_update" on storage.objects for update to authenticated using (bucket_id = 'marca');
