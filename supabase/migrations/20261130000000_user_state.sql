-- Passo v1: account snapshot + optimistic concurrency, applied once by migrations.
-- Non-destructive initial migration. Existing name collisions deliberately fail.
-- Sources and deployment assumptions: docs/DATABASE.md.
begin;

create schema if not exists extensions;
create extension if not exists pg_jsonschema with schema extensions;
do $extension$
begin
  if not exists (
    select 1 from pg_catalog.pg_extension as e
    join pg_catalog.pg_namespace as n on n.oid = e.extnamespace
    where e.extname = 'pg_jsonschema' and n.nspname = 'extensions'
  ) then
    raise exception using errcode = '55000', message = 'pg_jsonschema_must_be_installed_in_extensions';
  end if;
end;
$extension$;
create schema passo_private;
revoke all on schema passo_private from public, anon, authenticated, service_role;
grant usage on schema passo_private to authenticated;
alter default privileges in schema passo_private revoke execute on functions from public;

create function passo_private.app_state_schema()
returns json
language sql
immutable
set search_path = ''
as $function$
  select $schema$
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "Passo app state v1",
  "type": "object",
  "required": [
    "version",
    "demo",
    "profile",
    "plans",
    "sessions",
    "draft"
  ],
  "additionalProperties": false,
  "properties": {
    "version": {
      "const": 1
    },
    "demo": {
      "type": "boolean"
    },
    "profile": {
      "type": "object",
      "required": [
        "name",
        "mainPlanId"
      ],
      "additionalProperties": true,
      "properties": {
        "name": {
          "type": "string",
          "maxLength": 200
        },
        "mainPlanId": {
          "anyOf": [
            {
              "$ref": "#/definitions/id"
            },
            {
              "type": "null"
            }
          ]
        },
        "preferences": {
          "type": "object",
          "additionalProperties": true,
          "properties": {
            "theme": {
              "enum": [
                "auto",
                "dark",
                "light"
              ]
            }
          }
        }
      }
    },
    "plans": {
      "type": "array",
      "maxItems": 100,
      "items": {
        "$ref": "#/definitions/plan"
      }
    },
    "sessions": {
      "type": "array",
      "maxItems": 2000,
      "items": {
        "allOf": [
          {
            "$ref": "#/definitions/session"
          },
          {
            "properties": {
              "status": {
                "enum": [
                  "complete",
                  "partial"
                ]
              }
            }
          }
        ]
      }
    },
    "draft": {
      "anyOf": [
        {
          "type": "null"
        },
        {
          "allOf": [
            {
              "$ref": "#/definitions/session"
            },
            {
              "properties": {
                "status": {
                  "const": "draft"
                }
              }
            }
          ]
        }
      ]
    }
  },
  "definitions": {
    "id": {
      "type": "string",
      "pattern": "^[A-Za-z0-9_-]{1,200}$"
    },
    "timestamp": {
      "type": "string",
      "maxLength": 40,
      "pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\\.[0-9]{1,9})?(Z|[+-][0-9]{2}:[0-9]{2})$"
    },
    "actual": {
      "type": "object",
      "required": [
        "load",
        "reps",
        "rir",
        "done"
      ],
      "additionalProperties": true,
      "properties": {
        "load": {
          "type": [
            "number",
            "null"
          ],
          "minimum": 0,
          "maximum": 2000
        },
        "reps": {
          "type": [
            "integer",
            "null"
          ],
          "minimum": 0,
          "maximum": 1000
        },
        "rir": {
          "type": [
            "number",
            "null"
          ],
          "minimum": 0,
          "maximum": 10
        },
        "done": {
          "type": "boolean"
        }
      }
    },
    "exercise": {
      "type": "object",
      "required": [
        "id",
        "key",
        "name",
        "variant",
        "sets",
        "min",
        "max",
        "load",
        "mode",
        "unit",
        "step",
        "rir",
        "rest",
        "note"
      ],
      "properties": {
        "id": {
          "$ref": "#/definitions/id"
        },
        "key": {
          "$ref": "#/definitions/id"
        },
        "name": {
          "type": "string",
          "maxLength": 200,
          "minLength": 1,
          "pattern": "\\S"
        },
        "variant": {
          "type": "string",
          "maxLength": 200
        },
        "sets": {
          "type": "integer",
          "minimum": 1,
          "maximum": 12
        },
        "min": {
          "type": "integer",
          "minimum": 1,
          "maximum": 1000
        },
        "max": {
          "type": "integer",
          "minimum": 1,
          "maximum": 1000
        },
        "load": {
          "type": [
            "number",
            "null"
          ],
          "minimum": 0,
          "maximum": 2000
        },
        "mode": {
          "enum": [
            "weight",
            "body",
            "assist",
            "time"
          ]
        },
        "unit": {
          "enum": [
            "kg-total",
            "kg-each",
            "sec",
            "body"
          ]
        },
        "step": {
          "type": "number",
          "exclusiveMinimum": 0,
          "maximum": 100
        },
        "rir": {
          "type": "number",
          "minimum": 0,
          "maximum": 10
        },
        "rest": {
          "type": "number",
          "minimum": 0,
          "maximum": 1800
        },
        "note": {
          "type": "string",
          "maxLength": 10000
        }
      },
      "additionalProperties": true,
      "anyOf": [
        {
          "properties": {
            "mode": {
              "enum": [
                "weight",
                "assist"
              ]
            },
            "unit": {
              "enum": [
                "kg-total",
                "kg-each"
              ]
            }
          }
        },
        {
          "properties": {
            "mode": {
              "const": "body"
            },
            "unit": {
              "const": "body"
            }
          }
        },
        {
          "properties": {
            "mode": {
              "const": "time"
            },
            "unit": {
              "const": "sec"
            }
          }
        }
      ]
    },
    "sessionExercise": {
      "allOf": [
        {
          "$ref": "#/definitions/exercise"
        },
        {
          "type": "object",
          "required": [
            "actual",
            "technique",
            "pain"
          ],
          "properties": {
            "actual": {
              "type": "array",
              "maxItems": 12,
              "items": {
                "$ref": "#/definitions/actual"
              }
            },
            "technique": {
              "enum": [
                "unknown",
                "ok",
                "hard"
              ]
            },
            "pain": {
              "type": "boolean"
            }
          }
        }
      ]
    },
    "session": {
      "type": "object",
      "required": [
        "id",
        "planId",
        "planName",
        "dayId",
        "dayName",
        "startedAt",
        "endedAt",
        "status",
        "advance",
        "exercises"
      ],
      "properties": {
        "id": {
          "$ref": "#/definitions/id"
        },
        "planId": {
          "anyOf": [
            {
              "$ref": "#/definitions/id"
            },
            {
              "type": "null"
            }
          ]
        },
        "planName": {
          "type": "string",
          "maxLength": 200
        },
        "dayId": {
          "anyOf": [
            {
              "$ref": "#/definitions/id"
            },
            {
              "type": "null"
            }
          ]
        },
        "dayName": {
          "type": "string",
          "maxLength": 200
        },
        "startedAt": {
          "$ref": "#/definitions/timestamp"
        },
        "endedAt": {
          "anyOf": [
            {
              "$ref": "#/definitions/timestamp"
            },
            {
              "type": "null"
            }
          ]
        },
        "status": {
          "enum": [
            "draft",
            "complete",
            "partial"
          ]
        },
        "advance": {
          "type": "boolean"
        },
        "exercises": {
          "type": "array",
          "maxItems": 30,
          "items": {
            "$ref": "#/definitions/sessionExercise"
          }
        }
      },
      "additionalProperties": true
    },
    "day": {
      "type": "object",
      "required": [
        "id",
        "name",
        "exercises"
      ],
      "additionalProperties": true,
      "properties": {
        "id": {
          "$ref": "#/definitions/id"
        },
        "name": {
          "type": "string",
          "maxLength": 200,
          "minLength": 1,
          "pattern": "\\S"
        },
        "exercises": {
          "type": "array",
          "minItems": 1,
          "maxItems": 30,
          "items": {
            "$ref": "#/definitions/exercise"
          }
        }
      }
    },
    "plan": {
      "type": "object",
      "required": [
        "id",
        "name",
        "revision",
        "days"
      ],
      "additionalProperties": true,
      "properties": {
        "id": {
          "$ref": "#/definitions/id"
        },
        "name": {
          "type": "string",
          "maxLength": 200,
          "minLength": 1,
          "pattern": "\\S"
        },
        "revision": {
          "type": "integer",
          "minimum": 1,
          "maximum": 9007199254740991
        },
        "days": {
          "type": "array",
          "minItems": 1,
          "maxItems": 14,
          "items": {
            "$ref": "#/definitions/day"
          }
        }
      }
    }
  }
}
  $schema$::json;
