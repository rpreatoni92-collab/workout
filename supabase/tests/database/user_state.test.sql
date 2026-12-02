-- Run only against the local/CI database: supabase test db.
-- Test identities and all changes are rolled back; no account is seeded.
begin;
create extension if not exists pgtap with schema extensions;
create schema passo_test;
grant usage on schema passo_test to authenticated, anon;

create function passo_test.empty_state(p_name text default 'Test')
returns jsonb language sql immutable set search_path = '' as $fn$
  select pg_catalog.jsonb_set($fixture${"version": 1, "demo": false, "profile": {"name": "Test", "mainPlanId": null}, "plans": [], "sessions": [], "draft": null}$fixture$::jsonb, '{profile,name}', pg_catalog.to_jsonb(p_name));
$fn$;
create function passo_test.example_state()
returns jsonb language sql immutable set search_path = '' as $fn$
  select $fixture${"version": 1, "demo": false, "profile": {"name": "Test", "mainPlanId": "p1"}, "plans": [{"id": "p1", "name": "Scheda personale", "revision": 1, "days": [{"id": "d1", "name": "Giorno 1", "exercises": [{"id": "ex1", "key": "exercise1", "name": "Esercizio personale", "variant": "", "sets": 1, "min": 8, "max": 12, "load": 20, "mode": "weight", "unit": "kg-total", "step": 1, "rir": 2, "rest": 90, "note": ""}]}]}], "sessions": [{"id": "s1", "planId": "p1", "planName": "Scheda personale", "dayId": "d1", "dayName": "Giorno 1", "startedAt": "2026-11-29T10:00:00Z", "endedAt": "2026-11-29T11:00:00Z", "status": "complete", "advance": true, "exercises": [{"id": "ex1", "key": "exercise1", "name": "Esercizio personale", "variant": "", "sets": 1, "min": 8, "max": 12, "load": 20, "mode": "weight", "unit": "kg-total", "step": 1, "rir": 2, "rest": 90, "note": "", "actual": [{"load": 20, "reps": 12, "rir": 2, "done": true}], "technique": "ok", "pain": false}]}], "draft": null}$fixture$::jsonb;
