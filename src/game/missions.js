// MISJE: cele poza rankingiem. Zawsze trwają trzy (pierwsze nieukończone z listy), a następna wchodzi dopiero przed kolejnym
// biegiem. Nagrody to smugi za bohaterem (trails.js) – czysto wizualne, więc symulacja i ranking o misjach nic nie wiedzą.
//
// Ten plik to sama logika bez rysowania: gra podaje zdarzenia symulacji (SimEvent), a misje liczą z nich postęp.
// Postęp jest w localStorage tego urządzenia.
import { fmt } from './format.js';
import { t } from './i18n.js';
import { TRAILS, trailById } from './trails.js';

/** Tyle misji trwa naraz. */
export const ACTIVE = 3;
/** Misja „mocne skoki”: skok liczy się od tylu pięter. */
export const JUMP_FLOORS = 4;
/** Misja „kilka dużych combo”: combo liczy się od tylu pięter. */
export const COMBO_FLOORS = 15;

/** Rodzaje misji zbierane przez wiele biegów; pozostałe trzeba zrobić w jednym biegu. */
const SUMS = new Set(['boosts', 'bounces', 'climb', 'combos']);

/**
 * Lista misji, od najłatwiejszych. Kolejność i id są zapisane u graczy – id nie wolno zmieniać ani używać ponownie,
 * nowe misje dopisuj na końcu. kind – co liczymy (Missions.event), n – ile trzeba; tekst: strings.js, klucz mis.<kind>.
 */
export const MISSIONS = [
  ['floor', 25], ['combo', 7], ['boosts', 3], ['bounces', 100], ['floor', 50], ['combo', 15],
  ['climb', 500], ['dry', 50], ['score', 1500], ['jumps', 10], ['floor', 100], ['combo', 30],
  ['boosts', 15], ['tempo', 4], ['combos', 10], ['dry', 100], ['climb', 3000], ['score', 5000],
  ['floor', 200], ['combo', 60], ['jumps', 40], ['tempo', 6], ['combo', 100], ['floor', 300],
].map(([kind, n]) => ({ id: `${kind}${n}`, kind: String(kind), n: Number(n) }));

/** Treść misji w bieżącym języku. */
export const missionText = (m) => t(`mis.${m.kind}`, { n: fmt(m.n), jump: JUMP_FLOORS, combo: COMBO_FLOORS });

/** Krótka nazwa misji do prawej kolumny w biegu (cel jest obok, w postępie). */
export const missionShort = (m) => t(`misHud.${m.kind}`, { jump: JUMP_FLOORS, combo: COMBO_FLOORS });

const emptyRun = () => ({ floor: 0, combo: 0, boosts: 0, bounces: 0, climb: 0, dry: 0, score: 0, jumps: 0, tempo: 0, combos: 0 });
const count = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

export class Missions {
  /** saved – to, co zwróciło data() (albo cokolwiek z localStorage: śmieci są pomijane). */
  constructor(saved = {}) {
    const ids = new Set(MISSIONS.map((m) => m.id));
    /** @type {Set<string>} */
    this.done = new Set(Array.isArray(saved?.done) ? saved.done.filter((id) => ids.has(id)) : []);
    /** Najlepszy dotychczasowy postęp misji (dla sum – uzbierane do tej pory). */
    /** @type {Record<string, number>} */
    this.prog = {};
    for (const id of ids) { const v = count(saved?.prog?.[id]); if (v) this.prog[id] = v; }
    this.trail = this.unlocked(saved?.trail) ? saved.trail : TRAILS[0].id;
    this.picked = !!saved?.picked;       // gracz sam wybrał smugę – nowa nie zakłada się już sama
    this.run = emptyRun();
    this.slots = this.active;
    this.begin();
  }
  data() { return { done: [...this.done], prog: { ...this.prog }, trail: this.trail, picked: this.picked }; }

