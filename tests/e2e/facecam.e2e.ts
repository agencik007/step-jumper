// KREATOR → „Głowa z aparatu” w prawdziwej przeglądarce: aparat z udawanej kamery Chromium (obraz testowy bez twarzy),
// wczytanie MediaPipe i podpowiedź, wyłączenie aparatu po wyjściu, a bez aparatu – komunikat i zdjęcie z galerii.
// Samo wycinanie głowy z prawdziwej twarzy sprawdzają testy jednostkowe (tests/facefit.test.ts) na sztucznej siatce twarzy.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function openCam(page: Page) {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('stepjumper.prefs.v1', JSON.stringify({ lang: 'pl' })));
  await page.reload();
  await page.waitForFunction(() => !!(window as unknown as { __game?: unknown }).__game);
  await page.evaluate(() => (window as unknown as { __game: { openCreator(): void } }).__game.openCreator());
  await page.click('#crCam');
  await expect(page.locator('#crCamView')).toBeVisible();
}

test.use({
  permissions: ['camera'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
});

test.describe('z aparatem', () => {
  test('podgląd z aparatu, podpowiedź bez twarzy i wyłączenie aparatu po Anuluj', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openCam(page);
    await expect(page.locator('#camHint')).toHaveText('Pokaż twarz w owalu', { timeout: 25000 });   // modele wczytane, pętla działa
    expect(await page.evaluate(() => (document.getElementById('camVideo') as HTMLVideoElement).videoWidth)).toBeGreaterThan(0);
    await expect(page.locator('#camShot')).toBeDisabled();
    await page.click('#camCancel');
    await expect(page.locator('#crListView')).toBeVisible();
    expect(await page.evaluate(() => (document.getElementById('camVideo') as HTMLVideoElement).srcObject)).toBeNull();
    expect(errors).toEqual([]);
  });
});

test.describe('anulowanie w trakcie czekania na aparat', () => {
  type W = { __streams: MediaStream[]; __release: (() => void)[] };
  // aparat „długo się włącza”: strumień jest gotowy, ale gra dostaje go dopiero po zwolnieniu z testu
  test.beforeEach(async ({ page }) => {
    // modele MediaPipe nie są tu potrzebne – nie dochodzą, więc te testy nie obciążają maszyny pozostałym
    await page.route(/\.(task|tflite|wasm)$/, () => {});
    await page.addInitScript(() => {
      const w = window as unknown as W, orig = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      w.__streams = []; w.__release = [];
      navigator.mediaDevices.getUserMedia = async (c) => {
        const s = await orig(c);
        await new Promise<void>((r) => { w.__streams.push(s); w.__release.push(r); });
        return s;
      };
    });
  });
  const pending = (page: Page, n: number) => page.waitForFunction((k) => (window as unknown as W).__release.length === k, n, { timeout: 15000 });
  const release = (page: Page, i: number) => page.evaluate(async (k) => { (window as unknown as W).__release[k](); await new Promise((r) => setTimeout(r, 300)); }, i);
  const cameras = (page: Page) => page.evaluate(() => {
    const src = (document.getElementById('camVideo') as HTMLVideoElement).srcObject;
    return (window as unknown as W).__streams.map((s) => ({ live: s.getTracks().some((t) => t.readyState === 'live'), shown: s === src }));
  });

  test('spóźniony strumień jest od razu zatrzymany', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openCam(page);
    await pending(page, 1);
    await page.click('#camCancel');
    await expect(page.locator('#crListView')).toBeVisible();
    await release(page, 0);
    expect(await cameras(page)).toEqual([{ live: false, shown: false }]);
    expect(errors).toEqual([]);
  });

  test('dwa szybkie dotknięcia: żaden aparat nie zostaje włączony po Anuluj', async ({ page }) => {
    await openCam(page);
    await pending(page, 1);                              // moduł aparatu już wczytany – drugie otwarcie idzie bez przerw
    await page.click('#camCancel');
    await release(page, 0);
    await page.evaluate(() => { const b = document.getElementById('crCam')!; b.click(); b.click(); });
    await pending(page, 3);
    await release(page, 1);
    await release(page, 2);
    await page.click('#camCancel');
    expect((await cameras(page)).map((c) => c.live)).toEqual([false, false, false]);
  });

  test('stary strumień nie zastępuje aparatu otwartego ponownie', async ({ page }) => {
    await openCam(page);
    await pending(page, 1);
    await page.click('#camCancel');
    await page.click('#crCam');
    await pending(page, 2);
    await release(page, 1);
    await release(page, 0);
    expect(await cameras(page)).toEqual([{ live: false, shown: false }, { live: true, shown: true }]);
    await page.click('#camCancel');
    expect(await cameras(page)).toEqual([{ live: false, shown: false }, { live: false, shown: false }]);
  });
});

test('bez aparatu: komunikat, a zdjęcie z galerii bez twarzy – czytelny błąd', async ({ page }) => {
  await page.addInitScript(() => {                       // urządzenie bez kamery
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('brak', 'NotFoundError'));
  });
  await openCam(page);
  await expect(page.locator('#camHint')).toContainText(/aparat/i, { timeout: 15000 });
  await expect(page.locator('#camShot')).toBeHidden();
  await page.evaluate(async () => {                       // jednolity obrazek – nie ma na nim twarzy
    const c = document.createElement('canvas'); c.width = 320; c.height = 240;
    const x = c.getContext('2d')!; x.fillStyle = '#4a7'; x.fillRect(0, 0, 320, 240);
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'zdjecie.png', { type: 'image/png' }));
    const inp = document.getElementById('camFile') as HTMLInputElement;
    inp.files = dt.files;
    inp.dispatchEvent(new Event('change'));
  });
  await expect(page.locator('#camHint')).toHaveText('Nie widać twarzy. Spróbuj jeszcze raz albo wybierz inne zdjęcie.', { timeout: 25000 });
  await expect(page.locator('#camUse')).toBeHidden();
});
