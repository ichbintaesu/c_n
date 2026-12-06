import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { site } from '../config.ts';
import { escapeXml } from './seo.ts';

const segmenter = new Intl.Segmenter('ja', { granularity: 'grapheme' });

function textLines(text: string, limit: number): string[] {
  const state: { lines: string[]; line: string; width: number } = { lines: [], line: '', width: 0 };
  for (const { segment } of segmenter.segment(text.replace(/\s+/g, ' ').trim())) {
    const width = /^[\x20-\x7e]+$/.test(segment) ? (/[MW@#%&]/.test(segment) ? 0.9 : 0.6) : 1;
    if (state.line && state.width + width > limit && !/^[、。，．！？：；）」』】〕〉》]/u.test(segment)) {
      state.lines.push(state.line.trim());
      state.line = '';
      state.width = 0;
    }
    state.line += segment;
    state.width += width;
  }
  if (state.line.trim()) state.lines.push(state.line.trim());
  return state.lines;
}

export function renderSocialImage(title: string, label: string): Uint8Array {
  const layouts = [56, 52, 48, 44, 40, 36, 32].map((size) => ({ size, lines: textLines(title, 1040 / size) }));
  const layout = layouts.find(({ size, lines }) => lines.length * size * 1.4 <= 300) ?? layouts.at(-1);
  if (!layout) throw new Error('social_image_layout_unavailable');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">'
    + '<rect width="1200" height="630" fill="#fff"/>'
    + '<g font-family="Noto Sans JP">'
    + '<rect x="64" y="59" width="4" height="32" fill="#b84824"/>'
    + '<text x="84" y="89" font-size="34" font-weight="700" fill="#222">' + escapeXml(site.name) + '</text>'
    + '<text x="1136" y="84" text-anchor="end" font-size="20" fill="#707070">技術ニュース</text>'
    + '<path d="M64 122H1136" stroke="#dedede"/>'
    + '<text x="64" y="175" font-size="20" fill="#707070">' + escapeXml(label) + '</text>'
    + layout.lines.map((line, index) => '<text x="64" y="' + (245 + index * layout.size * 1.4) + '" font-size="' + layout.size + '" font-weight="600" fill="#222">' + escapeXml(line) + '</text>').join('')
    + '<path d="M64 533H1136" stroke="#e8e8e8"/>'
    + '<text x="64" y="581" font-size="20" fill="#707070">' + escapeXml(site.description) + '</text>'
    + '</g></svg>';
  return new Resvg(svg, {
    font: { fontFiles: [resolve('assets/fonts/NotoSansJP-Regular.ttf'), resolve('assets/fonts/NotoSansJP-SemiBold.ttf')], loadSystemFonts: false, defaultFontFamily: 'Noto Sans JP' },
  }).render().asPng();
}

export async function renderIcon(size: number): Promise<Uint8Array> {
  const svg = await readFile(resolve('public/favicon.svg'), 'utf8');
  return new Resvg(svg, { fitTo: { mode: 'width', value: size }, font: { loadSystemFonts: false } }).render().asPng();
}
