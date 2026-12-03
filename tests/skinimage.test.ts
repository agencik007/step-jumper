// Wymiary obrazka z nagłówka (PNG, WebP) i odrzucanie zbyt dużych obrazów, zanim przeglądarka zacznie je dekodować.
import { describe, expect, test } from 'vitest';
import { MAX_FILE, imageSize } from '../src/game/skinpack.js';
import { zipFiles } from '../src/game/zip.js';
import { REMOTE_IMG, prepareImage, readPack, unpackZip } from '../src/game/skins.js';

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le = (n: number, bytes: number) => Array.from({ length: bytes }, (_, i) => (n >>> (8 * i)) & 255);
const png = (w: number, h: number) => new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, ...be32(13), ...ascii('IHDR'), ...be32(w), ...be32(h), 8, 6, 0, 0, 0]);
const webp = (fourcc: string, body: number[]) => new Uint8Array([...ascii('RIFF'), ...le(4 + 8 + body.length, 4), ...ascii('WEBP'), ...ascii(fourcc), ...le(body.length, 4), ...body]);
const vp8 = (w: number, h: number) => webp('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, ...le(w, 2), ...le(h, 2)]);
const vp8l = (w: number, h: number) => webp('VP8L', [0x2f, ...le(((w - 1) | ((h - 1) << 14)) >>> 0, 4), 0, 0, 0, 0, 0]);
const vp8x = (w: number, h: number) => webp('VP8X', [0, 0, 0, 0, ...le(w - 1, 3), ...le(h - 1, 3)]);

describe('wymiary z nagłówka', () => {
  test('PNG i trzy odmiany WebP', () => {
    expect(imageSize(png(640, 480))).toEqual({ w: 640, h: 480, type: 'png' });
    expect(imageSize(vp8(321, 123))).toEqual({ w: 321, h: 123, type: 'webp' });
    expect(imageSize(vp8l(4000, 3000))).toEqual({ w: 4000, h: 3000, type: 'webp' });
    expect(imageSize(vp8x(70000, 2))).toEqual({ w: 70000, h: 2, type: 'webp' });
  });

  test('ucięty nagłówek, inny format, śmieci i zerowy wymiar – null', () => {
    expect(imageSize(png(640, 480).subarray(0, 20))).toBeNull();
    expect(imageSize(vp8x(10, 10).subarray(0, 26))).toBeNull();
    expect(imageSize(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(30).fill(0)]))).toBeNull();
    expect(imageSize(new Uint8Array(40))).toBeNull();
    expect(imageSize(png(0, 10))).toBeNull();
  });
});

describe('limity przed dekodowaniem', () => {
  const blob = (b: Uint8Array) => new Blob([b as Uint8Array<ArrayBuffer>]);

  test('plik gracza: za duży bok albo za dużo pikseli', async () => {
    await expect(prepareImage(blob(png(20000, 20000)))).rejects.toThrow('big');
    await expect(prepareImage(blob(png(8193, 1)))).rejects.toThrow('big');
    await expect(prepareImage(blob(png(4097, 4096)))).rejects.toThrow('big');
    await expect(prepareImage(blob(new Uint8Array(40)))).rejects.toThrow('decode');
  });

  test('paczka z rankingu: tylko PNG do 1024 px', async () => {
    await expect(prepareImage(blob(png(1025, 10)), REMOTE_IMG)).rejects.toThrow('big');
    await expect(prepareImage(blob(vp8x(10, 10)), REMOTE_IMG)).rejects.toThrow('decode');
  });

  test('ZIP gracza z dużym dodatkowym plikiem się rozpakowuje – limit jednego obrazka dotyczy tylko klatek', async () => {
    const z = zipFiles([{ name: 'head.png', data: png(10, 10) }, { name: 'arkusz.png', data: new Uint8Array(MAX_FILE + 1) }]);
    expect((await unpackZip(z)).map((e) => e.name)).toEqual(['head.png', 'arkusz.png']);
  });

  test('readPack zgłasza za duży obraz komunikatem o rozmiarze', async () => {
    await expect(readPack([{ name: 'head.png', blob: blob(png(20000, 20000)) }])).rejects.toMatchObject({ key: 'cr.err.big' });
  });
});
