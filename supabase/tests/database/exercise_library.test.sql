-- IRONVALE v2 regression tests. Run after all migrations with supabase test db.
-- Fixtures, Auth users and snapshots are local to this rolled-back transaction.
begin;
create extension if not exists pgtap with schema extensions;
create schema ironvale_test;
grant usage on schema ironvale_test to authenticated, anon;

create function ironvale_test.empty_v1()
returns jsonb language sql immutable set search_path = '' as $fn$
  select '{"version":1,"demo":false,"profile":{"name":"Test","mainPlanId":null},"plans":[],"sessions":[],"draft":null}'::jsonb;
$fn$;

create function ironvale_test.definition(p_id text default 'lib-one', p_key text default 'move-one')
returns jsonb language sql immutable set search_path = '' as $fn$
  select '{"name":"Esercizio personale","variant":"","mode":"weight","unit":"kg-total","sets":1,"min":8,"max":12,"load":20,"step":1,"rir":2,"rest":90,"note":""}'::jsonb
    || pg_catalog.jsonb_build_object('id',p_id,'key',p_key,'aliases',pg_catalog.jsonb_build_array(p_key));
$fn$;

create function ironvale_test.empty_v2()
returns jsonb language sql immutable set search_path = '' as $fn$
  select ironvale_test.empty_v1() || '{"version":2,"exercises":[]}'::jsonb;
$fn$;

create function ironvale_test.unused_v2()
returns jsonb language sql immutable set search_path = '' as $fn$
  select pg_catalog.jsonb_set(ironvale_test.empty_v2(), '{exercises}', pg_catalog.jsonb_build_array(ironvale_test.definition()));
$fn$;

create function ironvale_test.example_v2()
returns jsonb language plpgsql immutable set search_path = '' as $fn$
declare
  v_definition jsonb := pg_catalog.jsonb_set(ironvale_test.definition(), '{aliases}', '["move-one","legacy-one"]'::jsonb);
  v_placement jsonb := (ironvale_test.definition() - 'aliases') || '{"id":"ex-one","key":"legacy-one"}'::jsonb;
  v_snapshot jsonb;
  v_plan jsonb;
  v_session jsonb;
begin
  v_snapshot := v_placement || '{"name":"Nome storico originale","actual":[{"load":20,"reps":12,"rir":2,"done":true}],"technique":"ok","pain":false}'::jsonb;
  v_plan := pg_catalog.jsonb_build_object('id','plan-one','name','Prima scheda','revision',1,
    'days',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','day-one','name','Giorno 1','exercises',pg_catalog.jsonb_build_array(v_placement))));
  v_session := pg_catalog.jsonb_build_object('id','session-one','planId','plan-one','planName','Prima scheda',
    'dayId','day-one','dayName','Giorno 1','startedAt','2026-12-01T10:00:00Z','endedAt','2026-12-01T11:00:00Z',
    'status','complete','advance',true,'exercises',pg_catalog.jsonb_build_array(v_snapshot));
  return ironvale_test.empty_v2() || pg_catalog.jsonb_build_object(
    'profile',pg_catalog.jsonb_build_object('name','Alice','mainPlanId','plan-one'),
    'exercises',pg_catalog.jsonb_build_array(v_definition),
    'plans',pg_catalog.jsonb_build_array(v_plan,
      v_plan || pg_catalog.jsonb_build_object('id','plan-two','name','Seconda scheda','days',pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('id','day-two','name','Altro giorno','exercises',pg_catalog.jsonb_build_array(
          v_placement || '{"id":"ex-two","key":"move-one","min":6,"max":10}'::jsonb))))),
    'sessions',pg_catalog.jsonb_build_array(v_session));
end;
$fn$;

create function ironvale_test.example_v1()
returns jsonb language sql immutable set search_path = '' as $fn$
  select (ironvale_test.example_v2() - 'exercises') || '{"version":1}'::jsonb;
$fn$;