  /** Trwające misje: pierwsze nieukończone z listy. */
  get active() { return MISSIONS.filter((m) => !this.done.has(m.id)).slice(0, ACTIVE); }
  get total() { return MISSIONS.length; }
  /** Postęp misji do pokazania poza biegiem (0…n). */
  progress(m) { return this.done.has(m.id) ? m.n : Math.min(m.n, this.prog[m.id] ?? 0); }

  // ── bieg ──
  /** Początek biegu: slots – misje tego biegu (nie zmieniają się do jego końca). */
  begin() {
    this.slots = this.active;
    this.base = Object.fromEntries(this.slots.map((m) => [m.id, this.prog[m.id] ?? 0]));
    this.run = emptyRun();
    this.last = 0;                       // piętro ostatniego lądowania
    this.flying = false;                 // wyrzut z boostera: lądowanie po nim nie jest skokiem
    this.air = false;                    // w locie: odbicia w biegu po piętrze się nie liczą (można by je nabijać na dole)
  }
  /** Ile misji ukończono w tym biegu. */
  get runDone() { return this.slots.filter((m) => this.done.has(m.id)).length; }
  /**
   * Postęp misji w tym biegu: w jednym biegu – od zera, sumy – razem z tym, co uzbierane wcześniej. combo – piętra
   * trwającego combo: misja „combo” pokazuje je na bieżąco, choć ukończy się dopiero, gdy combo zostanie zaliczone.
   */
  runProgress(m, combo = 0) {
    if (this.done.has(m.id)) return m.n;
    return Math.min(m.n, m.kind === 'combo' ? Math.max(this.run.combo, combo) : this.value(m));
  }
  value(m) { return (SUMS.has(m.kind) ? this.base[m.id] : 0) + this.run[m.kind]; }

  /** Zdarzenie symulacji i wynik po nim; zwraca misje ukończone właśnie teraz. */
  event(e, score = 0) {
    const r = this.run;
    switch (e.type) {
      case 'jump': this.air = true; return [];
      case 'land':
        if (!this.flying && e.floor - this.last >= JUMP_FLOORS) r.jumps++;
        this.flying = false; this.air = false; this.last = e.floor;
        if (e.floor > r.floor) {
          r.climb += e.floor - r.floor; r.floor = e.floor;
          if (!r.boosts) r.dry = e.floor;
        }
        break;
      case 'combo':
        r.combo = Math.max(r.combo, e.floors);
        if (e.floors >= COMBO_FLOORS) r.combos++;
        break;
      case 'boost': r.boosts++; this.flying = true; this.air = true; break;
      case 'bounce': if (this.air) r.bounces++; break;
      case 'hurry': r.tempo = Math.max(r.tempo, e.level); break;
      default: return [];
    }
    r.score = Math.max(r.score, score);
    const fresh = [];
    for (const m of this.slots) {
      if (this.done.has(m.id)) continue;
      const v = this.value(m);
      if (v > (this.prog[m.id] ?? 0)) this.prog[m.id] = v;
      if (v >= m.n) { this.done.add(m.id); delete this.prog[m.id]; fresh.push(m); }
    }
    return fresh;
  }

  // ── nagrody: smugi za bohaterem ──
  /** Czy smuga o tym id jest już zdobyta. */
  unlocked(id) { const tr = trailById(id); return !!tr && this.done.size >= tr.need; }
  /** Wybór smugi przez gracza; false – jeszcze zablokowana. */
  pickTrail(id) {
    if (!this.unlocked(id)) return false;
    this.trail = id; this.picked = true;
    return true;
  }
  /** Smuga odblokowana dokładnie tą liczbą misji (null – żadna). Zakłada się sama, dopóki gracz nie wybrał własnej. */
  reward(size = this.done.size) {
    const tr = TRAILS.find((x) => x.need > 0 && x.need === size) ?? null;
    if (tr && !this.picked) this.trail = tr.id;
    return tr;
  }
}
