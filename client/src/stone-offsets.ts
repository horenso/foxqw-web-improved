import type { Board } from "./board";

// Visual only. Signed hundredths of one grid interval, x/y interleaved.
// Replay a seeded sequence so undo and view changes restore the same layout.
export function stoneOffsets(board: Board, seed: number) {
  const size = board.size;
  const offsets = new Int8Array(size * size * 2);
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  board.moves.forEach(([, x, y], move) => {
    if (x === null || y === null) return;
    const stones = board.history[move + 1] ?? board.stones;
    const p = y * size + x;
    const angle = random() * Math.PI * 2;
    const radius = 9 * Math.sqrt(random());
    // Push only touching neighbors along each axis. Nondecreasing offsets
    // within a contiguous run keep centers at least one grid interval apart.
    function place(axis: number, stride: number, coord: number, delta: number) {
      let lo = coord, hi = coord;
      while (lo > 0 && stones[p + (lo - coord - 1) * stride]) lo--;
      while (hi < size - 1 && stones[p + (hi - coord + 1) * stride]) hi++;
      const amount = Math.max(lo === 0 ? -2 : -9, Math.min(hi === size - 1 ? 2 : 9, Math.round(delta)));
      offsets[2 * p + axis] = amount;
      for (let i = lo; i <= hi; i++) {
        const index = 2 * (p + (i - coord) * stride) + axis;
        offsets[index] = i < coord ? Math.min(offsets[index], amount) : Math.max(offsets[index], amount);
      }
    }
    place(0, 1, x, radius * Math.cos(angle));
    place(1, size, y, radius * Math.sin(angle));
  });
  return offsets;
}