create function ironvale_test.draft_v2()
returns jsonb language sql immutable set search_path = '' as $fn$
  select pg_catalog.jsonb_set(ironvale_test.example_v2(), '{draft}',
    (ironvale_test.example_v2() #> '{sessions,0}') || '{"id":"draft-one","status":"draft","endedAt":null}'::jsonb);
$fn$;

grant execute on all functions in schema ironvale_test to authenticated, anon;

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, is_anonymous)
values
  ('44444444-4444-4444-8444-444444444444', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'alice-ironvale-test@example.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), false),
  ('55555555-5555-4555-8555-555555555555', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bob-ironvale-test@example.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), false);

select extensions.plan(66);

-- Both schema versions remain valid; adding the library never requires plans.
select extensions.ok(passo_private.is_valid_app_state(ironvale_test.empty_v1()), 'v1 empty state remains valid');
select extensions.ok(passo_private.is_valid_app_state(ironvale_test.example_v1()), 'v1 plans and history remain valid without a library');
select extensions.ok(passo_private.is_valid_app_state(ironvale_test.empty_v2()), 'v2 empty state is valid');
select extensions.ok(passo_private.is_valid_app_state(ironvale_test.unused_v2()), 'saved personal exercise can exist independently of a plan');
select extensions.ok(passo_private.is_valid_app_state(ironvale_test.example_v2()), 'one definition supports aliases across plans and historical snapshots');
select extensions.ok(passo_private.is_valid_app_state(ironvale_test.draft_v2()), 'draft exercises resolve through the same personal library');
select extensions.ok(passo_private.is_valid_app_state(pg_catalog.jsonb_set(pg_catalog.jsonb_set(ironvale_test.example_v2(),'{plans}','[]'),'{profile,mainPlanId}','null')), 'historical definition survives removal of its old plan');

select extensions.ok(not passo_private.is_valid_app_state(ironvale_test.example_v2() - 'exercises'), 'v2 requires its library');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.empty_v2(),'{exercises}','null')), 'v2 library must be an array');
select extensions.ok(not passo_private.is_valid_app_state(ironvale_test.empty_v1() || '{"exercises":[]}'::jsonb), 'v1 envelope does not silently accept v2 fields');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.example_v2(),'{version}','3')), 'unsupported schema version is rejected');
select extensions.is(passo_private.app_state_schema()::jsonb #>> '{properties,version,const}', '1', 'legacy schema helper still describes v1');
select extensions.is(passo_private.app_state_schema_v2()::jsonb #>> '{properties,version,const}', '2', 'new schema helper describes v2');
select extensions.ok(not pg_catalog.has_function_privilege('authenticated','passo_private.app_state_schema_v2()','EXECUTE'), 'new schema helper is not a client API');
select extensions.ok(not pg_catalog.has_function_privilege('anon','passo_private.app_state_schema_v2()','EXECUTE'), 'new schema helper is not anonymous-accessible');

-- References match exact aliases AND variant/mode/unit, never a similar name.
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.example_v2(),'{plans,0,days,0,exercises,0,key}','"unknown-key"')), 'orphan plan exercise is rejected');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.example_v2(),'{sessions,0,exercises,0,key}','"unknown-key"')), 'orphan historical exercise is rejected');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.draft_v2(),'{draft,exercises,0,key}','"unknown-key"')), 'orphan draft exercise is rejected');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.example_v2(),'{plans,0,days,0,exercises,0,variant}','"Another machine"')), 'different variant does not resolve through the same key');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.example_v2(),'{plans,0,days,0,exercises,0,mode}','"assist"')), 'different mode does not resolve through the same key');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.example_v2(),'{plans,0,days,0,exercises,0,unit}','"kg-each"')), 'different weight unit does not resolve through the same key');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.example_v2(),'{sessions,0,exercises,0,key}','"LEGACY-ONE"')), 'aliases are case-sensitive');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.example_v2(),'{exercises}','[]')), 'referenced definitions cannot disappear from v2');

