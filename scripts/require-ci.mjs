import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Publishing requires actual successful app AND database jobs on this exact commit. */
export async function requireSuccessfulCI({ repository, sha, branch = 'main', token, fetch: fetcher = globalThis.fetch } = {}) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository || '') || !/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/.test(sha || ''))
    throw new Error('Repository o commit di pubblicazione non valido.');
  if (!token) throw new Error('Il workflow deve fornire GITHUB_TOKEN con permesso actions: read.');
  const headers = { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2022-11-28' };
  async function get(path) {
    const response = await fetcher(`https://api.github.com/repos/${repository}${path}`, { headers, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('Impossibile verificare la CI su GitHub. Controlla che ci.yml sia presente e che il workflow abbia actions: read.');
    return response.json();
  }
  const listing = await get(`/actions/workflows/ci.yml/runs?head_sha=${encodeURIComponent(sha)}&per_page=100`);
  const runs = (listing.workflow_runs || []).filter(run => run.head_sha === sha && run.head_branch === branch)
    .sort((a,b) => (b.run_number - a.run_number) || (b.run_attempt - a.run_attempt));
  const run = runs[0];
  if (!run || run.status !== 'completed' || run.conclusion !== 'success')
    throw new Error('Pubblicazione sospesa: attendi che la CI di questo commit sia verde in entrambi i job, poi riavvia Publish GitHub Pages.');
  if (!Number.isSafeInteger(run.id) || run.id < 1) throw new Error('Risposta CI non valida.');
  const result = await get(`/actions/runs/${run.id}/jobs?filter=latest&per_page=100`);
  const required = ['Application tests and build', 'Database isolation and revision checks'];
  for (const name of required) {
    const job = result.jobs?.find(item => item.name === name);
    if (!job || job.status !== 'completed' || job.conclusion !== 'success')
      throw new Error(`Pubblicazione sospesa: il controllo «${name}» non è riuscito su questo commit.`);
  }
  return { runId: run.id, sha, jobs: required };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  requireSuccessfulCI({ repository: process.env.GITHUB_REPOSITORY, sha: process.env.GITHUB_SHA,
    branch: process.env.GITHUB_REF_NAME, token: process.env.GITHUB_TOKEN })
    .then(() => console.log('CI applicazione e database verificata per il commit da pubblicare.'))
    .catch(error => { console.error(error.message); process.exitCode = 1; });
}
