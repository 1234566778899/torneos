-- TorneoPro · 0004: la auditoría no bloquea el borrado en cascada de una organización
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
  -- borrado en cascada de una organización: no hay a quién auditar
  if v_org is not null and not exists (select 1 from organizations where id = v_org) then return coalesce(new, old); end if;
  v_label := coalesce(v_row->>'code', v_row->>'name', v_row->>'email', v_row->>'person_name', v_row->>'concept', v_row->>'id');
  select full_name into v_actor from profiles where id = auth.uid();

  insert into public.audit_log (org_id, actor_id, actor_name, entity, entity_id, action, change)
  values (v_org, auth.uid(), coalesce(v_actor, 'Sistema'), v_entity || ' ' || coalesce(v_label, ''),
    v_row->>'id',
    case TG_OP when 'INSERT' then 'Creación' when 'DELETE' then 'Eliminación' else 'Modificación' end,
    nullif(v_change, ''));
  return coalesce(new, old);
end $$;
