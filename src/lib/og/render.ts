/** Turns a card into a PNG. Server only: this module carries the renderer's Wasm and fonts. */
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import resvgWasm from '@resvg/resvg-wasm/index_bg.wasm';
import type { ReactNode } from 'react';
import satori, { init, type Font } from 'satori/standalone';
import layoutWasm from 'satori/layout.wasm';
import barlow from '@/assets/fonts/barlow-condensed-latin-700.bin';
import barlowExt from '@/assets/fonts/barlow-condensed-latin-ext-700.bin';
import dmSans from '@/assets/fonts/dm-sans-latin-500.bin';
import dmSansExt from '@/assets/fonts/dm-sans-latin-ext-500.bin';
import jetbrains from '@/assets/fonts/jetbrains-mono-latin-500.bin';
import { CARD, display, mono, sans } from './theme';

// The extended sets draw letters such as the ř in Dvořák.
const fonts: Font[] = [
  { name: display, data: barlow, weight: 700 },
  { name: sans, data: dmSans, weight: 500 },
  { name: mono, data: jetbrains, weight: 500 },
  { name: `${display} Ext`, data: barlowExt, weight: 700 },
  { name: `${sans} Ext`, data: dmSansExt, weight: 500 },
];

let ready: Promise<unknown> | undefined;

/** Once per isolate. initWasm throws when called twice, so a failure is not retried in part. */
const start = () => (ready ??= Promise.all([init(layoutWasm), initWasm(resvgWasm)]));

export async function renderCard(card: ReactNode): Promise<Uint8Array<ArrayBuffer>> {
  await start();
  const svg = await satori(card, { ...CARD, fonts });
  // Satori has already turned the text into shapes, so there are no fonts to look for.
  const resvg = new Resvg(svg, { font: { loadSystemFonts: false } });
  const image = resvg.render();
  const png = new Uint8Array(image.asPng());
  image.free();
  resvg.free();
  return png;
}
