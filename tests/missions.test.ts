// MISJE: liczenie postępu ze zdarzeń symulacji, wymiana misji między biegami, nagrody i odczyt zapisu.
import { describe, expect, test } from 'vitest';
import { ACTIVE, COMBO_FLOORS, JUMP_FLOORS, MISSIONS, Missions } from '../src/game/missions.js';
import { jumpFloors } from '../src/game/rules.js';
import { STRINGS } from '../src/game/strings.js';
import { TRAILS } from '../src/game/trails.js';
import { MAX_HURRIES, createState, score, step } from '../src/sim';
import type { SimEvent } from '../src/sim/sim';

type M = { id: string; kind: string; n: number };
const list = MISSIONS as M[];
/** Zapis, w którym trwa podana misja (wszystkie przed nią ukończone). */
const upTo = (id: string) => ({ done: list.slice(0, list.findIndex((m) => m.id === id)).map((m) => m.id) });
const feed = (m: Missions, ...evs: SimEvent[]) => evs.flatMap((e) => m.event(e) as M[]).map((x) => x.id);
const land = (floor: number): SimEvent => ({ type: 'land', floor });
const combo = (floors: number): SimEvent => ({ type: 'combo', floors, points: floors * floors });

describe('lista misji', () => {
  test('id się nie powtarzają, a kolejne misje tego samego rodzaju są trudniejsze', () => {
    expect(new Set(list.map((m) => m.id)).size).toBe(list.length);
    const last: Record<string, number> = {};
    for (const m of list) { expect(m.n, m.id).toBeGreaterThan(last[m.kind] ?? 0); last[m.kind] = m.n; }
  });

  test('wszystkie da się zrobić: tempo i wysokość skoku mieszczą się w zasadach symulacji', () => {
    for (const m of list.filter((x) => x.kind === 'tempo')) expect(m.n).toBeLessThanOrEqual(MAX_HURRIES + 1);
    expect(JUMP_FLOORS).toBeLessThanOrEqual(jumpFloors(1));
  });

  test('każda misja i każda smuga ma tekst w każdym języku', () => {
    for (const [code, dict] of Object.entries(STRINGS) as [string, Record<string, string>][]) {
      for (const m of list) expect(dict[`mis.${m.kind}`], `${code} mis.${m.kind}`).toContain('{n}');
      for (const m of list) expect(dict[`misHud.${m.kind}`], `${code} misHud.${m.kind}`).toBeTruthy();
      for (const tr of TRAILS) expect(dict[`trail.${tr.id}`], `${code} trail.${tr.id}`).toBeTruthy();
    }
  });

  test('ostatnia nagroda jest za ukończenie wszystkich misji', () => {
    expect(TRAILS.at(-1)!.need).toBe(list.length);
  });
});