-- Registry identity and aliases are bounded and unambiguous.
select extensions.ok(not passo_private.is_valid_app_state(ironvale_test.unused_v2() #- '{exercises,0,aliases}'), 'aliases are required');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises,0,aliases}','[]')), 'aliases cannot be empty');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises,0,aliases}','null')), 'aliases cannot be null');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises,0,aliases}','["move-one","move-one"]')), 'duplicate aliases inside one definition are rejected');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises,0,aliases}','["other-key"]')), 'canonical key must remain among aliases');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises,0,aliases}','["move-one","bad quote\""]')), 'unsafe alias characters are rejected');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises,0,aliases}','["move-one",2]')), 'alias must be a string');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises}',pg_catalog.jsonb_build_array(ironvale_test.definition(),ironvale_test.definition('lib-one','other-key')))), 'definition IDs are unique even when aliases differ');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises}',pg_catalog.jsonb_build_array(ironvale_test.definition(),pg_catalog.jsonb_set(ironvale_test.definition('lib-two','other-key'),'{aliases}','["other-key","move-one"]')))), 'two definitions cannot claim one alias with the same signature');
select extensions.ok(passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises}',pg_catalog.jsonb_build_array(ironvale_test.definition(),ironvale_test.definition('lib-two') || '{"variant":"Machine B"}'::jsonb))), 'same alias is allowed for a distinct variant');
select extensions.ok(passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises}',pg_catalog.jsonb_build_array(ironvale_test.definition(),ironvale_test.definition('lib-two') || '{"unit":"kg-each"}'::jsonb))), 'same alias is allowed for a distinct weight unit');
select extensions.ok(passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises}',pg_catalog.jsonb_build_array(ironvale_test.definition(),ironvale_test.definition('lib-two') || '{"mode":"assist"}'::jsonb))), 'same alias is allowed for a distinct mode');
select extensions.ok(passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises,0,aliases}', '["move-one"]'::jsonb || (select pg_catalog.jsonb_agg('alias-' || n) from pg_catalog.generate_series(1,99) n))), 'one hundred aliases are supported');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises,0,aliases}', '["move-one"]'::jsonb || (select pg_catalog.jsonb_agg('alias-' || n) from pg_catalog.generate_series(1,100) n))), 'more than one hundred aliases are rejected');
select extensions.ok(passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.empty_v2(),'{exercises}',(select pg_catalog.jsonb_agg(ironvale_test.definition('lib-' || n,'key-' || n)) from pg_catalog.generate_series(1,1000) n))), 'one thousand saved definitions are supported');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.empty_v2(),'{exercises}',(select pg_catalog.jsonb_agg(ironvale_test.definition('lib-' || n,'key-' || n)) from pg_catalog.generate_series(1,1001) n))), 'more than one thousand definitions are rejected');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises,0,min}','13')), 'definition defaults must have minimum no higher than maximum');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises,0,load}','2001')), 'saved definitions use the existing load limit');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises,0,unit}','"sec"')), 'saved definition mode and unit must agree');
select extensions.ok(not passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises,0,id}','"unsafe id"')), 'saved definition IDs use the existing safe format');
select extensions.ok(passo_private.is_valid_app_state(pg_catalog.jsonb_set(ironvale_test.unused_v2(),'{exercises,0,sets}','1.0')), 'integer-valued JSON decimals remain accepted in definition defaults');

-- The same RPC and policies protect both formats. No owner is supplied by v2.
set local role authenticated;
set local "request.jwt.claim.sub" = '44444444-4444-4444-8444-444444444444';
set local "request.jwt.claims" = '{"role":"authenticated","sub":"44444444-4444-4444-8444-444444444444","is_anonymous":false}';

