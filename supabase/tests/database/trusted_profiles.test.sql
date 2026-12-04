-- Run with supabase test db. All fixtures roll back, including Auth identities.
begin;
create extension if not exists pgtap with schema extensions;
create schema ironvale_trusted_test;
grant usage on schema ironvale_trusted_test to authenticated, anon;
create table ironvale_trusted_test.context (key text primary key, value jsonb not null);
grant select, insert, update on ironvale_trusted_test.context to authenticated;

create function ironvale_trusted_test.empty_v3()
returns jsonb language sql immutable set search_path = '' as $fn$
  select '{"version":3,"demo":false,"profile":{"name":"Test","mainPlanId":null,
    "preferences":{"goal":"hypertrophy","progressionMode":"balanced","qualifyingSessions":2,"targetRpe":8,
      "frequency":3,"restTimer":true,"experience":"intermediate","equipment":["barbell"],"priorities":["chest"],"duration":60,"anatomy":"male"}},
    "plans":[],"sessions":[],"exercises":[],"body":[],"draft":null}'::jsonb;
$fn$;
create function ironvale_trusted_test.sample_v3()
returns jsonb language plpgsql immutable set search_path = '' as $fn$
declare v_ex jsonb := '{"id":"ex-one","key":"bench","name":"Panca piana","variant":"bilanciere","sets":1,
  "min":8,"max":10,"load":60,"mode":"weight","unit":"kg-total","step":2.5,"rir":2,"rest":120,"note":"",
  "catalogId":"iv-bench","primaryMuscles":["chest"],"secondaryMuscles":["triceps"]}'::jsonb;
  v_session jsonb;
begin
  v_session := pg_catalog.jsonb_build_object('id','session-one','planId',null,'dayId',null,'planName','','dayName','Allenamento libero',
    'startedAt','2026-12-03T10:00:00Z','endedAt','2026-12-03T10:10:00Z','status','complete','advance',false,
    'clock','{"accumulatedMs":600000,"runningSince":null,"stoppedAt":"2026-12-03T10:10:00Z"}'::jsonb,
    'exercises',pg_catalog.jsonb_build_array(v_ex || '{"pain":false,"technique":"ok","actual":[{"load":60,"reps":10,"rir":2,"rpe":8,"effortSource":"rpe","note":"Controllata","done":true}]}'::jsonb));
  return ironvale_trusted_test.empty_v3() || pg_catalog.jsonb_build_object('sessions',pg_catalog.jsonb_build_array(v_session),
    'exercises',pg_catalog.jsonb_build_array(v_ex || '{"id":"lib-bench","aliases":["bench"]}'::jsonb),
    'body','[{"id":"body-one","date":"2026-12-03","weightKg":80.5,"waistCm":90,"note":""}]'::jsonb);
end;
$fn$;
create function ironvale_trusted_test.profile_id(p_slot integer default 0)
returns uuid language sql stable set search_path = '' as $fn$
  select (value #>> array['profiles',p_slot::text,'id'])::uuid from ironvale_trusted_test.context where key = 'club';
$fn$;
grant execute on all functions in schema ironvale_trusted_test to authenticated, anon;

insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,is_anonymous)
values
 ('aaaaaaaa-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated',null,'',null,'{}','{}',now(),now(),true),
 ('bbbbbbbb-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated',null,'',null,'{}','{}',now(),now(),true),
 ('cccccccc-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated',null,'',null,'{}','{}',now(),now(),true),
 ('dddddddd-4444-4444-8444-444444444444','00000000-0000-0000-0000-000000000000','authenticated','authenticated',null,'',null,'{}','{}',now(),now(),true),
 ('eeeeeeee-5555-4555-8555-555555555555','00000000-0000-0000-0000-000000000000','authenticated','authenticated','legacy-fixture@example.invalid','',now(),'{"provider":"email","providers":["email"]}','{}',now(),now(),false);

select extensions.plan(82);

