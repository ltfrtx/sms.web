/* Fixed-endpoint, read-only proxy. Never log request headers or response bodies. */
'use strict';
const TARGETS = Object.freeze({
  homework: 'https://sms.twghlkss.edu.hk/api/v1/homework.php',
  quiz: 'https://sms.twghlkss.edu.hk/api/v1/quizzes.php'
});
const ALLOWED_ORIGINS = new Set([
  'https://bettersms-ipad-study-8c42.vercel.app',
  'http://localhost:4173', 'http://127.0.0.1:4173'
]);
const MAX_BYTES = 8_000_000;

function createHandler(fetcher = (...args) => fetch(...args)) {
  return async function schoolProxy(req, res) {
    // Applies to every outcome, including validation failures and upstream errors.
    res.setHeader('Cache-Control', 'private, no-store, no-cache, max-age=0, must-revalidate');
    res.setHeader('CDN-Cache-Control', 'no-store');
    res.setHeader('Vercel-CDN-Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-BetterSMS-Proxy', '1');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Vary', 'Origin, Authorization');
    const fail = (status, code) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: code }));
    };
    if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return fail(405, 'method_not_allowed'); }
    const origin = req.headers.origin;
    if ((origin && !ALLOWED_ORIGINS.has(origin)) || req.headers['sec-fetch-site'] === 'cross-site') {
      return fail(403, 'origin_not_allowed');
    }
    let params;
    try { params = new URL(req.url, 'http://localhost').searchParams; }
    catch (_) { return fail(400, 'invalid_request'); }
    if ([...params.keys()].length !== 1 || !params.has('kind')) return fail(400, 'invalid_request');
    const target = TARGETS[params.get('kind')];
    if (!Object.prototype.hasOwnProperty.call(TARGETS, params.get('kind'))) return fail(400, 'invalid_kind');
    const auth = req.headers.authorization;
    if (typeof auth !== 'string' || !/^Bearer [\x21-\x7e]{1,4096}$/.test(auth)) return fail(401, 'missing_or_invalid_authorization');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const upstream = await fetcher(target, {
        method: 'GET', headers: { Authorization: auth, Accept: 'application/json' },
        redirect: 'error', cache: 'no-store', signal: controller.signal
      });
      // Redirects, cookies, arbitrary headers and upstream error bodies are never relayed.
      if (upstream.url && upstream.url !== target) return fail(502, 'upstream_location');
      if (upstream.status === 401 || upstream.status === 403) return fail(upstream.status, 'upstream_auth');
      if (upstream.status === 429) {
        const retry = upstream.headers.get('retry-after');
        if (retry && (/^\d{1,6}$/.test(retry) || (!Number.isNaN(Date.parse(retry)) && retry.length <= 80))) res.setHeader('Retry-After', retry);
        return fail(429, 'upstream_rate_limit');
      }
      if (!upstream.ok) return fail(502, 'upstream_unavailable');
      const length = Number(upstream.headers.get('content-length'));
      if (Number.isFinite(length) && length > MAX_BYTES) return fail(502, 'upstream_too_large');
      if (!upstream.body || typeof upstream.body.getReader !== 'function') return fail(502, 'upstream_empty');
      const reader = upstream.body.getReader(), chunks = []; let total = 0;
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        total += part.value.byteLength;
        if (total > MAX_BYTES) { await reader.cancel().catch(() => {}); return fail(502, 'upstream_too_large'); }
        chunks.push(Buffer.from(part.value));
      }
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(Buffer.concat(chunks, total));
    } catch (_) {
      return fail(controller.signal.aborted ? 504 : 502, controller.signal.aborted ? 'upstream_timeout' : 'upstream_unavailable');
    } finally {
      clearTimeout(timer);
    }
  };
}
module.exports = createHandler();
module.exports.createHandler = createHandler;
