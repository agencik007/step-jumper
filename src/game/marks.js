// Znaczniki na wieży: na wysokości mojego najwyższego piętra i pięter rywali z rankingu. Tu tylko wybór i łączenie
// (rysowanie: render.js → drawMarks, pobieranie: game.js → loadMarks). Ranking układa graczy według punktów,
// a znacznik pokazuje piętro, do którego ktoś doszedł w swoim najlepszym biegu – to dwie różne kolejności.

/** Niżej znaczników nie ma – na samym dole wieży tylko by się tłoczyły. */
export const MARK_MIN = 10;
/** Najwyżej tyle pięter ze znacznikami rywali. */
export const MARK_MAX = 12;

/**
 * Wiersze rankingu → znaczniki rywali [{ floor, who: [{ nick, tag }] }] od najniższego. Bez mojego wiersza (me),
 * bez powtórek tego samego gracza; gracze z tego samego piętra mają wspólny znacznik.
 */
export function rivalMarks(entries) {
  const me = entries.filter((e) => e.me), seen = new Set(me.map(key)), at = new Map();
  for (const e of entries) {
    if (seen.has(key(e)) || !(e.floor >= MARK_MIN)) continue;
    if (!at.has(e.floor) && at.size >= MARK_MAX) continue;
    seen.add(key(e));
    if (!at.has(e.floor)) at.set(e.floor, []);
    at.get(e.floor).push({ nick: e.nick ?? null, tag: e.tag });
  }
  return [...at].map(([floor, who]) => ({ floor, who })).sort((a, b) => a.floor - b.floor);
}
const key = (e) => `${e.tag}|${e.nick ?? ''}`;