$fn$;
grant execute on all functions in schema passo_test to authenticated, anon;

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, is_anonymous)
values
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'alice-passo-test@example.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), false),
  ('22222222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'bob-passo-test@example.invalid', '', now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), false),
  ('33333333-3333-4333-8333-333333333333', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, '', null, '{}', '{}', now(), now(), true);

select extensions.plan(86);

select extensions.has_table('public', 'user_state', 'user_state exists');

select extensions.col_is_pk('public', 'user_state', 'user_id', 'one row per Auth owner');

select extensions.ok((select relrowsecurity from pg_catalog.pg_class where oid = 'public.user_state'::regclass), 'RLS enabled');

select extensions.ok((select relforcerowsecurity from pg_catalog.pg_class where oid = 'public.user_state'::regclass), 'RLS forced');

select extensions.is((select count(*) from pg_catalog.pg_policies where schemaname='public' and tablename='user_state'), 2::bigint, 'only owner and permanent-account policies exist');

select extensions.ok(not pg_catalog.has_table_privilege('anon', 'public.user_state', 'SELECT'), 'anon has no table read grant');

select extensions.ok(pg_catalog.has_table_privilege('authenticated', 'public.user_state', 'SELECT'), 'authenticated can request reads');

select extensions.ok(not pg_catalog.has_table_privilege('authenticated', 'public.user_state', 'INSERT'), 'authenticated cannot directly insert');

select extensions.ok(not pg_catalog.has_table_privilege('authenticated', 'public.user_state', 'UPDATE'), 'authenticated cannot directly update');

select extensions.ok(not pg_catalog.has_table_privilege('authenticated', 'public.user_state', 'DELETE'), 'authenticated cannot directly delete');

select extensions.ok(not pg_catalog.has_table_privilege('authenticated', 'public.user_state', 'TRUNCATE'), 'authenticated cannot directly truncate');

select extensions.ok(not (select prosecdef from pg_catalog.pg_proc where oid='public.save_user_state(jsonb,bigint)'::regprocedure), 'public RPC is security invoker');

select extensions.ok((select prosecdef from pg_catalog.pg_proc where oid='passo_private.save_user_state(jsonb,bigint)'::regprocedure), 'elevated helper is private');

select extensions.ok(not pg_catalog.has_function_privilege('anon', 'public.save_user_state(jsonb,bigint)', 'EXECUTE'), 'anon cannot execute public RPC');

select extensions.ok(not pg_catalog.has_function_privilege('authenticated', 'passo_private.is_valid_app_state(jsonb)', 'EXECUTE'), 'validation helpers are not client APIs');

reset role;
set local role authenticated;
set local "request.jwt.claim.sub" = '11111111-1111-4111-8111-111111111111';
set local "request.jwt.claims" = '{"role": "authenticated", "sub": "11111111-1111-4111-8111-111111111111", "is_anonymous": false}';

select extensions.is((select count(*) from public.user_state), 0::bigint, 'new Alice has no snapshot');

select extensions.lives_ok($sql$select * from public.save_user_state(passo_test.empty_state('Alice'), 0)$sql$, 'Alice creates her initial snapshot');

select extensions.is((select revision from public.user_state), 1::bigint, 'initial revision is server-assigned');

select extensions.is((select user_id::text from public.user_state), '11111111-1111-4111-8111-111111111111', 'owner comes from JWT');

select extensions.ok((select updated_at >= created_at and updated_at <= clock_timestamp() from public.user_state), 'server timestamps are assigned');

select extensions.throws_ok($sql$insert into public.user_state(user_id,state) values ('22222222-2222-4222-8222-222222222222', passo_test.empty_state('forged'))$sql$, '42501', null, 'direct owner forgery denied');

select extensions.throws_ok($sql$update public.user_state set revision=900 where user_id=auth.uid()$sql$, '42501', null, 'direct revision forgery denied');

select extensions.throws_ok($sql$delete from public.user_state where user_id=auth.uid()$sql$, '42501', null, 'direct delete denied');

select extensions.throws_ok($sql$select * from public.save_user_state(passo_test.empty_state('forged') || '{"user_id":"22222222-2222-4222-8222-222222222222"}'::jsonb, 1)$sql$, '22023', 'invalid_app_state', 'forged envelope owner is rejected');

select extensions.throws_ok($sql$select * from public.save_user_state(passo_test.empty_state(), 0)$sql$, 'PT409', 'state_revision_conflict', 'second initial write conflicts');

select extensions.lives_ok($sql$select * from public.save_user_state(passo_test.empty_state('Alice updated'), 1)$sql$, 'matching revision updates');

select extensions.is((select revision from public.user_state), 2::bigint, 'successful update increments revision');

select extensions.throws_ok($sql$select * from public.save_user_state(passo_test.empty_state('stale client'), 1)$sql$, 'PT409', 'state_revision_conflict', 'stale second writer conflicts');

select extensions.is((select state #>> '{profile,name}' from public.user_state), 'Alice updated', 'conflict never silently overwrites');

select extensions.throws_ok($sql$select * from public.save_user_state(passo_test.empty_state(), -1)$sql$, '22023', 'invalid_expected_revision', 'negative revision rejected');

select extensions.throws_ok($sql$select * from public.save_user_state(null, 2)$sql$, '22023', 'invalid_app_state', 'null document rejected');

select extensions.throws_ok($sql$select * from public.save_user_state(jsonb_set(passo_test.empty_state(), '{profile,padding}', to_jsonb(repeat('x',4194305))), 2)$sql$, '22001', 'app_state_too_large', 'oversized document rejected before writing');

reset role;
set local role authenticated;
set local "request.jwt.claim.sub" = '22222222-2222-4222-8222-222222222222';
set local "request.jwt.claims" = '{"role": "authenticated", "sub": "22222222-2222-4222-8222-222222222222", "is_anonymous": false}';

select extensions.is((select count(*) from public.user_state), 0::bigint, 'Bob cannot enumerate Alice snapshot');

select extensions.is((select count(*) from public.user_state where user_id='11111111-1111-4111-8111-111111111111'), 0::bigint, 'explicit Alice filter remains isolated');

select extensions.throws_ok($sql$select * from public.save_user_state(passo_test.empty_state('Bob'), 2)$sql$, 'PT409', 'state_revision_conflict', 'Bob cannot use Alice revision to create a row');

select extensions.lives_ok($sql$select * from public.save_user_state(passo_test.empty_state('Bob'), 0)$sql$, 'Bob creates independent snapshot');

select extensions.is((select count(*) from public.user_state), 1::bigint, 'Bob sees exactly his own row');

select extensions.is((select state #>> '{profile,name}' from public.user_state), 'Bob', 'Bob receives only his own payload');

reset role;
set local role authenticated;
set local "request.jwt.claim.sub" = '11111111-1111-4111-8111-111111111111';
set local "request.jwt.claims" = '{"role": "authenticated", "sub": "11111111-1111-4111-8111-111111111111", "is_anonymous": false}';

select extensions.is((select count(*) from public.user_state), 1::bigint, 'Alice still sees only herself after Bob joins');

select extensions.is((select revision from public.user_state), 2::bigint, 'Bob save does not change Alice revision');

reset role;
set local role anon;
set local "request.jwt.claim.sub" = '';
set local "request.jwt.claims" = '{"role": "anon"}';

select extensions.throws_ok($sql$select * from public.user_state$sql$, '42501', null, 'unauthenticated read denied');

select extensions.throws_ok($sql$select * from public.save_user_state(passo_test.empty_state(),0)$sql$, '42501', null, 'unauthenticated RPC denied');

select extensions.throws_ok($sql$select * from passo_private.save_user_state(passo_test.empty_state(),0)$sql$, '42501', null, 'private helper is not an anonymous bypass');

reset role;
set local role authenticated;
set local "request.jwt.claim.sub" = '';
set local "request.jwt.claims" = '{"role": "authenticated"}';

select extensions.throws_ok($sql$select * from public.save_user_state(passo_test.empty_state(),0)$sql$, '28000', 'permanent_authentication_required', 'authenticated role without a subject is rejected');

reset role;
set local role authenticated;
set local "request.jwt.claim.sub" = '11111111-1111-4111-8111-111111111111';
set local "request.jwt.claims" = '{"role": "authenticated", "sub": "11111111-1111-4111-8111-111111111111", "is_anonymous": true}';

select extensions.is((select count(*) from public.user_state), 0::bigint, 'restrictive policy hides rows for anonymous Auth claim');

select extensions.throws_ok($sql$select * from public.save_user_state(passo_test.empty_state(),2)$sql$, '28000', 'permanent_authentication_required', 'anonymous Auth claim cannot write');

reset role;
set local role authenticated;
set local "request.jwt.claim.sub" = '33333333-3333-4333-8333-333333333333';
set local "request.jwt.claims" = '{"role": "authenticated", "sub": "33333333-3333-4333-8333-333333333333", "is_anonymous": false}';

select extensions.throws_ok($sql$select * from public.save_user_state(passo_test.empty_state(),0)$sql$, '28000', 'permanent_authentication_required', 'actual anonymous account cannot bypass with missing/false claim');

reset role;

select extensions.ok(passo_private.is_valid_app_state(passo_test.empty_state()), 'empty personal archive is valid');

select extensions.ok(passo_private.is_valid_app_state(passo_test.example_state()), 'personal plan plus completed snapshot is valid');

select extensions.ok(passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{profile,preferences}', '{"theme":"dark"}')), 'optional theme preferences are supported');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{profile,preferences}', '{"theme":"invalid"}')), 'unknown theme value rejected');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{version}', '2')), 'unknown schema version rejected');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{profile,mainPlanId}', '"missing"')), 'main plan must exist');

