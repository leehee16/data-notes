import test from 'node:test';
import assert from 'node:assert/strict';
import { homeTiles, pinnedTiles } from '../admin/home-tiles.js';

test('tile keys fit the home.tile_pins check and are unique', () => {
  const keys = homeTiles.map(t => t.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const key of keys) assert.match(key, /^[a-z][a-z-]{0,39}$/);
});

test('pinned tiles keep pin order and drop unknown keys', () => {
  const tiles = pinnedTiles([{tile_key:'notes'}, {tile_key:'gone'}, {tile_key:'clipboard'}]);
  assert.deepEqual(tiles.map(t => t.key), ['notes', 'clipboard']);
  assert.deepEqual(pinnedTiles(null), []);
});