-- Schema v3 adds typed body/RPE/clock data without touching legacy acceptance.
select extensions.ok(ironvale_private.is_valid_profile_state(ironvale_trusted_test.empty_v3()),'empty v3 profile is valid');
select extensions.ok(ironvale_private.is_valid_profile_state(ironvale_trusted_test.sample_v3()),'v3 accepts measurements, RPE and a stopped workout clock');
select extensions.ok(not passo_private.is_valid_app_state(ironvale_trusted_test.sample_v3()),'legacy validator continues rejecting v3');
select extensions.ok(ironvale_private.is_valid_profile_state((ironvale_trusted_test.empty_v3() - 'body') || '{"version":2}'),'legacy v2 can be recovered into the new isolated store');
select extensions.ok(not ironvale_private.is_valid_profile_state(ironvale_trusted_test.empty_v3() - 'body'),'v3 requires body array');
select extensions.ok(not ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{body,0,weightKg}','-1')),'negative body weight is rejected');
select extensions.ok(not ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{body,0,date}','"2026-02-30"')),'invalid calendar dates are rejected');
select extensions.ok(not ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{body}','[{"id":"x","date":"2026-12-03","weightKg":null}]')),'empty measurement is rejected');
select extensions.ok(not ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{body}',(ironvale_trusted_test.sample_v3()->'body') || (ironvale_trusted_test.sample_v3()->'body'))),'duplicate measurement IDs are rejected');
select extensions.ok(not ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{profile,preferences,progressionMode}','"automatic-guaranteed"')),'unknown progression modes are rejected');
select extensions.ok(not ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{sessions,0,exercises,0,actual,0,rpe}','11')),'RPE above ten is rejected');
select extensions.ok(not ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{sessions,0,exercises,0,actual,0,rir}','3')),'derived RIR must match declared RPE source');
select extensions.ok(ironvale_private.is_valid_profile_state(ironvale_trusted_test.sample_v3() #- '{sessions,0,exercises,0,actual,0,rpe}' #- '{sessions,0,exercises,0,actual,0,effortSource}'),'historical measured RIR remains valid without fabricated RPE');
select extensions.ok(not ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{sessions,0,clock,stoppedAt}','"2026-12-03T09:00:00Z"')),'clock cannot stop before workout starts');
select extensions.ok(not ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{sessions,0,clock,runningSince}','"2026-12-03T10:00:00Z"')),'archived workout cannot have a running clock');
select extensions.ok(not ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{sessions,0,exercises,0,key}','"unknown-key"')),'v3 retains exact registry alias checks');
select extensions.ok(not ironvale_private.is_valid_profile_state(ironvale_trusted_test.empty_v3() || '{"owner":"arbitrary"}'),'state envelope cannot inject an owner');

select extensions.ok(not ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{exercises,0,catalogId}','"invalid id"')),'catalog IDs use the same safe format as exercise IDs');
select extensions.ok(not ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{exercises,0,primaryMuscles}','"chest"')),'muscle metadata must remain a string array');
select extensions.ok(not ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{sessions,0,exercises,0,perSide}','"yes"')),'per-side metadata must be boolean');
select extensions.ok((select count(*) >= 120 from public.exercise_catalog),'seed contains at least 120 shared exercises');
select extensions.is((select count(distinct primary_muscle) from public.exercise_catalog),12::bigint,'catalogue covers all twelve primary groups');
select extensions.ok(not exists(select 1 from public.exercise_catalog group by primary_muscle having count(*) < 10),'each primary group contains at least ten choices');
select extensions.ok(not exists(select 1 from public.exercise_catalog where data->>'id' <> id or data->>'name' <> name),'catalogue index and document identity agree');

select extensions.ok(ironvale_private.is_valid_profile_state(jsonb_set(jsonb_set(ironvale_trusted_test.sample_v3(),'{sessions,0,restUntil}','"2026-12-03T10:02:00Z"'),'{sessions,0,note}','"Nota allenamento"')),'session notes and rest timer persist independently of elapsed time');
select extensions.ok(ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{sessions,0,restUntil}','null')),'cleared rest timer remains valid');
select extensions.ok(not ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{sessions,0,restUntil}','"2026-02-30T10:00:00Z"')),'rest timer requires a real ISO timestamp');
select extensions.ok(not ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{sessions,0,note}',to_jsonb(repeat('x',10001)))),'session note length is bounded');

select extensions.ok(ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{exercises,0,targetRPE}','null')),'null exercise RPE target uses the profile preference');
select extensions.ok(not ironvale_private.is_valid_profile_state(jsonb_set(ironvale_trusted_test.sample_v3(),'{exercises,0,targetRPE}','11')),'exercise RPE target cannot exceed ten');

-- ACLs: no public execution, no direct writes, no leaked invitation hashes.
select extensions.ok(not has_function_privilege('anon','public.ironvale_get_club()','EXECUTE'),'public API key cannot enumerate groups');
select extensions.ok(not has_function_privilege('anon','public.ironvale_join_club(text)','EXECUTE'),'join requires a technical authenticated device');
select extensions.ok(not has_function_privilege('authenticated','ironvale_private.require_device()','EXECUTE'),'internal authentication helper is not a client API');
select extensions.ok(not has_function_privilege('authenticated','ironvale_private.app_state_schema_v3()','EXECUTE'),'schema helper is not exposed');
select extensions.ok(not has_table_privilege('authenticated','ironvale_private.invites','SELECT'),'invite digests cannot be read');
select extensions.ok(not has_table_privilege('authenticated','public.ironvale_profile_state','UPDATE'),'direct writes cannot bypass revision control');
select extensions.ok(has_table_privilege('anon','public.exercise_catalog','SELECT'),'exercise catalogue alone is publicly readable');
select extensions.ok(not has_table_privilege('anon','public.ironvale_profile_state','SELECT'),'profile histories are never public');
select extensions.ok(not has_table_privilege('authenticated','public.exercise_catalog','INSERT'),'catalogue is not client-writable');

set local role authenticated;
set local "request.jwt.claim.sub" = 'aaaaaaaa-1111-4111-8111-111111111111';
set local "request.jwt.claims" = '{"role":"authenticated","sub":"aaaaaaaa-1111-4111-8111-111111111111","is_anonymous":true}';
select extensions.is(public.ironvale_get_club(),null::jsonb,'new device initially has no group');
select extensions.throws_ok($sql$select public.ironvale_create_club('Test','[{"name":"1"},{"name":"2"},{"name":"3"},{"name":"4"},{"name":"5"}]')$sql$,'22023','four_profiles_maximum','five profiles cannot be created');
select extensions.throws_ok($sql$select public.ironvale_create_club('Test','[{}]')$sql$,'22023','invalid_profile','missing profile name fails clearly');
select extensions.lives_ok($sql$select public.ironvale_create_club('Gruppo fidato','[{"name":"Riccardo","avatar":"iron"}]')$sql$,'anonymous device can establish one private trusted group');
insert into ironvale_trusted_test.context values ('club', public.ironvale_get_club());
select extensions.is(jsonb_array_length(public.ironvale_get_club()->'profiles'),4,'group contains exactly four slots');
select extensions.throws_ok($sql$select public.ironvale_create_club('Other','[]')$sql$,'PT409','device_already_has_club','same device cannot establish a second group');
select extensions.lives_ok($sql$select * from public.ironvale_save_profile(ironvale_trusted_test.profile_id(),ironvale_trusted_test.sample_v3(),0)$sql$,'group member saves first profile at revision zero');
select extensions.is((select revision from public.ironvale_read_profile(ironvale_trusted_test.profile_id())),1::bigint,'first profile save receives revision one');
select extensions.lives_ok($sql$select * from public.ironvale_save_profile(ironvale_trusted_test.profile_id(1),ironvale_trusted_test.empty_v3(),0)$sql$,'second selected profile has an independent history');
select extensions.is((select jsonb_array_length(state->'sessions') from public.ironvale_read_profile(ironvale_trusted_test.profile_id(1))),0,'selecting second profile does not copy training history');
select extensions.throws_ok($sql$select * from public.ironvale_save_profile(ironvale_trusted_test.profile_id(),ironvale_trusted_test.empty_v3(),0)$sql$,'PT409','state_revision_conflict','stale initial write cannot replace existing profile');
select extensions.lives_ok($sql$select * from public.ironvale_save_profile(ironvale_trusted_test.profile_id(),ironvale_trusted_test.sample_v3(),1)$sql$,'correct revision advances snapshot');
select extensions.is((select revision from public.ironvale_read_profile(ironvale_trusted_test.profile_id())),2::bigint,'second successful save increments once');
select extensions.throws_ok($sql$select * from public.ironvale_save_profile(ironvale_trusted_test.profile_id(),ironvale_trusted_test.sample_v3(),1)$sql$,'PT409','state_revision_conflict','stale writer cannot overwrite another device');
select extensions.throws_ok($sql$select * from public.ironvale_save_profile(ironvale_trusted_test.profile_id(),jsonb_set(ironvale_trusted_test.sample_v3(),'{body,0,weightKg}','900'),2)$sql$,'22023','invalid_profile_state','invalid measurement fails before save');
select extensions.is((select revision from public.ironvale_read_profile(ironvale_trusted_test.profile_id())),2::bigint,'failed validation does not change revision');
select extensions.throws_ok($sql$insert into public.ironvale_profile_state(profile_id,state) values(ironvale_trusted_test.profile_id(),ironvale_trusted_test.empty_v3())$sql$,'42501',null,'direct insert cannot bypass membership and CAS');
select extensions.throws_ok($sql$select * from public.save_user_state((ironvale_trusted_test.empty_v3()-'body') || '{"version":2}',0)$sql$,'28000','permanent_authentication_required','new anonymous device cannot write legacy permanent-account table');
select extensions.lives_ok($sql$select public.ironvale_rename_profile(ironvale_trusted_test.profile_id(),'Riky','bull')$sql$,'member can rename avatar metadata');
select extensions.is(public.ironvale_get_club() #>> '{profiles,0,name}','Riky','profile metadata rename is visible');
insert into ironvale_trusted_test.context values ('invite', public.ironvale_create_invite());
select extensions.ok((select value->>'code' ~ '^[0-9a-f]{40}$' from ironvale_trusted_test.context where key='invite'),'invite has 160 random bits encoded as hex');
select extensions.ok((select (value->>'expiresAt')::timestamptz between now()+interval '19 minutes' and now()+interval '21 minutes' from ironvale_trusted_test.context where key='invite'),'invite expires after twenty minutes');

-- Unrelated device cannot read or modify a profile even with its exact UUID.
reset role;
set local role authenticated;
set local "request.jwt.claim.sub" = 'bbbbbbbb-2222-4222-8222-222222222222';
set local "request.jwt.claims" = '{"role":"authenticated","sub":"bbbbbbbb-2222-4222-8222-222222222222","is_anonymous":true}';
select extensions.is((select count(*) from public.ironvale_profiles),0::bigint,'outsider cannot enumerate profile names');
select extensions.is((select count(*) from public.ironvale_profile_state),0::bigint,'outsider cannot enumerate histories');
select extensions.throws_ok($sql$select * from public.ironvale_read_profile(ironvale_trusted_test.profile_id())$sql$,'42501','profile_membership_required','known profile UUID grants no read access');
select extensions.throws_ok($sql$select * from public.ironvale_save_profile(ironvale_trusted_test.profile_id(),ironvale_trusted_test.empty_v3(),2)$sql$,'42501','profile_membership_required','known revision and UUID grant no write access');
select extensions.throws_ok($sql$select public.ironvale_rename_profile(ironvale_trusted_test.profile_id(),'Intruso','wolf')$sql$,'42501','profile_membership_required','outsider cannot rename a profile');
select extensions.throws_ok($sql$select public.ironvale_join_club(repeat('0',40))$sql$,'PT410','invite_invalid','wrong invitation reveals no group data');
select extensions.lives_ok($sql$select public.ironvale_join_club((select upper(value->>'code') from ironvale_trusted_test.context where key='invite'))$sql$,'valid one-time code authorizes new phone');
select extensions.is(public.ironvale_get_club()->>'id',(select value->>'id' from ironvale_trusted_test.context where key='club'),'joined phone sees the same four-profile group');
select extensions.is((select revision from public.ironvale_read_profile(ironvale_trusted_test.profile_id())),2::bigint,'authorized trusted phone reads current profile history');
select extensions.lives_ok($sql$select * from public.ironvale_save_profile(ironvale_trusted_test.profile_id(),ironvale_trusted_test.sample_v3(),2)$sql$,'trusted phone can continue selected profile with CAS');

reset role;
set local role authenticated;
set local "request.jwt.claim.sub" = 'cccccccc-3333-4333-8333-333333333333';
set local "request.jwt.claims" = '{"role":"authenticated","sub":"cccccccc-3333-4333-8333-333333333333","is_anonymous":true}';
select extensions.throws_ok($sql$select public.ironvale_join_club((select value->>'code' from ironvale_trusted_test.context where key='invite'))$sql$,'PT410','invite_invalid','redeemed code cannot authorize a third phone');
select extensions.lives_ok($sql$select public.ironvale_create_club('Secondo gruppo','[]')$sql$,'another device can create an isolated group');
select extensions.is((select count(*) from public.ironvale_profiles),4::bigint,'second group sees only its own four profiles');
select extensions.is((select count(*) from public.ironvale_profile_state),0::bigint,'new group has no first-group history');

-- Expiry and single-use hashes are inspected as test owner, never via app grants.
reset role;
select extensions.ok((select used_at is not null from ironvale_private.invites limit 1),'server records successful redemption');
select extensions.is((select octet_length(code_hash) from ironvale_private.invites limit 1),32,'only SHA-256 digests are stored');
insert into ironvale_private.invites(code_hash,club_id,created_by,expires_at)
  select sha256(convert_to(repeat('f',40),'UTF8')),(value->>'id')::uuid,'aaaaaaaa-1111-4111-8111-111111111111',now()-interval '1 minute'
  from ironvale_trusted_test.context where key='club';
set local role authenticated;
set local "request.jwt.claim.sub" = 'dddddddd-4444-4444-8444-444444444444';
set local "request.jwt.claims" = '{"role":"authenticated","sub":"dddddddd-4444-4444-8444-444444444444","is_anonymous":true}';
select extensions.throws_ok($sql$select public.ironvale_join_club(repeat('f',40))$sql$,'PT410','invite_invalid','expired code cannot authorize a phone');
select extensions.is(public.ironvale_get_club(),null::jsonb,'failed invitation leaves device unassigned');

reset role;
set local role authenticated;
set local "request.jwt.claim.sub" = 'eeeeeeee-5555-4555-8555-555555555555';
set local "request.jwt.claims" = '{"role":"authenticated","sub":"eeeeeeee-5555-4555-8555-555555555555","is_anonymous":false}';
select extensions.lives_ok($sql$select * from public.save_user_state((ironvale_trusted_test.empty_v3()-'body') || '{"version":2}',0)$sql$,'existing permanent accounts still use original v2 endpoint');
select extensions.is((select revision from public.user_state),1::bigint,'legacy account row remains independent and revision controlled');
select extensions.is((select count(*) from public.ironvale_profile_state),0::bigint,'permanent account alone does not grant trusted-group access');

reset role;
select * from extensions.finish();
rollback;
