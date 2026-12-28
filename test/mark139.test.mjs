// The Devanagari mark (owner rule of 2 Dec 2026): first element of body on every page the hub builds, top centre, 6px bold.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const D = '\u0967\u0969\u096f';
const MARK = '<div class="mark139 notranslate" lang="hi" translate="no" aria-hidden="true">' + D + '</div>';
const firstInBody = (html) => html.slice(html.indexOf('>', html.indexOf('<body')) + 1).trimStart().startsWith(MARK);

test('the one page template starts its body with the mark, top centre 6px bold', () => {
  const src = readFileSync(new URL('../src/render.mjs', import.meta.url), 'utf8');
  assert.equal(src.split('<body').length - 1, 1);
  assert(firstInBody(src));
  assert.equal(src.split(D).length - 1, 1);
  const rule = /\.mark139\{[^}]*\}/.exec(src);
  for (const p of ['text-align:center', 'font-size:6px', 'font-weight:700']) assert(rule[0].includes(p));
});
