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

export default {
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
