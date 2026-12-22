import type { camera } from "./Orbit";
// Adapted from horenso/go-reviewer-demos board3d at c793af3.
import { useLayoutEffect, useRef, useState } from "preact/compat";
import type { Renderer } from "./board3d/board.js";

// Keep the original SVG interaction and annotation layers above the WebGL surface.
export function Board3D({ stones, inset, width, step, ready, view, last }: {
  stones: number[];
  view: ReturnType<typeof camera>;
  last: number;
  inset: number;
  width: number;
  step: number;
  ready: (active: boolean) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = useState<{ wasm: Renderer; ptr: number }>();

  useLayoutEffect(() => {
    const canvas = ref.current!;
    let active = true;
    const stop = () => {
      active = false;
      setEngine(undefined);
      ready(false);
    };
    canvas.addEventListener("webglcontextlost", stop);
    async function initialize() {
      const { default: create } = await import("./board3d/board.js");
      const wasm: Renderer = await create({ canvas, locateFile: () => new URL("./board3d/board.wasm", import.meta.url).href });
      if (!active) return;
      const ptr = wasm._initialize();
      if (ptr) setEngine({ wasm, ptr });
    }
    initialize().catch(error => { console.warn("3D board unavailable", error); if (active) stop(); });
    return () => {
      active = false;
      canvas.removeEventListener("webglcontextlost", stop);
    };
  }, [ready]);

  useLayoutEffect(() => {
    if (!engine) return;
    const canvas = ref.current!;
    const { wasm, ptr } = engine;
    const draw = () => {
      const pixels = Math.min(2048, Math.round(canvas.getBoundingClientRect().width * devicePixelRatio));
      if (!pixels) return;
      if (canvas.width !== pixels) canvas.width = canvas.height = pixels;
      wasm.HEAP8.set(stones.map(s => s === 2 ? -1 : s), ptr);
      const { tilt, angle, distance, depth, span, origin } = view;
      wasm._render(19, 19, pixels, pixels, (width / step - 18) / 2, tilt, angle, distance, depth,
        span, span, origin, last, -1);
      ready(true);
    };
    const observer = new ResizeObserver(draw);
    observer.observe(canvas.closest("svg")!);
    draw();
    return () => observer.disconnect();
  }, [engine, stones, width, step, ready, view, last]);

  return <foreignObject x={inset} y={inset} width={width} height={width} pointerEvents="none">
    <canvas id="goban" ref={ref} aria-hidden="true" style={{ display: "block", width: "100%", height: "100%" }} />
  </foreignObject>;
}
