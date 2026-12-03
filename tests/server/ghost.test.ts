// Duch na wieży dnia: GET /v1/daily/ghost oraz odrzucanie wiernych kopii po odcisku toru.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { sha256hex } from '../../server/src/auth';
import { cleanup } from '../../server/src/cleanup';
import { SIM_VERSION } from '../../src/sim';
import { idleThen, momentumPilot } from '../helpers';
import { START, playRun, startServer } from './harness';

let srv: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => { srv = await startServer(); }, 60_000);
afterAll(async () => { await srv?.dispose(); });
const DAY = 86_400_000, TODAY = '2026-11-18';
// stałe ziarno dzisiejszej wieży – biegi pilotów są wtedy zawsze tak samo długie
beforeEach(async () => { await srv.reset(); await srv.fixTower(TODAY); });
const rows = async (sql: string) => (await srv.db.prepare(sql).all()).results as any[];

async function ticket(token: string) {
  const r = await srv.call('POST', '/v1/runs', { token, json: { simVersion: SIM_VERSION, mode: 'daily' } });
  expect(r.status).toBe(201);
  return r.data as { runId: string; seed: number };
}
/** Gracz z biegiem na dzisiejszej wieży. */
async function racer(pilot: number, nick?: string) {
  const token = await srv.newPlayer();
  if (nick) await srv.call('PATCH', '/v1/me', { token, json: { nick } });
  const t = await ticket(token), run = playRun(t.seed, momentumPilot(pilot));
  const r = await srv.submit(token, t.runId, run);
  expect(r.status).toBe(200);
  return { token, runId: t.runId, seed: t.seed, run };
}
const ghost = (token?: string) => srv.call('GET', '/v1/daily/ghost', { token });

describe('duch rywala', () => {
  test('bez wyników nie ma ducha, a bez tokenu nie ma odpowiedzi', async () => {
    const a = await srv.newPlayer();
    expect((await ghost(a)).data).toEqual({ day: TODAY, ghost: null });
    expect((await ghost()).status).toBe(401);
  });

  test('to najlepszy dziś inny gracz: nick, miejsce, postać i tor – bez zapisu sterowania', async () => {
    const x = await racer(1, 'Ania'), y = await racer(2, 'Bartek');
    const [hi, lo] = x.run.score > y.run.score ? [x, y] : [y, x];
    const me = await srv.newPlayer();
    const r = (await ghost(me)).data;
    expect(r.ghost).toMatchObject({ rank: 1, nick: hi === x ? 'Ania' : 'Bartek', char: 'fox', score: hi.run.score, ticks: hi.run.ticks.length });
    expect(r.ghost.track.length).toBeGreaterThan(0);
    expect(Object.keys(r.ghost)).not.toContain('chunks');
    expect(JSON.stringify(r)).not.toContain(hi.runId);
    // lider ściga się z drugim
    expect((await ghost(hi.token)).data.ghost).toMatchObject({ rank: 2, score: lo.run.score });
  });

  test('sam na wieży nie ma ducha; zbanowany nie bywa duchem', async () => {
    const x = await racer(1);
    expect((await ghost(x.token)).data.ghost).toBeNull();
    await srv.db.prepare('UPDATE players SET banned = 1').run();
    expect((await ghost(await srv.newPlayer())).data.ghost).toBeNull();
  });

  test('wczorajszy bieg nie jest duchem na dzisiejszej wieży', async () => {
    await racer(1);
    const me = await srv.newPlayer();
    srv.clock.now = START + DAY;
    expect((await ghost(me)).data.ghost).toBeNull();
  });

  test('tor leży w bazie jako gotowy base64 – podanie ducha nie koduje bajtów (limit procesora Workera)', async () => {
    await racer(1);
    const stored = (await rows('SELECT track FROM run_chunks ORDER BY seq')).map((x) => x.track);
    expect(stored.every((t) => typeof t === 'string')).toBe(true);
    expect((await ghost(await srv.newPlayer())).data.ghost.track).toEqual(stored);
  });

  test('zwykłe biegi nie nagrywają toru', async () => {
    const a = await srv.newPlayer(), t = await srv.newRun(a);
    await srv.submit(a, t.runId, playRun(t.seed, momentumPilot(1)));
    expect(await rows('SELECT run_id FROM run_chunks WHERE track IS NOT NULL')).toEqual([]);
  });
});

describe('wierna kopia toru', () => {
  test('bieg z dodaną na starcie bezczynnością, wysłany z drugiego konta, jest odrzucany', async () => {
    const x = await racer(1);
    const thief = await srv.newPlayer(), t = await ticket(thief);
    const padded = playRun(t.seed, idleThen(1, momentumPilot(1)));
    expect(padded.score).toBe(x.run.score);
    expect(padded.ticks.length).not.toBe(x.run.ticks.length);
    expect((await srv.submit(thief, t.runId, padded)).data).toEqual({ error: 'rejected', reason: 'copy' });
  });

  test('dwie kopie zatwierdzane jednocześnie: przechodzi tylko jedna', async () => {
    const a = await srv.newPlayer(), b = await srv.newPlayer();
    const ta = await ticket(a), tb = await ticket(b);
    const ra = playRun(ta.seed, momentumPilot(1)), rb = playRun(tb.seed, idleThen(3, momentumPilot(1)));
    srv.clock.now += 120_000;
    await srv.upload(a, ta.runId, ra.ticks);
    await srv.upload(b, tb.runId, rb.ticks);
    const finish = (token: string, id: string, score: number) => srv.call('POST', `/v1/runs/${id}/finish`, { token, json: { score, char: 'fox' } });
    const both = await Promise.all([finish(a, ta.runId, ra.score), finish(b, tb.runId, rb.score)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 422]);
  });

  test('własny bieg z dodaną bezczynnością nie jest kopią', async () => {
    const x = await racer(1);
    const t = await ticket(x.token);
    expect((await srv.submit(x.token, t.runId, playRun(t.seed, idleThen(5, momentumPilot(1))))).status).toBe(200);
  });

  test('usunięcie konta i sprzątanie zabierają odciski', async () => {
    const x = await racer(1);
    await racer(2);
    expect((await rows('SELECT print FROM daily_prints')).length).toBe(2);
    expect((await srv.call('DELETE', '/v1/me', { token: x.token })).status).toBe(204);
    expect((await rows('SELECT print FROM daily_prints')).length).toBe(1);
    await cleanup(srv.db, START + 2 * DAY);
    expect(await rows('SELECT print FROM daily_prints')).toEqual([]);
  });
});

describe('wygląd ducha', () => {
  test('własna postać z trójki idzie z duchem, gdy jej paczka jest na serwerze – wcześniej zostaje bez niej', async () => {
    const pack = new Uint8Array([0x50, 0x4b, 3, 4, 1, 2, 3, 4]);
    const hash = await sha256hex(pack);
    const a = await srv.newPlayer(), t = await ticket(a);
    expect((await srv.submit(a, t.runId, playRun(t.seed, momentumPilot(1)), { skin: hash })).data.needSkin).toBe(true);
    const me = await srv.newPlayer();
    expect((await ghost(me)).data.ghost).toMatchObject({ char: 'custom' });
    expect((await ghost(me)).data.ghost.skin).toBeUndefined();
    expect((await srv.call('PUT', `/v1/skins/${hash}`, { token: a, body: pack })).status).toBe(201);
    expect((await ghost(me)).data.ghost.skin).toBe(hash);
  });
});