$function$;

-- Calendar validity is checked explicitly; JSON Schema format handling is not
-- relied on. Explicit offsets make comparison independent of session timezone.
create function passo_private.is_iso_timestamp(p_value text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $function$
begin
  if p_value is null or p_value !~ '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]{1,9})?(Z|[+-][0-9]{2}:[0-5][0-9])$' then
    return false;
  end if;
  perform p_value::timestamptz;
  return true;
exception
  when invalid_datetime_format or datetime_field_overflow or invalid_time_zone_displacement_value then
    return false;
end;
$function$;

create function passo_private.is_valid_app_state(p_state jsonb)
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
begin
  if p_state is null or pg_catalog.jsonb_typeof(p_state) <> 'object'
     or pg_catalog.octet_length(p_state::text) > 4194304 then
    return false;
  end if;
  if not extensions.jsonb_matches_schema(passo_private.app_state_schema(), p_state) then
    return false;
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

create table public.user_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null,
  revision bigint not null default 1,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint user_state_revision_valid check (revision between 1 and 9007199254740991),
  constraint user_state_size_valid check (pg_catalog.octet_length(state::text) <= 4194304),
  constraint user_state_document_valid check (passo_private.is_valid_app_state(state))
);

alter table public.user_state enable row level security;
alter table public.user_state force row level security;
revoke all on table public.user_state from public, anon, authenticated;
grant select on table public.user_state to authenticated;