select extensions.ok(passo_private.is_valid_app_state(jsonb_set(jsonb_set(passo_test.example_state(), '{plans}', '[]'), '{profile,mainPlanId}', 'null')), 'historic sessions survive deletion of their original plan');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{plans,0,days,0,exercises,0,id}', '"unsafe-id-with-quote\""')), 'unsafe identifiers rejected');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{plans,0,days,0,exercises,0,id}', '"d1"')), 'duplicate identifiers within a plan rejected');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{plans,0,days,0,exercises,0,min}', '13')), 'minimum cannot exceed maximum');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{plans,0,days,0,exercises,0,sets}', '13')), 'more than twelve sets rejected');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{plans,0,days,0,exercises,0,load}', '2001')), 'load field limit enforced');

select extensions.ok(passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{plans,0,days,0,exercises,0,load}', 'null')), 'unassigned planned load remains valid');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{plans,0,days,0,exercises,0,rest}', '1801')), 'rest field limit enforced');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{plans,0,days,0,exercises,0,unit}', '"sec"')), 'mode and measurement must agree');

select extensions.ok(passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{plans,0,days,0,exercises,0,rir}', '2.5')), 'finite fractional RIR remains supported');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{sessions,0,exercises,0,actual,0,done}', 'false')), 'complete session cannot contain unfinished sets');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{sessions,0,exercises,0,actual}', '[]')), 'complete session cannot omit required sets');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{sessions,0,exercises,0,actual,0,load}', 'null')), 'completed weight set requires load');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{sessions,0,exercises,0,actual,0,reps}', 'null')), 'completed set requires repetitions');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{sessions,0,status}', '"draft"')), 'drafts cannot live in saved history');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(jsonb_set(passo_test.example_state(), '{sessions,0,status}', '"partial"'), '{sessions,0,exercises,0,actual,0,done}', 'false')), 'partial history requires at least one completed set');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{sessions,0,startedAt}', '"2026-02-30T10:00:00Z"')), 'impossible calendar dates rejected');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{sessions,0,endedAt}', '"2026-11-29T09:00:00Z"')), 'finish cannot precede start');

