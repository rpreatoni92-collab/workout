-- IRONVALE 2.0: trusted devices, four profiles and v3 snapshots.
-- Additive migration. Legacy user_state, policies, validators and rows are unchanged.
-- Apply AFTER both historical migrations. No emails/passwords are required by the app.
begin;

create extension if not exists pgcrypto with schema extensions;
do $preflight$
begin
  if pg_catalog.to_regprocedure('passo_private.app_state_schema_v2()') is null then
    raise exception using errcode = '55000', message = 'apply_both_historical_ironvale_migrations_first';
  end if;
  if pg_catalog.to_regprocedure('extensions.gen_random_bytes(integer)') is null then
    raise exception using errcode = '55000', message = 'pgcrypto_must_be_available_in_extensions';
  end if;
end;
$preflight$;

create schema ironvale_private;
revoke all on schema ironvale_private from public, anon, authenticated, service_role;
grant usage on schema ironvale_private to authenticated;
alter default privileges in schema ironvale_private revoke execute on functions from public;

create function ironvale_private.app_state_schema_v3()
returns json language plpgsql immutable set search_path = '' as $fn$
declare v_schema jsonb := passo_private.app_state_schema_v2()::jsonb; v_field text;
begin
  v_schema := pg_catalog.jsonb_set(v_schema, '{title}', '"IRONVALE app state v3"');
  v_schema := pg_catalog.jsonb_set(v_schema, '{properties,version}', '{"const":3}');
  v_schema := pg_catalog.jsonb_set(v_schema, '{required}', (v_schema -> 'required') || '["body"]'::jsonb);
  v_schema := pg_catalog.jsonb_set(v_schema, '{properties,body}', $json$
    {"type":"array","maxItems":10000,"items":{"type":"object","required":["id","date"],
      "additionalProperties":true,"properties":{
        "id":{"$ref":"#/definitions/id"},
        "date":{"type":"string","pattern":"^[0-9]{4}-[0-9]{2}-[0-9]{2}$"},
        "weightKg":{"type":["number","null"],"minimum":20,"maximum":500},
        "waistCm":{"type":["number","null"],"minimum":1,"maximum":300},
        "chestCm":{"type":["number","null"],"minimum":1,"maximum":300},
        "armCm":{"type":["number","null"],"minimum":1,"maximum":300},
        "thighCm":{"type":["number","null"],"minimum":1,"maximum":300},
        "hipCm":{"type":["number","null"],"minimum":1,"maximum":300},
        "note":{"type":"string","maxLength":10000}
      }}}
  $json$::jsonb);
  v_schema := pg_catalog.jsonb_set(v_schema, '{properties,profile,properties,preferences,properties}',
    (v_schema #> '{properties,profile,properties,preferences,properties}') || $json$
      {"goal":{"enum":["strength","hypertrophy","endurance","maintenance","toning","fat_loss"]},
       "frequency":{"type":"integer","minimum":1,"maximum":7},
       "progressionMode":{"enum":["gradual","balanced","dynamic","custom"]},
       "qualifyingSessions":{"type":"integer","minimum":1,"maximum":6},
       "targetRpe":{"type":"number","minimum":1,"maximum":10},
       "restTimer":{"type":"boolean"},
       "experience":{"enum":["beginner","intermediate","advanced"]},
       "equipment":{"type":"array","maxItems":30,"items":{"type":"string","maxLength":100}},
       "priorities":{"type":"array","maxItems":30,"items":{"type":"string","maxLength":100}},
       "duration":{"type":"integer","minimum":15,"maximum":180},
       "anatomy":{"enum":["male","female"]}}
    $json$::jsonb);
  v_schema := pg_catalog.jsonb_set(v_schema, '{definitions,actual,properties}',
    (v_schema #> '{definitions,actual,properties}') || $json$
      {"rpe":{"type":["number","null"],"minimum":0,"maximum":10},
       "note":{"type":"string","maxLength":10000},
       "effortSource":{"enum":["rpe","legacy-rir"]}}
    $json$::jsonb);
  v_schema := pg_catalog.jsonb_set(v_schema, '{definitions,session,properties,restUntil}',
    '{"anyOf":[{"$ref":"#/definitions/timestamp"},{"type":"null"}]}');
  v_schema := pg_catalog.jsonb_set(v_schema, '{definitions,session,properties,note}', '{"type":"string","maxLength":10000}');
  v_schema := pg_catalog.jsonb_set(v_schema, '{definitions,session,properties,clock}', $json$
    {"type":"object","required":["accumulatedMs","runningSince","stoppedAt"],"additionalProperties":true,
     "properties":{
       "accumulatedMs":{"type":"number","minimum":0,"maximum":9007199254740991},
       "runningSince":{"anyOf":[{"$ref":"#/definitions/timestamp"},{"type":"null"}]},
       "stoppedAt":{"anyOf":[{"$ref":"#/definitions/timestamp"},{"type":"null"}]}
     }}
  $json$::jsonb);
  v_schema := pg_catalog.jsonb_set(v_schema, '{definitions,exercise,properties,skipped}', '{"type":"boolean"}');
  v_schema := pg_catalog.jsonb_set(v_schema, '{definitions,exercise,properties,catalogId}', '{"$ref":"#/definitions/id"}');
  v_schema := pg_catalog.jsonb_set(v_schema, '{definitions,exercise,properties,targetRPE}', '{"type":["number","null"],"minimum":0,"maximum":10}');
  v_schema := pg_catalog.jsonb_set(v_schema, '{definitions,exercise,properties,perSide}', '{"type":"boolean"}');
  for v_field in select unnest(array['primaryMuscles','secondaryMuscles','equipment','alternatives','instructions']) loop
    v_schema := pg_catalog.jsonb_set(v_schema, array['definitions','exercise','properties',v_field],
      pg_catalog.jsonb_build_object('type','array','maxItems',100,'items',pg_catalog.jsonb_build_object(
        'type','string','maxLength',case when v_field = 'instructions' then 2000 else 200 end)));
  end loop;
  for v_field in select unnest(array['pattern','difficulty','goal','effectiveGoal']) loop
    v_schema := pg_catalog.jsonb_set(v_schema, array['definitions','exercise','properties',v_field], '{"type":"string","maxLength":200}');
  end loop;
  return v_schema::json;
end;
$fn$;

create function ironvale_private.is_valid_profile_state(p_state jsonb)
returns boolean language plpgsql immutable set search_path = '' as $fn$
declare v_body jsonb; v_session jsonb; v_exercise jsonb; v_row jsonb; v_ids text[] := array[]::text[];
begin
  if p_state is null or pg_catalog.jsonb_typeof(p_state) <> 'object'
    or pg_catalog.octet_length(p_state::text) > 4194304 then return false; end if;
  if p_state -> 'version' in ('1'::jsonb, '2'::jsonb) then
    return passo_private.is_valid_app_state(p_state);
  end if;
  if not extensions.jsonb_matches_schema(ironvale_private.app_state_schema_v3(), p_state) then return false; end if;
  -- Project only the envelope for existing relational/registry invariants.
  -- Historical snapshots themselves are never rewritten or stored as v2.
  if not passo_private.is_valid_app_state((p_state - 'body') || '{"version":2}'::jsonb) then return false; end if;
  for v_body in select value from pg_catalog.jsonb_array_elements(p_state -> 'body') loop
    if (v_body ->> 'id') = any(v_ids) then return false; end if;
    v_ids := pg_catalog.array_append(v_ids, v_body ->> 'id');
    if pg_catalog.to_char((v_body ->> 'date')::date, 'YYYY-MM-DD') <> v_body ->> 'date' then return false; end if;
    if not exists (select 1 from pg_catalog.jsonb_each(v_body) as m(key,value)
      where m.key in ('weightKg','waistCm','chestCm','armCm','thighCm','hipCm')
        and pg_catalog.jsonb_typeof(m.value) = 'number') then return false; end if;
  end loop;
  for v_session in
    select value from pg_catalog.jsonb_array_elements(p_state -> 'sessions')
    union all select p_state -> 'draft' where p_state -> 'draft' <> 'null'::jsonb
  loop
    if v_session #>> '{restUntil}' is not null
      and not passo_private.is_iso_timestamp(v_session ->> 'restUntil') then return false; end if;
    if v_session ? 'clock' then
      if v_session #>> '{clock,runningSince}' is not null
        and not passo_private.is_iso_timestamp(v_session #>> '{clock,runningSince}') then return false; end if;
      if v_session #>> '{clock,stoppedAt}' is not null
        and not passo_private.is_iso_timestamp(v_session #>> '{clock,stoppedAt}') then return false; end if;
      if v_session #>> '{clock,runningSince}' is not null and v_session #>> '{clock,stoppedAt}' is not null then return false; end if;
      if v_session #>> '{clock,runningSince}' is not null
        and (v_session #>> '{clock,runningSince}')::timestamptz < (v_session ->> 'startedAt')::timestamptz then return false; end if;
      if v_session #>> '{clock,stoppedAt}' is not null
        and (v_session #>> '{clock,stoppedAt}')::timestamptz < (v_session ->> 'startedAt')::timestamptz then return false; end if;
      if v_session ->> 'status' <> 'draft' and v_session #>> '{clock,runningSince}' is not null then return false; end if;
    end if;
    for v_exercise in select value from pg_catalog.jsonb_array_elements(v_session -> 'exercises') loop
      for v_row in select value from pg_catalog.jsonb_array_elements(v_exercise -> 'actual') loop
        if v_row ->> 'effortSource' = 'rpe' and pg_catalog.jsonb_typeof(v_row -> 'rpe') = 'number'
          and (v_row -> 'rir' = 'null'::jsonb or abs((v_row ->> 'rir')::numeric - (10 - (v_row ->> 'rpe')::numeric)) > 0.00000001) then return false; end if;
      end loop;
    end loop;
  end loop;
  return true;
exception when invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then return false;
end;
$fn$;

create table public.ironvale_clubs (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default pg_catalog.clock_timestamp()
);
create table public.ironvale_club_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  club_id uuid not null references public.ironvale_clubs(id) on delete cascade,
  joined_at timestamptz not null default pg_catalog.clock_timestamp()
);
create index ironvale_members_by_club on public.ironvale_club_members(club_id);
create table public.ironvale_profiles (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  club_id uuid not null references public.ironvale_clubs(id) on delete cascade,
  slot smallint not null check (slot between 1 and 4),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  avatar text not null check (avatar in ('iron','wolf','eagle','bull')),
  unique (club_id, slot)
);
create table public.ironvale_profile_state (
  profile_id uuid primary key references public.ironvale_profiles(id) on delete cascade,
  state jsonb not null,
  revision bigint not null default 1 check (revision between 1 and 9007199254740991),
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint ironvale_profile_document_valid check (ironvale_private.is_valid_profile_state(state))
);
create table ironvale_private.invites (
  code_hash bytea primary key,
  club_id uuid not null references public.ironvale_clubs(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references auth.users(id) on delete set null
);
create index ironvale_invites_by_club on ironvale_private.invites(club_id);
create table public.exercise_catalog (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,200}$'),
  name text not null check (char_length(name) between 1 and 200),
  primary_muscle text not null check (char_length(primary_muscle) between 1 and 100),
  data jsonb not null check (pg_catalog.jsonb_typeof(data) = 'object'),
  catalog_version integer not null default 2 check (catalog_version >= 1)
);

alter table public.ironvale_clubs enable row level security;
alter table public.ironvale_clubs force row level security;
alter table public.ironvale_club_members enable row level security;
alter table public.ironvale_club_members force row level security;
alter table public.ironvale_profiles enable row level security;
alter table public.ironvale_profiles force row level security;
alter table public.ironvale_profile_state enable row level security;
alter table public.ironvale_profile_state force row level security;
alter table ironvale_private.invites enable row level security;
alter table ironvale_private.invites force row level security;
alter table public.exercise_catalog enable row level security;
alter table public.exercise_catalog force row level security;
revoke all on public.ironvale_clubs, public.ironvale_club_members, public.ironvale_profiles,
  public.ironvale_profile_state, ironvale_private.invites, public.exercise_catalog from public, anon, authenticated, service_role;
grant select on public.ironvale_clubs, public.ironvale_profiles, public.ironvale_profile_state to authenticated;
grant select on public.exercise_catalog to anon, authenticated;

create function ironvale_private.is_member(p_club_id uuid)
returns boolean language sql stable security definer set search_path = '' as $fn$
  select auth.uid() is not null and exists (
    select 1 from public.ironvale_club_members as m where m.user_id = auth.uid() and m.club_id = p_club_id
  );
$fn$;
create policy ironvale_clubs_read on public.ironvale_clubs for select to authenticated using (ironvale_private.is_member(id));
create policy ironvale_profiles_read on public.ironvale_profiles for select to authenticated using (ironvale_private.is_member(club_id));
create policy ironvale_state_read on public.ironvale_profile_state for select to authenticated using (
  exists (select 1 from public.ironvale_profiles as p where p.id = profile_id and ironvale_private.is_member(p.club_id))
);
create policy exercise_catalog_read on public.exercise_catalog for select to anon, authenticated using (true);

create function ironvale_private.require_device()
returns uuid language plpgsql stable security definer set search_path = '' as $fn$
declare v_user uuid := auth.uid();
begin
  if v_user is null or not exists (select 1 from auth.users as u where u.id = v_user) then
    raise exception using errcode = '28000', message = 'device_authentication_required';
  end if;
  return v_user;
end;
$fn$;

create function ironvale_private.get_club()
returns jsonb language plpgsql stable security definer set search_path = '' as $fn$
declare v_user uuid := ironvale_private.require_device(); v_result jsonb;
begin
  select pg_catalog.jsonb_build_object('id',c.id,'name',c.name,'profiles',(
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',p.id,'slot',p.slot,'name',p.name,'avatar',p.avatar) order by p.slot)
    from public.ironvale_profiles as p where p.club_id = c.id))
  into v_result from public.ironvale_clubs as c
  join public.ironvale_club_members as m on m.club_id = c.id where m.user_id = v_user;
  return v_result;
end;
$fn$;

create function ironvale_private.create_club(p_name text, p_profiles jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare v_user uuid := ironvale_private.require_device(); v_club uuid; v_profile jsonb; v_index integer;
  v_avatars text[] := array['iron','wolf','eagle','bull']; v_name text; v_avatar text;
begin
  -- Lock the Auth row to serialize create/join calls for this device.
  perform 1 from auth.users where id = v_user for update;
  if exists (select 1 from public.ironvale_club_members where user_id = v_user) then
    raise exception using errcode = 'PT409', message = 'device_already_has_club';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 100
    or p_profiles is null or pg_catalog.jsonb_typeof(p_profiles) <> 'array' then
    raise exception using errcode = '22023', message = 'invalid_club';
  end if;
  if pg_catalog.jsonb_array_length(p_profiles) > 4 then
    raise exception using errcode = '22023', message = 'four_profiles_maximum';
  end if;
  insert into public.ironvale_clubs(name,created_by) values (btrim(p_name),v_user) returning id into v_club;
  insert into public.ironvale_club_members(user_id,club_id) values (v_user,v_club);
  for v_index in 0..3 loop
    v_profile := p_profiles -> v_index;
    if v_profile is null then
      v_name := 'Profilo ' || (v_index + 1); v_avatar := v_avatars[v_index + 1];
    else
      if pg_catalog.jsonb_typeof(v_profile) <> 'object' or pg_catalog.jsonb_typeof(v_profile -> 'name') is distinct from 'string'
        or char_length(btrim(v_profile ->> 'name')) not between 1 and 80 then
        raise exception using errcode = '22023', message = 'invalid_profile';
      end if;
      v_name := btrim(v_profile ->> 'name'); v_avatar := coalesce(v_profile ->> 'avatar',v_avatars[v_index + 1]);
      if v_avatar not in ('iron','wolf','eagle','bull') then raise exception using errcode = '22023', message = 'invalid_avatar'; end if;
    end if;
    insert into public.ironvale_profiles(club_id,slot,name,avatar) values (v_club,v_index + 1,v_name,v_avatar);
  end loop;
  return ironvale_private.get_club();
end;
$fn$;

create function ironvale_private.create_invite()
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare v_user uuid := ironvale_private.require_device(); v_club uuid; v_code text; v_expiry timestamptz;
begin
  select club_id into v_club from public.ironvale_club_members where user_id = v_user;
  if v_club is null then raise exception using errcode = '42501', message = 'club_membership_required'; end if;
  -- Serialize issuance per device. A new code invalidates its previous unused code.
  perform 1 from auth.users where id = v_user for update;
  update ironvale_private.invites set expires_at = pg_catalog.clock_timestamp()
    where created_by = v_user and used_at is null and expires_at > pg_catalog.clock_timestamp();
  v_code := pg_catalog.encode(extensions.gen_random_bytes(20),'hex');
  v_expiry := pg_catalog.clock_timestamp() + interval '20 minutes';
  insert into ironvale_private.invites(code_hash,club_id,created_by,expires_at)
    values (pg_catalog.sha256(pg_catalog.convert_to(v_code,'UTF8')),v_club,v_user,v_expiry);
  return pg_catalog.jsonb_build_object('code',v_code,'expiresAt',v_expiry);
end;
$fn$;

create function ironvale_private.join_club(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare v_user uuid := ironvale_private.require_device(); v_invite ironvale_private.invites%rowtype;
  v_normalized text := lower(pg_catalog.regexp_replace(coalesce(p_code,''),'[[:space:]-]','','g'));
begin
  perform 1 from auth.users where id = v_user for update;
  if exists (select 1 from public.ironvale_club_members where user_id = v_user) then
    raise exception using errcode = 'PT409', message = 'device_already_has_club';
  end if;
  if v_normalized !~ '^[0-9a-f]{40}$' then raise exception using errcode = 'PT410', message = 'invite_invalid'; end if;
  select * into v_invite from ironvale_private.invites
    where code_hash = pg_catalog.sha256(pg_catalog.convert_to(v_normalized,'UTF8')) for update;
  if not found or v_invite.used_at is not null or v_invite.expires_at <= pg_catalog.clock_timestamp() then
    raise exception using errcode = 'PT410', message = 'invite_invalid';
  end if;
  -- The row lock makes redemption one-use even with simultaneous phones.
  insert into public.ironvale_club_members(user_id,club_id) values (v_user,v_invite.club_id);
  update ironvale_private.invites set used_at = pg_catalog.clock_timestamp(), used_by = v_user where code_hash = v_invite.code_hash;
  return ironvale_private.get_club();
end;
$fn$;

create function ironvale_private.rename_profile(p_profile_id uuid, p_name text, p_avatar text)
returns jsonb language plpgsql security definer set search_path = '' as $fn$
begin
  perform ironvale_private.require_device();
  if not exists (select 1 from public.ironvale_profiles where id = p_profile_id and ironvale_private.is_member(club_id)) then
    raise exception using errcode = '42501', message = 'profile_membership_required';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 80 or p_avatar is null or p_avatar not in ('iron','wolf','eagle','bull') then
    raise exception using errcode = '22023', message = 'invalid_profile';
  end if;
  update public.ironvale_profiles set name = btrim(p_name), avatar = p_avatar where id = p_profile_id;
  return ironvale_private.get_club();
end;
$fn$;

create function ironvale_private.read_profile(p_profile_id uuid)
returns table (state jsonb, revision bigint, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $fn$
begin
  perform ironvale_private.require_device();
  if not exists (select 1 from public.ironvale_profiles where id = p_profile_id and ironvale_private.is_member(club_id)) then
    raise exception using errcode = '42501', message = 'profile_membership_required';
  end if;
  return query select s.state,s.revision,s.updated_at from public.ironvale_profile_state as s where s.profile_id = p_profile_id;
end;
$fn$;

create function ironvale_private.save_profile(p_profile_id uuid, p_state jsonb, p_expected_revision bigint)
returns table (state jsonb, revision bigint, updated_at timestamptz)
language plpgsql security definer set search_path = '' as $fn$
begin
  perform ironvale_private.require_device();
  if not exists (select 1 from public.ironvale_profiles where id = p_profile_id and ironvale_private.is_member(club_id)) then
    raise exception using errcode = '42501', message = 'profile_membership_required';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 or p_expected_revision >= 9007199254740991 then
    raise exception using errcode = '22023', message = 'invalid_expected_revision';
  end if;
  if not ironvale_private.is_valid_profile_state(p_state) then raise exception using errcode = '22023', message = 'invalid_profile_state'; end if;
  if p_expected_revision = 0 then
    return query insert into public.ironvale_profile_state as target(profile_id,state,revision)
      values (p_profile_id,p_state,1) on conflict (profile_id) do nothing returning target.state,target.revision,target.updated_at;
  else
    return query update public.ironvale_profile_state as target
      set state = p_state, revision = target.revision + 1, updated_at = pg_catalog.clock_timestamp()
      where target.profile_id = p_profile_id and target.revision = p_expected_revision
      returning target.state,target.revision,target.updated_at;
  end if;
  if not found then raise exception using errcode = 'PT409', message = 'state_revision_conflict'; end if;
end;
$fn$;

-- Exposed APIs are invoker wrappers; narrowly scoped private helpers perform
-- the elevation and independently verify the authenticated device membership.
create function public.ironvale_get_club() returns jsonb language sql security invoker set search_path = '' as $fn$ select ironvale_private.get_club(); $fn$;
create function public.ironvale_create_club(p_name text, p_profiles jsonb default '[]') returns jsonb language sql security invoker set search_path = '' as $fn$ select ironvale_private.create_club(p_name,p_profiles); $fn$;
create function public.ironvale_create_invite() returns jsonb language sql security invoker set search_path = '' as $fn$ select ironvale_private.create_invite(); $fn$;
create function public.ironvale_join_club(p_code text) returns jsonb language sql security invoker set search_path = '' as $fn$ select ironvale_private.join_club(p_code); $fn$;
create function public.ironvale_rename_profile(p_profile_id uuid,p_name text,p_avatar text) returns jsonb language sql security invoker set search_path = '' as $fn$ select ironvale_private.rename_profile(p_profile_id,p_name,p_avatar); $fn$;
create function public.ironvale_read_profile(p_profile_id uuid) returns table(state jsonb,revision bigint,updated_at timestamptz) language sql security invoker set search_path = '' as $fn$ select * from ironvale_private.read_profile(p_profile_id); $fn$;
create function public.ironvale_save_profile(p_profile_id uuid,p_state jsonb,p_expected_revision bigint) returns table(state jsonb,revision bigint,updated_at timestamptz) language sql security invoker set search_path = '' as $fn$ select * from ironvale_private.save_profile(p_profile_id,p_state,p_expected_revision); $fn$;

revoke all on all functions in schema ironvale_private from public, anon, authenticated, service_role;
grant execute on function ironvale_private.is_member(uuid), ironvale_private.get_club(),
  ironvale_private.create_club(text,jsonb), ironvale_private.create_invite(), ironvale_private.join_club(text),
  ironvale_private.rename_profile(uuid,text,text), ironvale_private.read_profile(uuid), ironvale_private.save_profile(uuid,jsonb,bigint) to authenticated;
revoke all on function public.ironvale_get_club(), public.ironvale_create_club(text,jsonb),
  public.ironvale_create_invite(), public.ironvale_join_club(text), public.ironvale_rename_profile(uuid,text,text),
  public.ironvale_read_profile(uuid), public.ironvale_save_profile(uuid,jsonb,bigint) from public, anon, authenticated, service_role;
grant execute on function public.ironvale_get_club(), public.ironvale_create_club(text,jsonb),
  public.ironvale_create_invite(), public.ironvale_join_club(text), public.ironvale_rename_profile(uuid,text,text),
  public.ironvale_read_profile(uuid), public.ironvale_save_profile(uuid,jsonb,bigint) to authenticated;

comment on table public.ironvale_profiles is 'Exactly four named slots per trusted group. All authorized devices in that group may select all four; separate groups remain isolated.';
comment on table public.ironvale_profile_state is 'Revision-checked profile snapshots. Profile selection never changes technical Auth identity. Legacy user_state remains untouched.';
comment on table ironvale_private.invites is 'Only a SHA-256 digest is stored; the 160-bit random code is returned once and expires in 20 minutes. Redemption is atomic and single-use.';
comment on table public.exercise_catalog is 'Shared exercise definitions only. Public read access contains no profile data or training histories.';
notify pgrst, 'reload schema';
commit;
