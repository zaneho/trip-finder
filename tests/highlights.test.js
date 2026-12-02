import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickHighlights } from '../src/highlights.js';

const img = (name) => ({ name, thumb: `https://thumb/${name}.jpg`, page: `https://commons/${name}`, credit: 'A. Photographer, CC BY-SA 4.0' });
const kyoto = {
  city: img('Kyoto'),
  unesco: [img('Kiyomizu-dera'), img('Kinkaku-ji')],
  parks: [img('Biwako park')],
  ski: [],
  beaches: [img('Some beach')],
};

test('city photo comes first, then one per chosen interest in order', () => {
  assert.deepEqual(pickHighlights(kyoto, ['history', 'nature']).map((h) => h.name), ['Kyoto', 'Kiyomizu-dera', 'Biwako park']);
});

test('at most 3 photos', () => {
  assert.equal(pickHighlights(kyoto, ['history', 'nature', 'beaches']).length, 3);
});

test('a single interest fills the strip from its own category', () => {
  assert.deepEqual(pickHighlights(kyoto, ['history']).map((h) => h.name), ['Kyoto', 'Kiyomizu-dera', 'Kinkaku-ji']);
});

test('interests with no photos are skipped; festivals adds none', () => {
  assert.deepEqual(pickHighlights(kyoto, ['snow', 'festivals']).map((h) => h.name), ['Kyoto']);
});

test('no city photo: starts with interests', () => {
  assert.deepEqual(pickHighlights({ ...kyoto, city: null }, ['nature']).map((h) => h.name), ['Biwako park']);
});

test('duplicate photos are shown once', () => {
  const same = { city: img('Kyoto'), unesco: [img('Kyoto')], parks: [] };
  assert.equal(pickHighlights(same, ['history']).length, 1);
});

test('missing highlights for a place gives an empty strip', () => {
  assert.deepEqual(pickHighlights(undefined, ['history']), []);
});

test('new interests pick photos from their own categories', () => {
  const h = { city: img('Tokyo'), themeparks: [img('Tokyo Disneyland')], museums: [img('Tokyo National Museum')], hotsprings: [img('Hakone')] };
  assert.deepEqual(pickHighlights(h, ['themeparks', 'museums', 'hotsprings']).map((p) => p.name), ['Tokyo', 'Tokyo Disneyland', 'Tokyo National Museum']);
  assert.deepEqual(pickHighlights(h, ['hotsprings', 'food']).map((p) => p.name), ['Tokyo', 'Hakone']);
});
