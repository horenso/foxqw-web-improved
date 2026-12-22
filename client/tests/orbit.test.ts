import test from "node:test";
import assert from "node:assert/strict";
import { camera } from "../src/Orbit";

test("orbit preserves click targets throughout the board and keeps the grid visible", () => {
  for (const angle of [0, -.62, 1.57, 3.14, 5]) {
    for (const tilt of [0, .715, 1.12]) {
      const view = camera({ angle, tilt }, 19.05);
      for (let x = -9; x <= 9; x++) for (let z = -9; z <= 9; z++) {
        const p = view.project(x, z);
        assert.ok(p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1);
        const point = view.unproject(p.x, p.y);
        assert.ok(Math.abs(point.x - x) < 1e-8 && Math.abs(point.z - z) < 1e-8);
      }
    }
  }
});

test("the first degree of tilt keeps the board at top-view size", () => {
  for (const width of [19.05, 20.64]) {
    const top = camera({ angle: 0, tilt: 0 }, width);
    const tilted = camera({ angle: 0, tilt: Math.PI / 180 }, width);
    assert.ok(Math.abs(tilted.span / top.span - 1) < .002);
    const near = tilted.project(width / 2, width / 2);
    assert.ok(near.x <= 1 && near.x > .999);
  }
});
