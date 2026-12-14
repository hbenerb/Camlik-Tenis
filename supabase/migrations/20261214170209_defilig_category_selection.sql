-- Pausing a category leaves its roster, standings and match history intact.
alter table private.defilig_ladders
  add column enabled boolean not null default true;
alter table private.defilig_settings
  add column join_deadline date not null default date '2026-12-31'
  check (isfinite(join_deadline));

-- Preserve the existing match lifecycle, notification, audit and revision logic.
-- The internal command handler must not be callable around the new guards.
alter function private.defilig_execute(text, jsonb, integer) rename to defilig_apply_command;
revoke all on function private.defilig_apply_command(text, jsonb, integer) from public, anon, authenticated;

create function private.defilig_execute(p_action text, p_payload jsonb, p_expected_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  settings private.defilig_settings;
  selected_ids text[];
  category text;
  deadline date;
begin
  if auth.uid() is null then
    raise exception 'Oturum açın.' using errcode = '42501';
  end if;
  if p_action not in ('settings', 'challenge', 'request_join', 'review_join') then
    return private.defilig_apply_command(p_action, p_payload, p_expected_revision);
  end if;
  if p_action in ('settings', 'review_join') and not coalesce(public.can_manage_competition('defilig', '1'), false) then
    raise exception 'Defilig yönetim yetkisi gerekiyor.' using errcode = '42501';
  end if;

  -- Settings, category checks and the command itself share the same row lock.
  select * into settings from private.defilig_settings where id = 1 for update;
  if not found then raise exception 'Defilig bulunamadı.'; end if;
  if p_expected_revision is distinct from settings.revision then
    raise exception 'Defilig güncellendi. Güncel listeyi yükleyip tekrar deneyin.' using errcode = '40001';
  end if;

  if p_action = 'settings' then
    if p_payload ? 'enabled_ladder_ids' then
      if jsonb_typeof(p_payload->'enabled_ladder_ids') is distinct from 'array' then
        raise exception 'Geçerli kategorileri seçin.' using errcode = '22023';
      end if;
      selected_ids := array(select jsonb_array_elements_text(p_payload->'enabled_ladder_ids'));
      -- IDs are unique in the table, so a duplicate, null or unknown ID fails the count.
      if cardinality(selected_ids) = 0 or cardinality(selected_ids) <>
          (select count(*) from private.defilig_ladders where id = any(selected_ids)) then
        raise exception 'En az bir geçerli kategori seçin ve her kategoriyi yalnızca bir kez ekleyin.' using errcode = '22023';
      end if;
      update private.defilig_ladders set enabled = (id = any(selected_ids))
        where enabled is distinct from (id = any(selected_ids));
    end if;
    if p_payload ? 'join_deadline' then
      if coalesce(p_payload->>'join_deadline', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception 'Geçerli bir son başvuru tarihi girin.' using errcode = '22023';
      end if;
      begin
        deadline := (p_payload->>'join_deadline')::date;
      exception when datetime_field_overflow or invalid_datetime_format then
        raise exception 'Geçerli bir son başvuru tarihi girin.' using errcode = '22023';
      end;
      update private.defilig_settings set join_deadline = deadline where id = 1;
    end if;
  elsif p_action = 'challenge' then
    select ladder_id into category from private.defilig_entries where id = p_payload->>'challenger_id';
  elsif p_action = 'request_join' then
    -- The deadline includes the entire last day in Istanbul, even after a lock wait.
    if (clock_timestamp() at time zone 'Europe/Istanbul')::date > settings.join_deadline then
      raise exception 'Defilig başvuru süresi sona erdi. Son başvuru tarihi %.', to_char(settings.join_deadline, 'DD.MM.YYYY');
    end if;
    category := p_payload->>'ladder_id';
    if category is null then raise exception 'Bir kategori seçin.' using errcode = '22023'; end if;
  elsif p_action = 'review_join' and (p_payload->>'approved')::boolean then
    select ladder_id into category from private.defilig_join_requests where id = (p_payload->>'request_id')::uuid;
  end if;

  if category is not null and not exists (select 1 from private.defilig_ladders where id = category and enabled) then
    raise exception 'Bu kategori yeni teklif ve başvurulara kapalı.';
  end if;
  return private.defilig_apply_command(p_action, p_payload, p_expected_revision);
end; $$;

create or replace function public.defilig_command(p_action text, p_payload jsonb, p_expected_revision integer)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.defilig_execute(p_action, p_payload, p_expected_revision);
$$;
revoke all on function private.defilig_execute(text, jsonb, integer), public.defilig_command(text, jsonb, integer)
  from public, anon, authenticated;
grant execute on function private.defilig_execute(text, jsonb, integer), public.defilig_command(text, jsonb, integer)
  to authenticated;
notify pgrst, 'reload schema';
