-- IRONVALE v2: personal exercise library, backward-compatible with v1 snapshots.
-- Apply once after 20261130000000_user_state.sql; do not edit the shipped migration.
-- No stored snapshot, history, owner, revision, policy or RPC contract is rewritten.
-- The client migrates on read and saves v2 through the existing CAS endpoint.
begin;

-- Keep app_state_schema() unchanged as the canonical v1 schema. Building v2 from
-- it preserves every existing field limit and adds only the exercise library.
create function passo_private.app_state_schema_v2()
returns json
language plpgsql
immutable
set search_path = ''
as $function$
declare
  v_schema jsonb := passo_private.app_state_schema()::jsonb;
begin
  v_schema := pg_catalog.jsonb_set(v_schema, '{title}', '"IRONVALE app state v2"'::jsonb);
  v_schema := pg_catalog.jsonb_set(v_schema, '{properties,version}', '{"const":2}'::jsonb);
  v_schema := pg_catalog.jsonb_set(v_schema, '{required}',
    (v_schema -> 'required') || '["exercises"]'::jsonb);
  v_schema := pg_catalog.jsonb_set(v_schema, '{properties,exercises}', $schema$
    {
      "type": "array",
      "maxItems": 1000,
      "items": {"$ref": "#/definitions/libraryExercise"}
    }
  $schema$::jsonb);
  v_schema := pg_catalog.jsonb_set(v_schema, '{definitions,libraryExercise}', $schema$
    {
      "allOf": [
        {"$ref": "#/definitions/exercise"},
        {
          "type": "object",
          "required": ["aliases"],
          "properties": {
            "aliases": {
              "type": "array",
              "minItems": 1,
              "maxItems": 100,
              "uniqueItems": true,
              "items": {"$ref": "#/definitions/id"}
            }
          }
        }
      ]
    }
  $schema$::jsonb);
  return v_schema::json;
end;
$function$;

