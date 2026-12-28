// The Devanagari mark (owner rule of 2 Dec 2026) is in the one page template of the hub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('the page template carries the mark', () => {
  const src = readFileSync(new URL('../src/render.mjs', import.meta.url), 'utf8');
  assert.ok(src.includes('translate="no" aria-hidden="true">\u0967\u0969\u096f</span></p></main>'));
});