create policy user_state_select_own
on public.user_state for select to authenticated
using ((select auth.uid()) = user_id);

-- Auth anonymous users also carry the authenticated database role. Keeping this
-- guard restrictive prevents future permissive SELECT policies bypassing it.
create policy user_state_permanent_accounts
on public.user_state as restrictive for all to authenticated
using (((select auth.jwt()) ->> 'is_anonymous') is distinct from 'true')
with check (((select auth.jwt()) ->> 'is_anonymous') is distinct from 'true');

create function passo_private.save_user_state(p_state jsonb, p_expected_revision bigint)
returns table (state jsonb, revision bigint, updated_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null
     or ((auth.jwt() ->> 'is_anonymous') = 'true')
     or not exists (
       select 1 from auth.users as u
       where u.id = v_user_id and not coalesce(u.is_anonymous, false)
     ) then
    raise exception using errcode = '28000', message = 'permanent_authentication_required';
  end if;
  if p_expected_revision is null or p_expected_revision < 0 or p_expected_revision >= 9007199254740991 then
    raise exception using errcode = '22023', message = 'invalid_expected_revision';
  end if;
  if p_state is null then
    raise exception using errcode = '22023', message = 'invalid_app_state';
  end if;
  if pg_catalog.octet_length(p_state::text) > 4194304 then
    raise exception using errcode = '22001', message = 'app_state_too_large', detail = 'Maximum snapshot size: 4194304 UTF-8 bytes after JSONB serialization.';
  end if;

  if p_expected_revision = 0 then
    return query
      insert into public.user_state as target (user_id, state, revision, created_at, updated_at)
      values (v_user_id, p_state, 1, pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp())
      on conflict (user_id) do nothing
      returning target.state, target.revision, target.updated_at;
  else
    -- The revision predicate is checked atomically by UPDATE. Concurrent writers
    -- at the same revision cannot both succeed, even if both read it earlier.
    return query
      update public.user_state as target
      set state = p_state,
          revision = target.revision + 1,
          updated_at = pg_catalog.clock_timestamp()
      where target.user_id = v_user_id and target.revision = p_expected_revision
      returning target.state, target.revision, target.updated_at;
  end if;

  if not found then
    raise exception using
      errcode = 'PT409',
      message = 'state_revision_conflict',
      detail = 'The snapshot changed or the expected initial state no longer applies.',
      hint = 'Read your latest snapshot and resolve the conflict explicitly before retrying.';
  end if;
exception
  when check_violation or not_null_violation then
    -- Avoid including the rejected document in an API error or a client log.
    raise exception using
      errcode = '22023', message = 'invalid_app_state',
      detail = 'State must match Passo schema version 1 and its documented limits.';
end;
$function$;

-- The public Data API entry point is INVOKER. Only the narrowly scoped helper
-- in the non-exposed schema elevates privileges and it always derives ownership
-- from the verified JWT, never from a function parameter or JSON property.
create function public.save_user_state(p_state jsonb, p_expected_revision bigint)
returns table (state jsonb, revision bigint, updated_at timestamptz)
language sql
security invoker
set search_path = ''
as $function$
  select saved.state, saved.revision, saved.updated_at
  from passo_private.save_user_state(p_state, p_expected_revision) as saved;
$function$;

revoke all on all functions in schema passo_private from public, anon, authenticated, service_role;
grant execute on function passo_private.save_user_state(jsonb, bigint) to authenticated;
revoke all on function public.save_user_state(jsonb, bigint) from public, anon, authenticated, service_role;
grant execute on function public.save_user_state(jsonb, bigint) to authenticated;

comment on table public.user_state is
  'One validated application snapshot per permanent Auth user; writes only through the CAS RPC. This is not append-only session history.';
comment on column public.user_state.revision is
  'Server revision for compare-and-swap. New clients use expected revision 0 only when no row exists.';
comment on function public.save_user_state(jsonb, bigint) is
  'Authenticated snapshot CAS: returns state/revision/updated_at; PT409 denotes a concurrent modification. Owner and timestamps are server-assigned.';

notify pgrst, 'reload schema';
commit;
