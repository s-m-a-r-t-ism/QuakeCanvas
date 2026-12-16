// Cloudflare Worker. Everything is served as static assets from public/,
// except /api/*, which runs this script first (see wrangler.jsonc).
//
// /api/visits keeps one all-time visit count in a Durable Object.
//   POST: count one visit and return the new total
//   GET:  return the total without counting
// The page counts at most one visit per browser session (see public/site.js).
// No cookies, IP addresses or other visitor data are stored.

import { DurableObject } from 'cloudflare:workers';

export class VisitCounter extends DurableObject {
  async hit() {
    // A Durable Object handles one call at a time, so this cannot race.
    const n = ((await this.ctx.storage.get('visits')) ?? 0) + 1;
    await this.ctx.storage.put('visits', n);
    return n;
  }

  async total() {
    return (await this.ctx.storage.get('visits')) ?? 0;
  }
}

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

// Daily start of the GitHub Action (cron in wrangler.jsonc, 00:30 UTC).
// GitHub's own schedule runs hours late on quiet repositories, so the Worker
// asks GitHub to start the workflow on time. The workflow's own schedule stays
// as a fallback: if this call fails, that later run still adds the day.
// Needs the secret GITHUB_TOKEN (fine-grained token, this repository only,
// permission Actions: read and write), set in the Cloudflare dashboard.
async function startDailyWorkflow(env) {
  if (!env.GITHUB_TOKEN) {
    console.error('daily workflow not started: secret GITHUB_TOKEN is missing');
    return;
  }
  const res = await fetch(
    `https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/daily.yml/dispatches`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${env.GITHUB_TOKEN}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'quakecanvas-worker',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ ref: 'main' }),
    },
  );
  if (res.status === 204) console.log('daily workflow started');
  else console.error(`daily workflow not started: GitHub answered ${res.status} ${await res.text()}`);
}

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(startDailyWorkflow(env));
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/visits') {
      const counter = env.VISITS.getByName('site');
      if (request.method === 'POST') return json({ visits: await counter.hit() });
      if (request.method === 'GET') return json({ visits: await counter.total() });
      return json({ error: 'method not allowed' }, 405);
    }
    return env.ASSETS.fetch(request);
  },
};
