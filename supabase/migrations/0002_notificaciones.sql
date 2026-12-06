-- TorneoPro · 0002: notificaciones del servidor, cambio de plan y moderación
-- Todas las funciones son security definer y validan permisos del llamador.

create or replace function public.notify_user(p_user uuid, p_title text, p_body text default null, p_link text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'No autenticado'; end if;
  -- solo miembros activos de alguna organización (o admin) pueden notificar a terceros
  if p_user <> auth.uid() and not public.is_platform_admin()
     and not exists (select 1 from memberships where user_id = auth.uid() and status = 'activo') then
    raise exception 'Sin permiso';
  end if;
  insert into notifications (user_id, title, body, link) values (p_user, p_title, p_body, p_link);
end $$;

create or replace function public.notify_match(p_match uuid, p_title text, p_body text default null)
returns int language plpgsql security definer set search_path = public as $$
declare v_t uuid; v_n int;
begin
  select tournament_id into v_t from matches where id = p_match;
  if not public.can_admin_tournament(v_t) then raise exception 'Sin permiso'; end if;
  insert into notifications (user_id, title, body, link)
  select distinct u, p_title, p_body, '/portal/partido/' || p_match from (
    select tm.delegate_id u from matches m join teams tm on tm.id in (m.home_team_id, m.away_team_id) where m.id = p_match
    union select referee_user_id from matches where id = p_match
    union select o.buyer_id from orders o join ticket_events e on e.id = o.event_id where e.match_id = p_match and o.status = 'confirmado'
    union select f.user_id from follows f where f.tournament_id = v_t
  ) x where u is not null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.notify_event_buyers(p_event uuid, p_title text, p_body text default null)
returns int language plpgsql security definer set search_path = public as $$
declare v_t uuid; v_n int;
begin
  select tournament_id into v_t from ticket_events where id = p_event;
  if not public.can_admin_tournament(v_t) then raise exception 'Sin permiso'; end if;
  insert into notifications (user_id, title, body, link)
  select distinct buyer_id, p_title, p_body, '/portal/mis-entradas' from orders
  where event_id = p_event and buyer_id is not null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.notify_email_invite(p_email text, p_org uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_name text;
begin
  if not public.is_org_admin(p_org) then raise exception 'Sin permiso'; end if;
  select id into v_user from auth.users where lower(email) = lower(p_email);
  select name into v_name from organizations where id = p_org;
  if v_user is not null then
    perform public.accept_invitations_for(v_user);
    insert into notifications (user_id, title, body, link)
    values (v_user, 'Te sumaron a ' || v_name, 'Ya puedes elegir esta organización en el selector de contexto.', '/panel');
  end if;
end $$;

-- Activa invitaciones pendientes de un usuario ya registrado
create or replace function public.accept_invitations_for(p_user uuid)
returns int language plpgsql security definer set search_path = public as $$
declare v_email text; v_n int;
begin
  select email into v_email from auth.users where id = p_user;
  update memberships set user_id = p_user, status = 'activo',
    display_name = coalesce(display_name, (select full_name from profiles where id = p_user))
  where lower(email) = lower(v_email) and status = 'invitado' and user_id is null
    and (expires_at is null or expires_at > now());
  get diagnostics v_n = row_count;
  return v_n;
end $$;
revoke execute on function public.accept_invitations_for(uuid) from public, anon, authenticated;

create or replace function public.notify_announcement(p_announcement uuid)
returns int language plpgsql security definer set search_path = public as $$
declare a announcements%rowtype; v_n int;
begin
  select * into a from announcements where id = p_announcement;
  if not public.is_org_admin(a.org_id) then raise exception 'Sin permiso'; end if;
  insert into notifications (user_id, title, body, link)
  select distinct u, a.title, left(a.body, 280), coalesce('/portal/t/' || a.tournament_id || '?tab=avisos', '/notificaciones') from (
    select f.user_id u from follows f where 'Público' = any(a.audience) and f.tournament_id = a.tournament_id
    union select tm.delegate_id from registrations r join teams tm on tm.id = r.team_id
      where 'Delegados' = any(a.audience) and r.tournament_id = a.tournament_id and r.status = 'aprobada'
    union select m.user_id from memberships m where 'Árbitros' = any(a.audience) and m.org_id = a.org_id and m.role = 'arbitro' and m.status = 'activo'
    union select o.buyer_id from orders o join ticket_events e on e.id = o.event_id
      where 'Compradores de entradas' = any(a.audience) and e.tournament_id = a.tournament_id and o.status = 'confirmado'
  ) x where u is not null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- El plan solo cambia por change_plan o por el administrador de la plataforma
create or replace function public.guard_org_plan() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.plan_id is distinct from old.plan_id or new.status is distinct from old.status)
     and not public.is_platform_admin()
     and coalesce(current_setting('torneopro.plan_change', true), '') <> '1' then
    raise exception 'El plan y el estado de la organización solo los cambia la plataforma';
  end if;
  return new;
end $$;
drop trigger if exists organizations_guard on public.organizations;
create trigger organizations_guard before update on public.organizations
  for each row execute function public.guard_org_plan();

create or replace function public.change_plan(p_org uuid, p_plan text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_org_admin(p_org) then raise exception 'Sin permiso'; end if;
  if not exists (select 1 from plans where id = p_plan) then raise exception 'Plan inexistente'; end if;
  perform set_config('torneopro.plan_change', '1', true);
  update organizations set plan_id = p_plan, renews_at = greatest(coalesce(renews_at, current_date), current_date) where id = p_org;
end $$;

-- Organizaciones suspendidas: no pueden publicar ni vender
create or replace function public.org_is_active(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select status = 'activa' from organizations where id = p_org), false)
$$;

-- Soporte: fecha de actualización automática
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
drop trigger if exists support_touch on public.support_tickets;
create trigger support_touch before update on public.support_tickets for each row execute function public.touch_updated_at();

-- Vincular jugadores a la cuenta del usuario por documento (historial del jugador)
create or replace function public.link_my_players() returns int
language plpgsql security definer set search_path = public as $$
declare v_doc text; v_n int;
begin
  select doc_number into v_doc from profiles where id = auth.uid();
  if v_doc is null or v_doc = '' then return 0; end if;
  update players set user_id = auth.uid() where doc_number = v_doc and user_id is null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

grant execute on function public.notify_user(uuid, text, text, text), public.notify_match(uuid, text, text),
  public.notify_event_buyers(uuid, text, text), public.notify_email_invite(text, uuid), public.notify_announcement(uuid),
  public.change_plan(uuid, text), public.link_my_players() to authenticated;
