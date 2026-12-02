// Tło menu (ekran tytułowy, RANKING, OPCJE) – zamiast zatrzymanej sceny gry pod spodem:
// spokojny gradient z dużymi, rozmytymi plamami światła, które powoli dryfują, i drobne iskierki.
// Gradient rysujemy raz do bufora (odświeżany przy zmianie mapy, rozmiaru albo kontrastu), plamy co klatkę
// z gotowych obrazków. Kolory zależą od świata mapy (lód, neon, zeszyt); Stare kino i Retro LCD
// barwi filtr mapy nałożony na całe płótno.
import { H, W } from '../sim';
import { access } from './access.js';
import { canvas, ctx, style } from './gfx.js';
import { hash, mod, reduceMotion } from './util.js';

const BASE = {                                          // gradient od lewego górnego do prawego dolnego rogu
  ice: ['#060a20', '#13245a'],
  neon: ['#0a0120', '#200642'],
  sketch: ['#f7f2e4', '#f7f2e4'],
};
const BLOBS = {
  ice: ['#3a7bd5', '#00d2ff', '#7b5cff', '#4aa8f0', '#7ef0e0'],
  neon: ['#ff3fd0', '#5ef5ff', '#b98cff', '#ff9a4a', '#ff5ee0'],
  sketch: ['#9ec5ff', '#ffb3a7', '#b8ec7a', '#ffe27a', '#d9b3ff'],
};

const cache = document.createElement('canvas');
const cctx = cache.getContext('2d');
let cacheKey = '';
const sprites = {};

/** Rysuje tło menu na całym ekranie (współrzędne logiczne 640×480). */
export function drawMenuBackdrop(g) {
  const world = style.world, light = world === 'sketch';
  const key = `${world}|${access.contrast}|${canvas.width}x${canvas.height}`;
  if (key !== cacheKey) { drawBase(world); cacheKey = key; }
  const c = ctx, t = reduceMotion ? 0 : g.t;
  c.drawImage(cache, 0, 0, W, H);

  const cols = BLOBS[world];
  c.save();
  if (!light) c.globalCompositeOperation = 'lighter';
  c.globalAlpha = (light ? 0.45 : 0.28) * (access.contrast ? 0.4 : 1);   // wysoki kontrast: plamy słabsze
  for (let i = 0; i < 9; i++) {
    const r = 140 + hash(i, 51) * 160;
    const x = W * hash(i, 52) + Math.sin(t * (0.07 + hash(i, 53) * 0.08) + i * 2) * 120;
    const y = H * hash(i, 54) + Math.cos(t * (0.06 + hash(i, 55) * 0.07) + i) * 90;
    c.drawImage(blobSprite(cols[i % cols.length]), x - r, y - r, r * 2, r * 2);
  }
  c.restore();

  // drobne iskierki unoszące się w górę
  c.save();
  c.fillStyle = light ? 'rgba(31,42,68,.25)' : 'rgba(255,255,255,.5)';
  for (let i = 0; i < 26; i++) {
    const y = H - mod(hash(i, 61) * H + t * (4 + hash(i, 62) * 8), H);
    const x = hash(i, 63) * W + Math.sin(t * 0.5 + i) * 6;
    c.globalAlpha = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * 1.3 + i));
    c.beginPath(); c.arc(x, y, 1 + hash(i, 64) * 1.2, 0, 7); c.fill();
  }
  c.restore();
}

function drawBase(world) {
  const scale = Math.max(1, canvas.width / W);
  cache.width = Math.round(W * scale); cache.height = Math.round(H * scale);
  const c = cctx, [a, b] = BASE[world];
  c.setTransform(scale, 0, 0, scale, 0, 0);
  const gr = c.createLinearGradient(0, 0, W, H);
  gr.addColorStop(0, a); gr.addColorStop(1, b);
  c.fillStyle = gr; c.fillRect(0, 0, W, H);
  if (access.contrast) {                               // wysoki kontrast: tło spokojniejsze, napisy wyraźniejsze
    c.fillStyle = world === 'sketch' ? 'rgba(247,242,228,.7)' : 'rgba(4,6,20,.6)';
    c.fillRect(0, 0, W, H);
  }
}

/** Miękka plama w danym kolorze – rysowana raz, potem tylko kopiowana. */
function blobSprite(color) {
  if (sprites[color]) return sprites[color];
  const s = document.createElement('canvas'); s.width = s.height = 256;
  const g = s.getContext('2d'), gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, color); gr.addColorStop(1, color + '00');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  return (sprites[color] = s);
}
