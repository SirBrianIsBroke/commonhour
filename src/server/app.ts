import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import staticFiles from '@fastify/static';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { briefSchema, planMeeting } from './planner.js';
import { ProposalStore, DomainError } from './store.js';
import { calendar } from './calendar.js';
function readSession(cookie?: string) {
  const entries = cookie
    ?.split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith('chsession='));
  if (!entries || entries.length !== 1) return;
  const value = entries[0].slice('chsession='.length);
  return /^[a-f0-9]{64}$/.test(value) ? value : undefined;
}

export async function createApp(store: ProposalStore, origin = 'http://127.0.0.1:5183') {
  const app = Fastify({ logger: false, bodyLimit: 20000 });
  await app.register(rateLimit, { max: 90, timeWindow: '1 minute' });
  const allowedOrigins = new Set([origin]);
  if (origin.startsWith('http://127.0.0.1:')) allowedOrigins.add('http://127.0.0.1:5184');
  app.addHook('onRequest', async (request, reply) => {
    reply
      .header('X-Content-Type-Options', 'nosniff')
      .header('Referrer-Policy', 'no-referrer')
      .header('X-Frame-Options', 'DENY');
    if (!request.routeOptions.url?.startsWith('/api/')) return;
    reply.header('Cache-Control', 'no-store');
    reply.header('Cross-Origin-Resource-Policy', 'same-origin');
    const originHeader = request.headers.origin;
    const site = request.headers['sec-fetch-site'];
    if (
      (originHeader !== undefined && !allowedOrigins.has(originHeader)) ||
      site === 'cross-site' ||
      (site === 'same-site' && !originHeader)
    ) {
      return reply.code(403).send({ message: 'Use a same-origin request.' });
    }
    if (request.method === 'POST') {
      if (
        request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase() !==
        'application/json'
      )
        return reply.code(415).send({ message: 'Send the planning brief as JSON.' });
    }
  });
  const requireOwner = (cookie?: string) => {
    const key = readSession(cookie);
    if (!key) throw new DomainError(401, 'Open the notebook online before saving a proposal.');
    return key;
  };
  app.get('/api/health', async () => ({ ok: true }));
  app.get('/api/notebook', async (request, reply) => {
    let key = readSession(request.headers.cookie);
    if (!key) {
      key = randomBytes(32).toString('hex');
      reply.header(
        'Set-Cookie',
        `chsession=${key}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${origin.startsWith('https:') ? '; Secure' : ''}`,
      );
    }
    return { proposals: store.list(key) };
  });
  app.post(
    '/api/plan',
    { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } },
    async (request) => planMeeting(briefSchema.parse(request.body)),
  );
  app.post('/api/proposals', async (request) => {
    const tenant = requireOwner(request.headers.cookie);
    const body = z
      .object({ brief: briefSchema, start: z.string().datetime(), commandId: z.uuid() })
      .strict()
      .parse(request.body);
    return store.save(tenant, body.brief, body.start, body.commandId);
  });
  app.get('/api/proposals/:id/calendar', async (request, reply) => {
    const tenant = requireOwner(request.headers.cookie),
      { id } = z.object({ id: z.uuid() }).parse(request.params);
    return reply
      .type('text/calendar; charset=utf-8')
      .header('Content-Disposition', 'attachment; filename="commonhour.ics"')
      .send(calendar(store.get(tenant, id)));
  });
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof DomainError)
      return reply.code(error.status).send({ message: error.message });
    if (error instanceof z.ZodError)
      return reply.code(400).send({
        message:
          'Check the planning brief: valid dates, time zones, distinct working-hour boundaries, and at least one working day per person are required.',
      });
    const status = (error as { statusCode?: number }).statusCode;
    return reply.code(status && status < 500 ? status : 503).send({
      message:
        status === 413
          ? 'That brief is too large.'
          : 'The planner could not finish that request. Your form is still here.',
    });
  });
  if (existsSync(resolve('dist/client')))
    await app.register(staticFiles, {
      root: resolve('dist/client'),
      setHeaders: (reply) => {
        reply.header(
          'Content-Security-Policy',
          "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
        );
        reply.header('Cache-Control', 'no-cache');
      },
    });
  return app;
}