select extensions.lives_ok($sql$select * from public.save_user_state(ironvale_test.example_v1(),0)$sql$, 'legacy client can still create a v1 snapshot');
select extensions.is((select state from public.user_state),ironvale_test.example_v1(),'saving v1 does not eagerly rewrite the document');
select extensions.lives_ok($sql$select * from public.save_user_state(ironvale_test.example_v2(),1)$sql$, 'upgraded client writes v2 through the unchanged CAS API');
select extensions.is((select revision from public.user_state),2::bigint,'v2 upgrade advances revision once');
select extensions.is((select state -> 'sessions' from public.user_state),ironvale_test.example_v1() -> 'sessions','library upgrade preserves historical snapshots exactly');
select extensions.throws_ok($sql$select * from public.save_user_state(ironvale_test.example_v2(),1)$sql$,'PT409','state_revision_conflict','stale v2 writer cannot overwrite');
select extensions.throws_ok($sql$select * from public.save_user_state(jsonb_set(ironvale_test.example_v2(),'{exercises,0,aliases}','[]'),2)$sql$,'22023','invalid_app_state','invalid v2 aliases produce the existing validation error');
select extensions.is((select revision from public.user_state),2::bigint,'rejected v2 document does not advance revision');
select extensions.throws_ok($sql$select * from public.save_user_state(ironvale_test.example_v2() || '{"user_id":"55555555-5555-4555-8555-555555555555"}'::jsonb,2)$sql$,'22023','invalid_app_state','v2 cannot forge an envelope owner');
select extensions.throws_ok($sql$insert into public.user_state(user_id,state) values ('55555555-5555-4555-8555-555555555555',ironvale_test.example_v2())$sql$,'42501',null,'v2 cannot bypass RPC by inserting another owner');

reset role;
set local role authenticated;
set local "request.jwt.claim.sub" = '55555555-5555-4555-8555-555555555555';
set local "request.jwt.claims" = '{"role":"authenticated","sub":"55555555-5555-4555-8555-555555555555","is_anonymous":false}';

select extensions.is((select count(*) from public.user_state),0::bigint,'Bob cannot enumerate Alice library');
select extensions.is((select count(*) from public.user_state where user_id='44444444-4444-4444-8444-444444444444'),0::bigint,'explicit owner filter cannot expose another library');
select extensions.throws_ok($sql$select * from public.save_user_state(ironvale_test.example_v2(),2)$sql$,'PT409','state_revision_conflict','knowing Alice revision does not let Bob update her state');
select extensions.lives_ok($sql$select * from public.save_user_state(jsonb_set(jsonb_set(ironvale_test.example_v2(),'{profile,name}','"Bob"'),'{exercises,0,name}','"Solo di Bob"'),0)$sql$,'Bob can reuse alias names in his own independent snapshot');
select extensions.is((select user_id::text from public.user_state),'55555555-5555-4555-8555-555555555555','v2 owner is assigned from the authenticated identity');
select extensions.is((select state #>> '{exercises,0,name}' from public.user_state),'Solo di Bob','Bob reads only his own exercise definition');

reset role;
set local role anon;
set local "request.jwt.claim.sub" = '';
set local "request.jwt.claims" = '{"role":"anon"}';
select extensions.throws_ok($sql$select * from public.user_state$sql$,'42501',null,'anonymous readers still cannot access libraries');
select extensions.throws_ok($sql$select * from public.save_user_state(ironvale_test.example_v2(),0)$sql$,'42501',null,'anonymous callers cannot save a v2 library');

reset role;
select extensions.is((select revision from public.user_state where user_id='44444444-4444-4444-8444-444444444444'),2::bigint,'Bob never changes Alice revision');
select extensions.is((select state #>> '{exercises,0,name}' from public.user_state where user_id='44444444-4444-4444-8444-444444444444'),'Esercizio personale','Bob never changes Alice definition');
select extensions.is((select count(*) from pg_catalog.pg_policies where schemaname='public' and tablename='user_state'),2::bigint,'library migration does not add or replace RLS policies');
select extensions.ok(not pg_catalog.has_table_privilege('authenticated','public.user_state','UPDATE'),'direct writes remain revoked after the v2 migration');

select * from extensions.finish();
rollback;
