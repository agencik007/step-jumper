// Tor ducha i odcisk toru: nagrywane przy weryfikacji porcji, niezależnie od tego, jak bieg pocięto.
import { describe, expect, test } from 'vitest';
import { MIN_LANDINGS, TRACK_EVERY, ghostAt, newPrint, printKey, trackStart } from '../../server/src/track';
import type { Print } from '../../server/src/track';
import { splitChunks, verifyChunk } from '../../server/src/verify';
import { createState, encodeInputs, step, unpackAxis, unpackJump } from '../../src/sim';
import type { SimState } from '../../src/sim';
import { idleThen, momentumPilot } from '../helpers';
import { playRun } from './harness';

const SEED = 802198171;

/** Weryfikacja całego biegu porcjami, z nagrywaniem. */
function record(ticks: Uint8Array, seed = SEED) {
  let state: SimState | null = null, print: Print = newPrint();
  const parts: Uint8Array[] = [];
  for (const chunk of splitChunks(ticks)) {
    const rec = { print, track: new Uint8Array() };
    state = verifyChunk(seed, state, encodeInputs(chunk), { record: rec });
    print = JSON.parse(JSON.stringify(rec.print));             // tak jak w bazie między zapytaniami
    parts.push(rec.track);
  }
  const track = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => { track.set(p, at); return at + p.length; }, 0);
  return { state: state!, print, track };
}

describe('tor ducha', () => {
  test('duch stoi tam, gdzie stał bohater w tym samym kroku – także za granicą porcji', () => {
    const run = playRun(SEED, idleThen(2500, momentumPilot(1)));
    const { track } = record(run.ticks);
    const s = createState(SEED);
    for (let i = 0; i < run.ticks.length; i++) {
      step(s, unpackAxis(run.ticks[i]), unpackJump(run.ticks[i]));
      if (s.tick % TRACK_EVERY) continue;
      const g = ghostAt(track, run.ticks.length, s.tick)!;
      expect(Math.abs(g.x - s.hero.x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(g.y - s.hero.y)).toBeLessThanOrEqual(0.5);
      expect(g.onFloor >= 0).toBe(s.hero.onFloor >= 0);
      expect(g.face).toBe(s.hero.face);
      expect(g.spin).toBe(s.hero.spin);
    }
  });

  test('między próbkami duch porusza się płynnie i ma prędkość, a po końcu biegu znika', () => {
    const run = playRun(SEED, momentumPilot(1));
    const { track } = record(run.ticks);
    const a = ghostAt(track, run.ticks.length, 400)!, mid = ghostAt(track, run.ticks.length, 402)!, b = ghostAt(track, run.ticks.length, 404)!;
    expect(mid.x).toBeCloseTo((a.x + b.x) / 2, 5);
    expect(mid.vx).toBeCloseTo((b.x - a.x) / (TRACK_EVERY / 120), 5);
    expect(ghostAt(track, run.ticks.length, 0)).toMatchObject({ x: createState(SEED).hero.x, y: 0 });
    expect(ghostAt(track, run.ticks.length, run.ticks.length + 1)).toBeNull();
  });
});

describe('początek ruchu', () => {
  test('bezczynność na starcie nie liczy się: duch rusza od chwili, gdy ruszył jego gracz', () => {
    const idle = 2500;
    const run = playRun(SEED, idleThen(idle, momentumPilot(1)));
    const { track } = record(run.ticks);
    const start = trackStart(track);
    expect(Math.abs(start - idle)).toBeLessThanOrEqual(TRACK_EVERY);
    expect(trackStart(record(playRun(SEED, momentumPilot(1)).ticks).track)).toBeLessThanOrEqual(TRACK_EVERY);
    expect(ghostAt(track, run.ticks.length, start)).toMatchObject({ x: createState(SEED).hero.x, y: 0 });
  });
});

describe('odcisk toru', () => {
  test('bezczynność dodana na starcie nie zmienia odcisku', () => {
    const key = (idle: number) => printKey(record(playRun(SEED, idleThen(idle, momentumPilot(1))).ticks).print);
    expect(key(0)).not.toBeNull();
    expect(key(1)).toBe(key(0));
    expect(key(2500)).toBe(key(0));
  });

  test('inny bieg ma inny odcisk', () => {
    const key = (pilot: number) => printKey(record(playRun(SEED, momentumPilot(pilot)).ticks).print);
    expect(key(2)).not.toBe(key(1));
  });

  test('zbyt krótki tor nie ma odcisku – dwóch graczy mogłoby go mieć przypadkiem', () => {
    expect(printKey({ ...newPrint(), n: MIN_LANDINGS - 1 })).toBeNull();
  });
});
