// WIEŻA DNIA: wspólne ziarno na dobę UTC, osobny ranking, termin przyjmowania biegów, kopie i powtórki po zamknięciu dnia.
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { cleanup } from '../../server/src/cleanup';
import { SIM_VERSION } from '../../src/sim';
import { idleThen, momentumPilot } from '../helpers';
import { START, playRun, startServer } from './harness';

let srv: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => { srv = await startServer(); }, 60_000);
afterAll(async () => { await srv?.dispose(); });
// stałe ziarno dzisiejszej wieży – biegi pilotów są wtedy zawsze tak samo długie
beforeEach(async () => { await srv.reset(); await srv.fixTower('2026-11-18'); });

const HOUR = 3_600_000, DAY = 24 * HOUR, MIN = 60_000;
const TODAY = '2026-11-18', MIDNIGHT = Date.parse('2026-11-19T00:00:00Z');
const rows = async (sql: string, ...args: unknown[]) => (await srv.db.prepare(sql).bind(...args).all()).results as any[];

async function daily(token: string) {
  const r = await srv.call('POST', '/v1/runs', { token, json: { simVersion: SIM_VERSION, mode: 'daily' } });
  expect(r.status).toBe(201);
  return r.data as { runId: string; seed: number; day: string; endsAt: number; now: number };
}
/** Bilet na wieżę dnia + bieg rozegrany na niej. */
async function dailyAndPlay(token: string, pilotSeed = 1, idle = 0) {
  const t = await daily(token);
  return { ...t, run: playRun(t.seed, idleThen(idle, momentumPilot(pilotSeed))) };
}
const board = async (path: string, token?: string) => (await srv.call('GET', `/v1/leaderboards/${path}`, { token })).data;

describe('bilety na wieżę dnia', () => {
  test('wszyscy dostają tego dnia tę samą wieżę, następnego – inną', async () => {
    const a = await srv.newPlayer(), b = await srv.newPlayer();
    const ta = await daily(a), tb = await daily(b);
    expect(tb.seed).toBe(ta.seed);
    expect(ta).toMatchObject({ day: TODAY, endsAt: MIDNIGHT, now: START });
    srv.clock.now = MIDNIGHT + MIN;
    const next = await daily(a);
    expect(next.day).toBe('2026-11-19');
    expect(next.seed).not.toBe(ta.seed);
  });

  test('najwyżej 6 niewykorzystanych biletów dziennych, a zwykłe bilety zostają', async () => {
    const a = await srv.newPlayer();
    await srv.newRun(a);
    const ids: string[] = [];
    for (let i = 0; i < 8; i++) { ids.push((await daily(a)).runId); srv.clock.now += 1000; }
    expect((await rows("SELECT id FROM runs WHERE mode = 'daily' ORDER BY issued_at")).map((r) => r.id)).toEqual(ids.slice(2));
    expect((await rows("SELECT id FROM runs WHERE mode = 'classic'")).length).toBe(1);
  });
});