create or replace function passo_private.is_valid_app_state(p_state jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $function$
declare
  v_plan jsonb;
  v_day jsonb;
  v_exercise jsonb;
  v_session jsonb;
  v_actual jsonb;
  v_plan_ids text[] := array[]::text[];
  v_ids text[];
  v_session_ids text[] := array[]::text[];
  v_done integer;
  v_schema json;
begin
  if p_state is null or pg_catalog.jsonb_typeof(p_state) <> 'object'
     or pg_catalog.octet_length(p_state::text) > 4194304 then
    return false;
  end if;
  v_schema := case when p_state -> 'version' = '2'::jsonb
    then passo_private.app_state_schema_v2()
    else passo_private.app_state_schema()
  end;
  if not extensions.jsonb_matches_schema(v_schema, p_state) then
    return false;
  end if;

  -- A library belongs to this snapshot only: resolving an alias never reads
  -- another user's row or an external/shared catalogue. JSONB tuple equality
  -- is exact and avoids delimiter or text-collation ambiguities.
  if p_state -> 'version' = '2'::jsonb then
    if exists (
      with definitions as materialized (
        select d.value as definition
        from pg_catalog.jsonb_array_elements(p_state -> 'exercises') as d(value)
      ),
      alias_map as materialized (
        select pg_catalog.jsonb_build_array(
          a.value, d.definition ->> 'variant', d.definition ->> 'mode', d.definition ->> 'unit'
        ) as signature
        from definitions as d
        cross join lateral pg_catalog.jsonb_array_elements_text(d.definition -> 'aliases') as a(value)
      ),
      usage_rows as (
        select e.value as exercise
        from pg_catalog.jsonb_array_elements(p_state -> 'plans') as p(value)
        cross join lateral pg_catalog.jsonb_array_elements(p.value -> 'days') as day(value)
        cross join lateral pg_catalog.jsonb_array_elements(day.value -> 'exercises') as e(value)
        union all
        select e.value
        from pg_catalog.jsonb_array_elements(p_state -> 'sessions') as s(value)
        cross join lateral pg_catalog.jsonb_array_elements(s.value -> 'exercises') as e(value)
        union all
        select e.value
        from pg_catalog.jsonb_array_elements(
          case when p_state -> 'draft' = 'null'::jsonb then '[]'::jsonb
            else p_state #> '{draft,exercises}' end
        ) as e(value)
      )
      select 1 from definitions as d
      where (d.definition ->> 'min')::numeric > (d.definition ->> 'max')::numeric
        or not ((d.definition -> 'aliases') ? (d.definition ->> 'key'))
      union all
      select 1 from definitions as d
      group by d.definition -> 'id' having pg_catalog.count(*) > 1
      union all
      select 1 from alias_map as a
      group by a.signature having pg_catalog.count(*) > 1
      union all
      select 1 from usage_rows as u
      where not exists (
        select 1 from alias_map as a
        where a.signature = pg_catalog.jsonb_build_array(
          u.exercise ->> 'key', u.exercise ->> 'variant', u.exercise ->> 'mode', u.exercise ->> 'unit'
        )
      )
    ) then return false; end if;
  end if;

  for v_plan in select value from pg_catalog.jsonb_array_elements(p_state -> 'plans') loop
    if (v_plan ->> 'id') = any(v_plan_ids) then return false; end if;
    v_plan_ids := pg_catalog.array_append(v_plan_ids, v_plan ->> 'id');
    v_ids := array[v_plan ->> 'id'];
    for v_day in select value from pg_catalog.jsonb_array_elements(v_plan -> 'days') loop
      if (v_day ->> 'id') = any(v_ids) then return false; end if;
      v_ids := pg_catalog.array_append(v_ids, v_day ->> 'id');
      for v_exercise in select value from pg_catalog.jsonb_array_elements(v_day -> 'exercises') loop
        if (v_exercise ->> 'id') = any(v_ids) then return false; end if;
        v_ids := pg_catalog.array_append(v_ids, v_exercise ->> 'id');
        if (v_exercise ->> 'min')::numeric > (v_exercise ->> 'max')::numeric then return false; end if;
      end loop;
    end loop;
  end loop;
  if p_state #>> '{profile,mainPlanId}' is not null
     and not ((p_state #>> '{profile,mainPlanId}') = any(v_plan_ids)) then
    return false;
  end if;

  -- Saved sessions may reference deleted plans: their names and targets are
  -- snapshots. Only the main-plan selection is a live reference.
  for v_session in
    select value from pg_catalog.jsonb_array_elements(p_state -> 'sessions')
    union all
    select p_state -> 'draft' where p_state -> 'draft' <> 'null'::jsonb
  loop
    if (v_session ->> 'id') = any(v_session_ids) then return false; end if;
    v_session_ids := pg_catalog.array_append(v_session_ids, v_session ->> 'id');
    if not passo_private.is_iso_timestamp(v_session ->> 'startedAt') then return false; end if;
    if v_session ->> 'status' = 'draft' then
      if v_session -> 'endedAt' <> 'null'::jsonb then return false; end if;
    else
      if not passo_private.is_iso_timestamp(v_session ->> 'endedAt') then return false; end if;
      if (v_session ->> 'endedAt')::timestamptz < (v_session ->> 'startedAt')::timestamptz then return false; end if;
    end if;
    if (v_session ->> 'advance')::boolean
       and ((v_session ->> 'planId') is null or (v_session ->> 'dayId') is null) then
      return false;
    end if;
    if v_session ->> 'status' = 'complete'
       and pg_catalog.jsonb_array_length(v_session -> 'exercises') = 0 then return false; end if;
    v_ids := array[]::text[];
    v_done := 0;
    for v_exercise in select value from pg_catalog.jsonb_array_elements(v_session -> 'exercises') loop
      if (v_exercise ->> 'id') = any(v_ids) then return false; end if;
      v_ids := pg_catalog.array_append(v_ids, v_exercise ->> 'id');
      if (v_exercise ->> 'min')::numeric > (v_exercise ->> 'max')::numeric then return false; end if;
      if v_session ->> 'status' = 'complete'
         and pg_catalog.jsonb_array_length(v_exercise -> 'actual') <> (v_exercise ->> 'sets')::numeric then
        return false;
      end if;
      for v_actual in select value from pg_catalog.jsonb_array_elements(v_exercise -> 'actual') loop
        if (v_actual ->> 'done')::boolean then
          v_done := v_done + 1;
          if v_actual -> 'reps' = 'null'::jsonb then return false; end if;
          if v_exercise ->> 'mode' in ('weight', 'assist')
             and v_actual -> 'load' = 'null'::jsonb then return false; end if;
        elsif v_session ->> 'status' = 'complete' then
          return false;
        end if;
      end loop;
    end loop;
    if v_session ->> 'status' = 'partial' and v_done = 0 then return false; end if;
  end loop;
  return true;
end;
$function$;

-- CREATE OR REPLACE keeps the original validator's owner, privileges and OID,
-- including the existing CHECK dependency. The v1 branch is unchanged; this
-- migration expands the accepted envelope, with no row rewrite or new grants.
revoke all on function passo_private.app_state_schema_v2() from public, anon, authenticated, service_role;

comment on function passo_private.app_state_schema_v2() is
  'Internal v2 JSON Schema derived from the unchanged v1 schema; personal definitions and aliases remain inside the account snapshot.';
comment on function passo_private.is_valid_app_state(jsonb) is
  'Accepts v1 and v2 snapshots. In v2, each plan/history/draft exercise resolves to one personal definition via an exact key alias and variant/mode/unit signature.';

notify pgrst, 'reload schema';
commit;
