// Czcionka gry: Rubik, dołączona do paczki (działa offline i wygląda tak samo na każdym urządzeniu).
import '@fontsource-variable/rubik/wght.css';

const FAMILY = 'Rubik Variable';

/** Rodzina czcionek interfejsu: płótno (gfx.js) i okienka HTML (zmienna CSS --ui-font w index.html). */
export const BASE_FONT = `"${FAMILY}", "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
document.documentElement.style.setProperty('--ui-font', BASE_FONT);

/** Czeka (najwyżej 2 s) na wczytanie czcionki – płótno nie czeka samo i pierwsze klatki narysowałoby zastępczą. */
export function fontsReady() {
  if (!document.fonts) return Promise.resolve();
  const load = Promise.all(['800', '700', '600'].map((w) => document.fonts.load(`${w} 20px "${FAMILY}"`, 'AĄŻÓß')));
  return Promise.race([load, new Promise((r) => setTimeout(r, 2000))]).catch(() => {});
}