describe('wynik na wieży dnia', () => {
  test('trafia tylko do tabeli wieży – nie do dnia, tygodnia ani rankingu ogólnego', async () => {
    const a = await srv.newPlayer();
    const { runId, run } = await dailyAndPlay(a);
    const r = await srv.submit(a, runId, run);
    expect(r.status).toBe(200);
    expect(r.data).toMatchObject({ status: 'verified', score: run.score, daily: { day: TODAY, improved: true, rank: 1, total: 1, best: run.score, above: null } });
    expect(r.data.ranks).toBeUndefined();
    expect((await rows('SELECT period FROM bests')).map((x) => x.period)).toEqual([`T:${TODAY}`]);
    expect((await board('tower')).entries).toMatchObject([{ rank: 1, score: run.score }]);
    expect((await board('day')).entries).toEqual([]);
  });

  test('prób bez limitu: liczy się najlepsza, a zapisy gorszych znikają', async () => {
    const a = await srv.newPlayer(), b = await srv.newPlayer();
    const runs = [await dailyAndPlay(a, 1), await dailyAndPlay(b, 2)];
    await srv.submit(a, runs[0].runId, runs[0].run);
    await srv.submit(b, runs[1].runId, runs[1].run);
    const weak = await daily(a);
    const bad = playRun(weak.seed, idleThen(400, momentumPilot(7)));
    const r = await srv.submit(a, weak.runId, bad);
    expect(r.status).toBe(200);
    const scores = [runs[0].run.score, runs[1].run.score], best = Math.max(scores[0], bad.score);
    expect(r.data.daily).toMatchObject({ improved: bad.score > scores[0], best, total: 2 });
    const t = await board('tower');
    expect(t.entries.map((e: any) => e.score)).toEqual([best, scores[1]].sort((x, y) => y - x));
    const kept = (await rows('SELECT DISTINCT run_id FROM run_chunks')).map((x) => x.run_id).sort();
    expect(kept).toEqual((await rows('SELECT run_id FROM bests')).map((x) => x.run_id).sort());
  });

  test('drugi w tabeli dostaje wynik osoby nad sobą', async () => {
    const a = await srv.newPlayer(), b = await srv.newPlayer();
    const x = await dailyAndPlay(a, 1), y = await dailyAndPlay(b, 2);
    expect(x.run.score).not.toBe(y.run.score);
    const [hi, lo] = x.run.score > y.run.score ? [[a, x], [b, y]] as const : [[b, y], [a, x]] as const;
    await srv.submit(hi[0], hi[1].runId, hi[1].run);
    const r = await srv.submit(lo[0], lo[1].runId, lo[1].run);
    expect(r.data.daily).toMatchObject({ rank: 2, total: 2, above: hi[1].run.score });
  });

  test('ten sam bieg wysłany z drugiego konta jest odrzucany', async () => {
    const a = await srv.newPlayer(), b = await srv.newPlayer();
    const x = await dailyAndPlay(a);
    expect((await srv.submit(a, x.runId, x.run)).status).toBe(200);
    const y = await daily(b);
    const r = await srv.submit(b, y.runId, x.run);
    expect(r.status).toBe(422);
    expect(r.data).toEqual({ error: 'rejected', reason: 'copy' });
    expect((await board('tower')).entries.length).toBe(1);
  });

  test('własny bieg powtórzony identycznie nie jest kopią', async () => {
    const a = await srv.newPlayer();
    const x = await dailyAndPlay(a);
    await srv.submit(a, x.runId, x.run);
    const y = await daily(a);
    expect((await srv.submit(a, y.runId, x.run)).status).toBe(200);
  });

  test('bieg liczy się do wieży z dnia biletu jeszcze godzinę po północy, potem już nie', async () => {
    const a = await srv.newPlayer(), b = await srv.newPlayer();
    srv.clock.now = MIDNIGHT - 10 * MIN;
    const x = await dailyAndPlay(a, 1), y = await dailyAndPlay(b, 2);
    srv.clock.now = MIDNIGHT + 30 * MIN;
    const ok = await srv.submit(a, x.runId, x.run, { advanceMs: 0 });
    expect(ok.data.daily).toMatchObject({ day: TODAY });
    expect((await board('lasttower')).entries.length).toBe(1);
    expect((await board('tower')).entries).toEqual([]);
    srv.clock.now = MIDNIGHT + HOUR + MIN;
    const late = await srv.submit(b, y.runId, y.run, { advanceMs: 0 });
    expect(late.data).toEqual({ error: 'rejected', reason: 'day_closed' });
  });

  test('powtórka trójki jest dostępna dopiero po zamknięciu dnia', async () => {
    const a = await srv.newPlayer();
    const x = await dailyAndPlay(a);
    await srv.submit(a, x.runId, x.run);
    expect((await board('tower')).entries[0].replay).toBeUndefined();
    expect((await board('tower/me', a)).entries[0].replay).toBeUndefined();
    expect((await srv.call('GET', `/v1/replays/${x.runId}`)).status).toBe(404);
    srv.clock.now = MIDNIGHT + 30 * MIN;                       // jeszcze można dosyłać biegi
    expect((await board('lasttower')).entries[0].replay).toBeUndefined();
    expect((await srv.call('GET', `/v1/replays/${x.runId}`)).status).toBe(404);
    srv.clock.now = MIDNIGHT + HOUR + MIN;
    expect((await board('lasttower')).entries[0].replay).toBe(x.runId);
    const rep = await srv.call('GET', `/v1/replays/${x.runId}`);
    expect(rep.status).toBe(200);
    expect(rep.data.seed).toBe(x.seed);
  });

  test('ranking pokoju obejmuje wieżę dnia', async () => {
    const a = await srv.newPlayer(), b = await srv.newPlayer();
    await srv.call('PATCH', '/v1/me', { token: a, json: { nick: 'Ala' } });
    await srv.call('POST', '/v1/rooms', { token: a, json: { name: 'Wieżowcy', password: 'tajne123' } });
    const x = await dailyAndPlay(a, 1), y = await dailyAndPlay(b, 2);
    await srv.submit(a, x.runId, x.run);
    await srv.submit(b, y.runId, y.run);
    const r = await srv.call('GET', '/v1/rooms/me/leaderboards/tower', { token: a });
    expect(r.data.entries).toMatchObject([{ nick: 'Ala', score: x.run.score, me: true }]);
    expect(r.data.entries[0].replay).toBeUndefined();
  });

  test('sprzątanie zostawia dzisiejszą i wczorajszą wieżę', async () => {
    const a = await srv.newPlayer();
    const x = await dailyAndPlay(a);
    await srv.submit(a, x.runId, x.run);
    await cleanup(srv.db, START + DAY);
    expect((await rows('SELECT period FROM bests')).length).toBe(1);
    expect((await rows('SELECT day FROM daily_towers')).length).toBe(1);
    await cleanup(srv.db, START + 2 * DAY);
    expect(await rows('SELECT period FROM bests')).toEqual([]);
    expect(await rows('SELECT day FROM daily_towers')).toEqual([]);
  });
});
