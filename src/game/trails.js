// Smugi za bohaterem: drobinki, które sypią się za nim podczas mocnego skoku (z obrotem). Pierwsza jest od początku,
// kolejne to nagrody za ukończone misje (missions.js). Tylko wygląd – nic tu nie wpływa na bieg.
//
// need – od ilu ukończonych misji, colors – kolory (paper – na mapie Zeszyt, gdzie jasne ginęłyby na kartce),
// shape – kształt drobinki (drawPart w render.js), n – ile naraz, every – co ile sekund, reszta – jak w Game.puff;
// drag – jaką część prędkości bohatera drobinka ciągnie wstecz.
export const TRAILS = [
  { id: 'stars', need: 0, shape: 'star', colors: ['#ffe066', '#7ef0e0', '#ff9ecb', '#ffffff'], paper: ['#3b6fd4', '#d4483b', '#2f9e5b', '#8a4fd0', '#e08a1e', '#1f9aa8'],
    n: 1, every: 0.03, sx: 40, sy: 40, up: 0, life: 0.5, size: 5, g: 120 },
  { id: 'snow', need: 3, shape: 'dot', colors: ['#ffffff', '#dff3ff', '#b8e2ff'], paper: ['#6fa8dc', '#8fbce8', '#4f86c6'],
    n: 2, every: 0.03, sx: 50, sy: 30, up: 0, life: 0.9, size: 3, g: 40 },
  { id: 'bubbles', need: 6, shape: 'ring', colors: ['#ffd86b', '#fff2c0', '#ffc02e'], paper: ['#e08a1e', '#c9740c', '#d99a2b'],
    n: 1, every: 0.035, sx: 40, sy: 20, up: 40, life: 0.8, size: 5, g: -120 },
  { id: 'fire', need: 10, shape: 'dot', colors: ['#ffe066', '#ffb52e', '#ff5a3c'], paper: ['#e08a1e', '#d4483b', '#c62f1d'],
    n: 2, every: 0.02, sx: 30, sy: 30, up: 60, life: 0.4, size: 5, g: -200 },
  { id: 'hearts', need: 15, shape: 'heart', colors: ['#ff5f8f', '#ff9ecb', '#ff3b5c'], paper: ['#d4483b', '#c2356b', '#e0608a'],
    n: 1, every: 0.045, sx: 40, sy: 30, up: 20, life: 0.8, size: 5, g: 20 },
  { id: 'rainbow', need: 20, shape: 'dot', colors: ['#ff5a5a', '#ffb03a', '#ffe94a', '#5fe06a', '#4fb8ff', '#a87bff'], paper: ['#d4483b', '#e08a1e', '#c9a400', '#2f9e5b', '#3b6fd4', '#8a4fd0'],
    n: 1, every: 0.008, sx: 6, sy: 6, up: 0, life: 0.5, size: 5, g: 0, inOrder: true },
  { id: 'comet', need: 24, shape: 'spark', colors: ['#ffffff', '#9ef7ff', '#5ec8ff'], paper: ['#1f9aa8', '#3b6fd4', '#1f2a44'],
    n: 2, every: 0.014, sx: 50, sy: 50, up: 0, life: 0.45, size: 3, g: 0, drag: 0.7 },
];

export const trailById = (id) => TRAILS.find((x) => x.id === id) ?? null;
/** Kolor k-tej drobinki: po kolei (tęcza) albo losowo. */
export function trailColor(tr, k, onPaper) {
  const list = onPaper ? tr.paper : tr.colors;
  return list[tr.inOrder ? Math.floor(k / 4) % list.length : Math.floor(Math.random() * list.length)];
}