describe('postęp', () => {
  test('na początku trwają trzy pierwsze misje', () => {
    expect(new Missions().active.map((m: M) => m.id)).toEqual(list.slice(0, ACTIVE).map((m) => m.id));
  });

  test('ukończona misja ustępuje miejsca następnej dopiero w kolejnym biegu', () => {
    const m = new Missions();
    expect(feed(m, land(24))).toEqual([]);
    expect(feed(m, land(25))).toEqual(['floor25']);
    expect(feed(m, land(60))).toEqual([]);                     // misja „floor 50” jeszcze nie trwała
    expect(m.runDone).toBe(1);
    expect(m.slots.map((x: M) => x.id)).toContain('floor25');
    m.begin();
    expect(m.slots.map((x: M) => x.id)).toEqual(['combo7', 'boosts3', 'bounces100']);
    expect(m.runDone).toBe(0);
  });

  test('misja na jeden bieg zaczyna w każdym biegu od zera, ale pamięta najlepszy wynik', () => {
    const m = new Missions(), floor25 = list[0];
    feed(m, land(20));
    expect(m.runProgress(floor25)).toBe(20);
    m.begin();
    expect(m.runProgress(floor25)).toBe(0);
    expect(m.progress(floor25)).toBe(20);
    expect(feed(m, land(10))).toEqual([]);
    expect(m.progress(floor25)).toBe(20);
  });

  test('suma zbiera się przez wiele biegów i przez zapis', () => {
    let m = new Missions();
    const boost: SimEvent = { type: 'boost', floor: 30 };
    feed(m, boost); m.begin(); feed(m, boost);
    m = new Missions(JSON.parse(JSON.stringify(m.data())));
    expect(m.progress(list[2])).toBe(2);
    expect(feed(m, boost)).toEqual(['boosts3']);
  });

  test('piętra łącznie: liczy się tylko nowa wysokość w biegu, spadki nic nie odejmują', () => {
    const m = new Missions(upTo('climb500'));
    feed(m, land(10), land(4), land(12));
    expect(m.run.climb).toBe(12);
    m.begin(); feed(m, land(5));
    expect(m.progress(list.find((x) => x.id === 'climb500')!)).toBe(17);
  });

  test('bez piwa: piętra po złapaniu boostera już się nie liczą', () => {
    const m = new Missions(upTo('dry50'));
    feed(m, land(33), { type: 'boost', floor: 34 }, land(64));
    expect([m.run.dry, m.run.floor]).toEqual([33, 64]);
    m.begin();
    expect(feed(m, land(49), land(50))).toContain('dry50');
  });

  test('mocne skoki: od czterech pięter, bez lądowania po wyrzucie', () => {
    const m = new Missions(upTo('jumps10'));
    feed(m, land(3), land(7), land(9), land(5), land(9), { type: 'boost', floor: 9 }, land(39), land(43));
    expect(m.run.jumps).toBe(3);                               // 3→7, 5→9, 39→43
  });

  test('odbicia od ścian: tylko w locie, bo w biegu po piętrze dałoby się je nabijać na dole wieży', () => {
    const m = new Missions(upTo('bounces100')), hit: SimEvent = { type: 'bounce', left: true };
    feed(m, hit, hit, { type: 'jump', power: 0 }, hit, land(2), hit);
    expect(m.run.bounces).toBe(1);
  });

  test('combo: najlepsze w biegu i liczba dużych', () => {
    const m = new Missions(upTo('combos10'));
    feed(m, combo(COMBO_FLOORS), combo(COMBO_FLOORS - 1), combo(COMBO_FLOORS + 20));
    expect([m.run.combo, m.run.combos]).toEqual([COMBO_FLOORS + 20, 2]);
  });

  test('tempo: ta sama liczba, którą pokazuje HUD (s.level), a najtrudniejsza misja jest do zrobienia', () => {
    const m = new Missions(upTo('tempo6')), s = createState(1), evs: SimEvent[] = [], done: string[] = [];
    s.scrolling = true; s.level = 1;                           // tak wieża rusza na piętrze startowym (TEMPO 1)
    for (let i = 0; i < 60_000 && s.hurries < MAX_HURRIES; i++) {
      s.hero.y = s.camY + 200; s.hero.vy = 0;                  // bohater trzyma się ekranu, liczy się tylko zegar
      evs.length = 0; step(s, 0, false, evs);
      done.push(...feed(m, ...evs.filter((e) => e.type === 'hurry')));
    }
    expect([s.hurries, m.run.tempo]).toEqual([MAX_HURRIES, s.level]);
    expect(done).toContain('tempo6');
  });

  test('trwające combo widać w postępie od razu, ale misja kończy się dopiero, gdy zostanie zaliczone', () => {
    const m = new Missions(), combo7 = list[1], floor25 = list[0];
    expect([m.runProgress(combo7, 5), m.runProgress(combo7, 30), m.runProgress(floor25, 30)]).toEqual([5, 7, 0]);
    expect(m.done.size).toBe(0);
    expect(m.runProgress(combo7)).toBe(0);                     // combo przepadło
    expect(feed(m, combo(8))).toEqual(['combo7']);
  });

  test('po ukończeniu wszystkich nic już nie trwa', () => {
    const m = new Missions({ done: list.map((x) => x.id) });
    expect(m.active).toEqual([]);
    expect(feed(m, land(500))).toEqual([]);
  });

  test('prawdziwy bieg: zdarzenia symulacji dają te same liczby co jej stan', () => {
    const m = new Missions(), s = createState(12345), evs: SimEvent[] = [];
    let dir = 8;
    for (let i = 0; i < 40_000 && !s.over; i++) {
      if (s.hero.x < 130) dir = 8; else if (s.hero.x > 510) dir = -8;
      evs.length = 0; step(s, dir, true, evs);
      for (const e of evs) m.event(e, score(s));
    }
    expect(s.maxFloor).toBeGreaterThan(5);
    expect(m.run.floor).toBe(s.maxFloor);
    expect(m.run.climb).toBe(s.maxFloor);
    expect(m.run.combo).toBe(s.bestCombo);
    expect(m.run.score).toBe(score(s));
  });
});

describe('nagrody', () => {
  test('smuga odblokowuje się po właściwej liczbie misji i sama się zakłada, dopóki gracz nie wybrał innej', () => {
    const m = new Missions({ done: list.slice(0, 2).map((x) => x.id) });
    expect([m.trail, m.unlocked('snow'), m.pickTrail('snow')]).toEqual(['stars', false, false]);
    m.done.add(list[2].id);
    expect(m.reward()?.id).toBe('snow');
    expect(m.trail).toBe('snow');
    expect(m.pickTrail('stars')).toBe(true);
    for (const x of list.slice(3, 6)) m.done.add(x.id);
    expect(m.reward()?.id).toBe('bubbles');
    expect(m.trail).toBe('stars');
    expect(m.reward(5)).toBeNull();
  });
});

describe('zapis', () => {
  test('uszkodzony zapis nie psuje gry', () => {
    for (const bad of [null, {}, { done: 'x', prog: 7, trail: 5 }, { done: ['nie-ma', 'floor25'], prog: { combo7: 'a', floor50: -3, boosts3: 1.7 }, trail: 'comet' }]) {
      const m = new Missions(bad as never);
      expect(m.trail).toBe('stars');
      expect(m.active.length).toBe(ACTIVE);
    }
    const m = new Missions({ done: ['nie-ma', 'floor25'], prog: { boosts3: 1.7 } } as never);
    expect([[...m.done], m.prog]).toEqual([['floor25'], { boosts3: 1 }]);
  });
});
