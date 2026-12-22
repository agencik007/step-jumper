// Znaczniki na wieży: które piętra rywali pokazać i pod czyim nickiem.
import { describe, expect, test } from 'vitest';
import { MARK_MAX, MARK_MIN, rivalMarks } from '../src/game/marks.js';

const e = (nick: string | null, floor: number, extra = {}) => ({ nick, tag: nick ?? 'AB12', floor, ...extra });

describe('znaczniki rywali', () => {
  test('od najniższego, a gracze z tego samego piętra razem', () => {
    const m = rivalMarks([e('Ola', 90), e('Jan', 40), e('Ewa', 90)]);
    expect(m.map((x) => [x.floor, x.who.map((w: { nick: string }) => w.nick)])).toEqual([[40, ['Jan']], [90, ['Ola', 'Ewa']]]);
  });

  test('bez mojego wiersza, także gdy ten sam wiersz jest w rankingu bez znacznika „ja”', () => {
    expect(rivalMarks([e('Ja', 70), e('Ola', 50), e('Ja', 70, { me: true })]).map((x) => x.floor)).toEqual([50]);
  });

  test('ten sam gracz z dwóch list tylko raz, bez pięter przy samym dole', () => {
    const m = rivalMarks([e('Ola', 50), e('Ola', 50), e('Jan', MARK_MIN - 1), e(null, MARK_MIN)]);
    expect(m.map((x) => [x.floor, x.who.length])).toEqual([[MARK_MIN, 1], [50, 1]]);
  });

  test(`najwyżej ${MARK_MAX} pięter`, () => {
    expect(rivalMarks(Array.from({ length: 30 }, (_, i) => e(`g${i}`, 20 + i)))).toHaveLength(MARK_MAX);
    expect(rivalMarks([])).toEqual([]);
  });
});
