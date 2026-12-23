import type { camera } from "./Orbit";
// Adapted from horenso/go-reviewer-demos board3d at c793af3.
import { useLayoutEffect, useRef, useState } from "preact/compat";
import type { Renderer } from "./board3d/board.js";

// Keep the original SVG interaction and annotation layers above the WebGL surface.
export function Board3D({ wood, shadow, thickness, flatBase, offsets, stones, inset, width, coordinates, ready, view, last }: {
  wood: number;
  shadow: number;
  thickness: number;
  flatBase: boolean;
  offsets?: Int8Array;
  stones: number[];
  view: ReturnType<typeof camera>;
  last: number;
  inset: number;
  width: number;
  coordinates: boolean;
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
      const wasm: Renderer = await create({ canvas, coordinates, locateFile: () => new URL("./board3d/board.wasm", import.meta.url).href });
      if (!active) return;
      const ptr = wasm._initialize();
      if (ptr) setEngine({ wasm, ptr });
      else stop();
    }
    initialize().catch(error => { console.warn("3D board unavailable", error); if (active) stop(); });
    return () => {
      active = false;
      canvas.removeEventListener("webglcontextlost", stop);
      canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [ready, coordinates]);

  // Match the display resolution, including page zoom, within a bounded GPU budget.
  const [pixels, setPixels] = useState(0);
  useLayoutEffect(() => {
    const canvas = ref.current!;
    const viewport = window.visualViewport;
    function resize() {
      const displayScale = window.devicePixelRatio * (viewport?.scale ?? 1);
      const width = canvas.getBoundingClientRect().width;
      setPixels(Math.min(2048, Math.round(width * displayScale)));
    }
    const observer = new ResizeObserver(resize);
    observer.observe(canvas.closest("svg")!);
    window.addEventListener("resize", resize);
    viewport?.addEventListener("resize", resize);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resize);
      viewport?.removeEventListener("resize", resize);
    };
  }, []);

  useLayoutEffect(() => {
    if (!engine) return;
    const { wasm, ptr } = engine;
    wasm.HEAP8.set(stones.map(s => s === 2 ? -1 : s), ptr);
    // The renderer stores the 361 colors followed by interleaved x/y offsets.
    if (offsets) wasm.HEAP8.set(offsets, ptr + 361);
    else wasm.HEAP8.fill(0, ptr + 361, ptr + 3 * 361);
  }, [engine, stones, offsets]);

  useLayoutEffect(() => {
    if (!engine || !pixels) return;
    const canvas = ref.current!;
    if (canvas.width !== pixels) canvas.width = canvas.height = pixels;
    const { tilt, angle, distance, depth, span, origin, border } = view;
    engine.wasm._render(19, 19, pixels, pixels, border, tilt, angle, distance, depth,
      span, span, origin, last, -1, wood, shadow, thickness, Number(flatBase));
    if (!canvas.dataset.rendered) {
      canvas.dataset.rendered = coordinates ? "coordinates" : "plain";
      ready(true);
    }
  }, [engine, pixels, stones, offsets, ready, view, last, coordinates, wood, shadow, thickness, flatBase]);

  return <foreignObject x={inset} y={inset} width={width} height={width} pointerEvents="none">
    <canvas id="goban" ref={ref} aria-hidden="true" style={{ display: "block", width: "100%", height: "100%" }} />
  </foreignObject>;
}
