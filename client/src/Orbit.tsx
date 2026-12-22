type View = { angle: number; tilt: number };

// Camera and inverse projection from go-reviewer-demos, in grid units.
export function camera({ angle, tilt }: View, width: number) {
  const c = Math.cos(angle), s = Math.sin(angle), ct = Math.cos(tilt), st = Math.sin(tilt);
  const depth = width * .067, distance = angle || tilt ? width * 1.78 : 100;
  let half = 0, near = 0, far = 0;
  for (const x of [-width/2, width/2]) for (const z of [-width/2, width/2]) {
    const along = x*s + z*c;
    for (const y of [0, -depth]) {
      const k = distance / (distance - along*st - y*ct);
      half = Math.max(half, Math.abs(x*c - z*s)*k);
      near = Math.min(near, (along*ct - y*st)*k);
      far = Math.max(far, (along*ct - y*st)*k);
    }
  }
  const span = angle || tilt ? 1.065 * Math.max(2*half, far-near) : width;
  const origin = (span-near-far)/2;
  return { angle, tilt, distance, depth, span, origin, border: (width-18)/2,
    project(x: number, z: number, y = 0) {
      const along = x*s + z*c;
      const scale = distance / (distance - along*st - y*ct) / span;
      return { x: .5 + (x*c-z*s)*scale, y: origin/span + (along*ct-y*st)*scale, scale };
    },
    unproject(u: number, v: number) {
      const y = v*span-origin;
      const z = y/(ct + y*st/distance);
      const x = (u-.5)*span*(1-z*st/distance);
      return { x: x*c+z*s, z: z*c-x*s };
    },
  };
}
