import test from 'node:test';
import assert from 'node:assert/strict';
import { requireSuccessfulCI } from '../scripts/require-ci.mjs';

const sha = 'a'.repeat(40), repository = 'owner/workout';
const validRun = { id: 21, run_number: 4, run_attempt: 1, head_sha: sha, head_branch: 'main', status: 'completed', conclusion: 'success' };
const jobs = ['Application tests and build','Database isolation and revision checks'].map(name => ({ name,status:'completed',conclusion:'success' }));
function fixture(runs = [validRun], jobList = jobs) {
  const requests = [];
  return { requests, args: { repository,sha,branch:'main',token:'test-token',fetch:async(url,options) => {
    requests.push({url,options}); return {ok:true,json:async()=>url.includes('/jobs?')?{jobs:jobList}:{workflow_runs:runs}};
  } } };
}
test('Publish gate requires both real successful CI jobs on the commit being published',async()=>{
  const f=fixture(), result=await requireSuccessfulCI(f.args);
  assert.equal(result.runId,21);assert.equal(f.requests.length,2);
  assert.ok(f.requests[0].url.includes('head_sha='+sha));
  assert.equal(f.requests[0].options.headers.Authorization,'Bearer test-token');
});
test('A successful older commit never authorizes a newer release',async()=>{
  const f=fixture([{...validRun,head_sha:'b'.repeat(40)}]);await assert.rejects(requireSuccessfulCI(f.args),/attendi che la CI/);
});
test('A queued current run prevents using an older successful rerun on the same commit',async()=>{
  const f=fixture([validRun,{...validRun,id:22,run_number:5,status:'in_progress',conclusion:null}]);await assert.rejects(requireSuccessfulCI(f.args),/attendi che la CI/);
});
test('Missing, skipped, or failing database checks prevent publication',async()=>{
  for(const conclusion of ['skipped','failure',null]) {
    const f=fixture([validRun],[jobs[0],{...jobs[1],conclusion}]);await assert.rejects(requireSuccessfulCI(f.args),/Database isolation/);
  }
  await assert.rejects(requireSuccessfulCI(fixture([validRun],[jobs[0]]).args),/Database isolation/);
});
test('Unavailable Actions permission does not silently bypass publication verification',async()=>{
  const f=fixture();f.args.fetch=async()=>({ok:false,status:403});await assert.rejects(requireSuccessfulCI(f.args),/actions: read/);
});