select extensions.ok(passo_private.is_valid_app_state(jsonb_set(passo_test.empty_state(), '{draft}', $json${"id": "open1", "planId": null, "planName": "Libero", "dayId": null, "dayName": "Allenamento libero", "startedAt": "2026-11-29T10:00:00Z", "endedAt": null, "status": "draft", "advance": false, "exercises": []}$json$::jsonb)), 'open free session can have no exercises');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{plans}', (select jsonb_agg(jsonb_set(passo_test.example_state() #> '{plans,0}', '{id}', to_jsonb('p' || n))) from generate_series(1,101) n))), 'maximum one hundred plans enforced');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{sessions}', (select jsonb_agg(jsonb_set(passo_test.example_state() #> '{sessions,0}', '{id}', to_jsonb('session' || n))) from generate_series(1,2001) n))), 'maximum two thousand sessions enforced');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{plans,0,days}', (select jsonb_agg(jsonb_set(jsonb_set(passo_test.example_state() #> '{plans,0,days,0}', '{id}', to_jsonb('day' || n)), '{exercises,0,id}', to_jsonb('exercise' || n))) from generate_series(1,15) n))), 'maximum fourteen days enforced');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{plans,0,days,0,exercises}', (select jsonb_agg(jsonb_set(passo_test.example_state() #> '{plans,0,days,0,exercises,0}', '{id}', to_jsonb('exercise' || n))) from generate_series(1,31) n))), 'maximum thirty exercises per day enforced');

select extensions.ok(not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{sessions,0,exercises}', (select jsonb_agg(jsonb_set(passo_test.example_state() #> '{sessions,0,exercises,0}', '{id}', to_jsonb('exercise' || n))) from generate_series(1,31) n))), 'maximum thirty exercises per session enforced');

reset role;
set local role authenticated;
set local "request.jwt.claim.sub" = '11111111-1111-4111-8111-111111111111';
set local "request.jwt.claims" = '{"role": "authenticated", "sub": "11111111-1111-4111-8111-111111111111", "is_anonymous": false}';

select extensions.lives_ok($sql$select * from public.save_user_state(passo_test.example_state(),2)$sql$, 'rich imported snapshot saves through RPC');

select extensions.is((select revision from public.user_state),3::bigint,'rich save advances server revision');

select extensions.is((select state #>> '{sessions,0,exercises,0,name}' from public.user_state),'Esercizio personale','personal exercise survives cloud roundtrip');

reset role;

select extensions.is((select count(*) from public.user_state),2::bigint,'only two permanent accounts own snapshots');

select extensions.is((select count(*) from public.user_state where user_id='33333333-3333-4333-8333-333333333333'),0::bigint,'no anonymous account snapshot was created');

select extensions.ok(
  not passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{sessions,0,startedAt}', '"2026-11-29T10:00:00+99:00"')),
  'invalid timezone displacement returns false instead of raising'
);
select extensions.ok(
  passo_private.is_valid_app_state(jsonb_set(passo_test.example_state(), '{sessions,0,exercises,0,sets}', '1.0')),
  'JSON integer-valued decimal is accepted consistently'
);

set local role authenticated;
set local "request.jwt.claim.sub" = '11111111-1111-4111-8111-111111111111';
set local "request.jwt.claims" = '{"role":"authenticated","sub":"11111111-1111-4111-8111-111111111111","is_anonymous":false}';
select extensions.throws_ok(
  $sql$select * from public.save_user_state(jsonb_set(passo_test.example_state(), '{sessions,0,startedAt}', '"2026-11-29T10:00:00+99:00"'), 3)$sql$,
  '22023', 'invalid_app_state', 'RPC normalizes an invalid timezone without exposing the document'
);
select extensions.lives_ok(
  $sql$select * from public.save_user_state(jsonb_set(passo_test.example_state(), '{sessions,0,exercises,0,sets}', '1.0'), 3)$sql$,
  'RPC accepts integer-valued decimal set counts'
);
reset role;

select * from extensions.finish();
rollback;
