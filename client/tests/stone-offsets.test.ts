import test from "node:test";
import assert from "node:assert/strict";
import { Board } from "../src/board";
import { stoneOffsets } from "../src/stone-offsets";

test("fuzzy placement keeps crowded stones apart and inside the board", () => {
  const b = new Board();
  for (const y of [0, 1, 2, 17, 18]) {
    for (let x = 0; x < 19; x++) b.play(x, y, 1);
  }
  const original = b.stones.slice();
  for (let seed = 0; seed < 100; seed++) {
    const d = stoneOffsets(b, seed);
    assert.ok(d.some(value => value !== 0));
    for (const [i, color] of b.stones.entries()) {
      if (!color) continue;
      const x = i % 19, y = Math.floor(i / 19);
      const dx = d[2*i], dy = d[2*i+1];
      assert.ok(x*100 + dx >= -2 && x*100 + dx <= 1802);
      assert.ok(y*100 + dy >= -2 && y*100 + dy <= 1802);
      if (x && b.stones[i-1]) assert.ok(dx >= d[2*i-2]);
      if (y && b.stones[i-19]) assert.ok(dy >= d[2*i-37]);
    }
  }
  assert.deepEqual(b.stones, original);
});
