// WIEŻA DNIA: tor ruchu dla ducha i odcisk toru przeciw kopiom. Oba powstają przy weryfikacji porcji.
// Moduł jest czysty (bez bazy) – ghostAt używa też gra.
import { GAP, STEP, W } from '../../src/sim/constants';
import type { SimEvent, SimState } from '../../src/sim';

/** Co tyle kroków zapisujemy położenie bohatera (30 razy na sekundę). */
export const TRACK_EVERY = 4;
/** Próbka: x (int16), y (int32), flagi (uint8). */
export const SAMPLE_BYTES = 7;
const LEFT = 1, GROUND = 2, SPIN = 4;
/** Poniżej tylu lądowań tor nie ma odcisku: dwóch graczy mogłoby przejść tak samo przypadkiem. */
export const MIN_LANDINGS = 5;

/**
 * Odcisk toru w budowie: dwa skróty FNV-1a z kolejnych lądowań (piętro i krok liczony od pierwszego skoku).
 * Bezczynność ani drobne ruchy przed pierwszym skokiem go nie zmieniają. Zwykłe liczby – zapis do JSON-a między porcjami.
 */
export interface Print { start: number | null; a: number; b: number; n: number }

export const newPrint = (): Print => ({ start: null, a: 0x811c9dc5, b: 0x01000193, n: 0 });

const fnv = (h: number, v: number) => Math.imul(h ^ v, 0x01000193) >>> 0;

export function observe(p: Print, events: SimEvent[], tick: number): void {
  for (const e of events) {
    if (e.type === 'jump') p.start ??= tick;
    else if (e.type === 'land' && p.start !== null) {
      p.a = fnv(fnv(p.a, e.floor), tick - p.start);
      p.b = fnv(fnv(p.b, tick - p.start), e.floor ^ 0x5bd1e995);
      p.n++;
    }
  }
}

export const printKey = (p: Print): string | null => (p.n < MIN_LANDINGS ? null : `${p.n}:${p.a.toString(16)}:${p.b.toString(16)}`);

export function writeSample(view: DataView, at: number, s: SimState): void {
  const h = s.hero;
  view.setInt16(at, Math.round(h.x));
  view.setInt32(at + 2, Math.round(h.y));
  view.setUint8(at + 6, (h.face < 0 ? LEFT : 0) | (h.onFloor >= 0 ? GROUND : 0) | (h.spin ? SPIN : 0));
}

/**
 * Krok, od którego bohater z toru zaczął się ruszać (ostatnia próbka na starcie). Duch rusza razem z graczem:
 * bezczynność lidera przed startem nie każe mu czekać.
 */
export function trackStart(track: Uint8Array, every = TRACK_EVERY): number {
  const view = new DataView(track.buffer, track.byteOffset, track.byteLength);
  let k = 0;
  while ((k + 1) * SAMPLE_BYTES <= track.length && view.getInt16(k * SAMPLE_BYTES) === W / 2 && view.getInt32(k * SAMPLE_BYTES + 2) === 0) k++;
  return k * every;
}

/** Bohater-duch w postaci, którą rozumie drawHero. */
export interface GhostHero { x: number; y: number; vx: number; vy: number; face: number; onFloor: number; spin: boolean }

/**
 * Położenie ducha w kroku `tick` jego biegu (ticks – długość biegu). Próbka k opisuje krok (k + 1) · TRACK_EVERY,
 * przed pierwszą bohater stoi na starcie, między próbkami ruch jest liniowy. null – bieg ducha już się skończył.
 */
export function ghostAt(track: Uint8Array, ticks: number, tick: number, every = TRACK_EVERY): GhostHero | null {
  const count = Math.floor(track.length / SAMPLE_BYTES);
  if (tick > ticks || !count) return null;
  const view = new DataView(track.buffer, track.byteOffset, track.byteLength);
  const read = (k: number) => (k < 0 ? { x: W / 2, y: 0, f: GROUND } : {
    x: view.getInt16(k * SAMPLE_BYTES), y: view.getInt32(k * SAMPLE_BYTES + 2), f: view.getUint8(k * SAMPLE_BYTES + 6),
  });
  const k = Math.min(Math.floor(tick / every) - 1, count - 1);
  const a = read(k), b = read(Math.min(k + 1, count - 1));
  const part = Math.min(1, (tick - (k + 1) * every) / every), dt = every * STEP;
  return {
    x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part,
    vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt,
    face: a.f & LEFT ? -1 : 1, onFloor: a.f & GROUND ? Math.round(-a.y / GAP) : -1, spin: !!(a.f & SPIN),
  };
}
