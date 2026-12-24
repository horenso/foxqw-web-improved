import { camera } from "./Orbit";
import { BoardSettings, useAppearance, woods } from "./BoardSettings";
import { FloatingConfirm } from "./FloatingConfirm";
import { useMemo } from "preact/hooks";
import { Board3D } from "./Board3D";
import { Fragment, memo, useLayoutEffect, useRef, useState, type PointerEvent, type MouseEvent } from "preact/compat";
import { stoneOffsets } from "./stone-offsets";
import { Board } from "./board.ts";
import { clockReading } from "./clock.ts";
import { blocked, boardAvailable, reviewAvailable, type UIState } from "./state";
const extent = 840,
  margin = 48,
  size = 19;
const step = (extent - 2 * margin) / (size - 1),
  radius = step / 2;
const edgePadding = step * 0.025;
const inset = margin - radius - edgePadding,
  width = extent - 2 * inset;
// Whole-pixel gutters keep the wood and adjacent player card edges aligned.
export const coordinateGutterPixels = 27;
const location = (p: number, offsets?: Int8Array) => ({
  cx: margin + (p % size + (offsets?.[2*p] ?? 0)/100) * step,
  cy: margin + (Math.floor(p / size) + (offsets?.[2*p+1] ?? 0)/100) * step,
});
export function pointAt(
  event: MouseEvent<SVGSVGElement> | PointerEvent<SVGSVGElement>,
  view?: ReturnType<typeof camera>,
): number | null {
  const rect = event.currentTarget.getBoundingClientRect();
  if (
    !rect.width ||
    !rect.height ||
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  )
    return null;
  const viewBox = event.currentTarget.viewBox.baseVal;
  const px = viewBox.x + ((event.clientX - rect.left) * viewBox.width) / rect.width;
  const py = viewBox.y + ((event.clientY - rect.top) * viewBox.height) / rect.height;
  if (view) {
    const { x, z } = view.unproject((px-inset)/width, (py-inset)/width);
    const col = Math.round(x+9), row = Math.round(z+9);
    return col >= 0 && col < size && row >= 0 && row < size ? row*size+col : null;
  }
  const x = Math.round((px - margin) / step),
    y = Math.round((py - margin) / step);
  if (x < 0 || x >= size || y < 0 || y >= size) return null;
  return (px - margin - x * step) ** 2 + (py - margin - y * step) ** 2 <=
    radius ** 2
    ? y * size + x
    : null;
}
export function playablePoint(
  state: UIState,
  point: number | null,
): number | null {
  const s = state.review ? { ...state.session, ...state.review } : state.session;
  const reviewing = reviewAvailable(s);
  if (
    point === null ||
    !boardAvailable(s) ||
    !!s.estimation ||
    (s.spectating && !s.game_over && !state.review) ||
    (!reviewing && blocked(s)) ||
    !!state.prompt ||
    (!reviewing && s.color !== s.turn) ||
    !s.gameId
  )
    return null;
  const board = new Board();
  board.stones = s.stones;
  board.turn = s.turn;
  board.history = s.koStones ? [s.koStones] : [];
  try {
    board.checkMove(point % size, Math.floor(point / size));
    return point;
  } catch {
    return null;
  }
}
function Stone({
  offsets,
  point,
  color,
}: {
  offsets?: Int8Array;
  point: number;
  color: number;
}) {
  const { cx, cy } = location(point, offsets),
    name = color === 1 ? "black" : "white";
  const glowX = cx - radius * 0.2,
    glowY = cy - radius * 0.24;
  return (
    <g
      className={`stone stone-${name}`}
      filter="url(#stone-shadow)"
    >
      <circle cx={cx} cy={cy} r={radius} fill={`url(#${name}-stone)`} />
      {color !== 1 && (
        <ellipse
          cx={glowX}
          cy={glowY}
          rx={radius * 0.66}
          ry={radius * 0.48}
          transform={`rotate(-45 ${glowX} ${glowY})`}
          fill="url(#white-stone-glow)"
        />
      )}
    </g>
  );
}
// Stones only change when the position changes, not on clocks or hover.
const BoardStones = memo(function BoardStones({ stones, offsets }: { stones: number[]; offsets?: Int8Array }) {
  return (
    <g className="board-stones" pointerEvents="none">
      {stones.map((color, p) =>
        color ? (
          <Stone
            offsets={offsets}
            key={p}
            point={p}
            color={color}
          />
        ) : null,
      )}
    </g>
  );
});

export function BoardView({
  board,
  onCoordinates,
  state,
  coordinates = false,
  hover,
  play,
}: {
  state: UIState;
  onCoordinates: (value: boolean) => void;
  board?: Board;
  coordinates?: boolean;
  hover: (p: number | null) => void;
  play: (p: number) => void;
}) {
  const appearance = useAppearance();
  const use3D = appearance.mode === 3;
  const wood = woods[appearance.wood]!;
  // A stone spans .97 grid units and represents a 22 mm diameter.
  const thickness = appearance.height * .97 / 22;
  const shadow = appearance.shadow / 100;
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 32));
  // The live board mutates in place. Undo and review must follow the displayed position.
  const offsets = useMemo(() => appearance.fuzzy && board ? stoneOffsets(board, seed) : undefined,
    [appearance.fuzzy, board, seed, state.session.moves, state.session.stones]);
  const [rendered, ready] = useState(false);
  useLayoutEffect(() => { if (!use3D) ready(false); }, [use3D]);
  const solid = use3D && rendered;
  const tilt = appearance.overhead ? 0 : appearance.degrees * Math.PI / 180;
  const view = useMemo(() => camera({ angle: 0, tilt },
    coordinates ? 18 + 2 * 1.32 : width/step), [tilt, coordinates]);
  const projected = solid && !!(coordinates || tilt);
  const svgCoordinates = coordinates && !solid;
  function project(cx: number, cy: number, height = 0) {
    if (!projected) return { cx, cy, scale: 1 };
    const q = view.project((cx-extent/2)/step, (cy-extent/2)/step, height);
    return { cx: inset+q.x*width, cy: inset+q.y*width, scale: q.scale*width/step };
  }
  function position(point: number, height = 0) {
    const { cx, cy } = location(point, height ? offsets : undefined);
    return project(cx, cy, height);
  }
  function label(x: number, y: number) {
    return { x: x/coordinateScale, y: y/coordinateScale };
  }
  const svg = useRef<SVGSVGElement>(null);
  const [pixelWidth, setPixelWidth] = useState(width + 2 * coordinateGutterPixels);
  useLayoutEffect(() => {
    if (!svgCoordinates || !svg.current) return;
    const board = svg.current;
    const resize = () => {
      const measured = board.getBoundingClientRect().width;
      if (measured > 2 * coordinateGutterPixels) setPixelWidth(measured);
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(board);
    return () => observer.disconnect();
  }, [svgCoordinates]);
  // Cancel the board's SVG scaling so coordinate text keeps its CSS font size.
  const coordinateScale = width / (pixelWidth - 2 * coordinateGutterPixels);
  const coordinateGutter = coordinateGutterPixels * coordinateScale;
  const s = state.session,
    estimate = s.estimation?.phase === "result" ? s.estimation : null,
    counted = !estimate && !!s.countingResult?.ownership,
    ownership = estimate?.ownership ?? s.countingResult?.ownership;
  const confirmMoves = appearance.confirmMoves && !state.review && !reviewAvailable(s) && !s.spectating;
  const [selection, select] = useState<number | null>(null);
  const selected = confirmMoves ? playablePoint(state, selection) : null;
  // A choice belongs to one turn. Discard it on interruption, even if play resumes.
  useLayoutEffect(() => { select(null); }, [s.gameId, s.moves, s.turn, confirmMoves]);
  useLayoutEffect(() => {
    if (selection !== null && selected === null) select(null);
  }, [selection, selected]);
  useLayoutEffect(() => {
    if (selected === null) return;
    function dismiss(event: globalThis.PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (svg.current?.contains(target) || target.closest(".move-confirmation")) return;
      select(null);
      hover(null);
    }
    document.addEventListener("pointerdown", dismiss, true);
    return () => document.removeEventListener("pointerdown", dismiss, true);
  }, [selected, hover]);
  function confirm() {
    if (selected === null) return;
    select(null);
    hover(null);
    play(selected);
  }
  const coordinate = selected === null ? null : `${"ABCDEFGHJKLMNOPQRST"[selected % size]}${size - Math.floor(selected / size)}`;
  const preview = selected ?? playablePoint(state, state.preview);
  const last = s.last_move;
  const marker =
    !counted && last && last[1] !== null && last[2] !== null
      ? position(last[2] * size + last[1], thickness)
      : null;
  const clock = s.clocks[s.turn];
  const reading = clock && clockReading(
    clock,
    state.frozen ? 0 : Math.max(0, state.now - clock.at),
    60,
    s.turn === s.color,
  );
  const countdown =
    s.phase === "playing" && !s.spectating && !state.review && !s.pending && !s.counting &&
    !s.confirmation && !(s.turn !== s.color && s.opponentDisconnectDeadline != null) &&
    reading?.overtime && reading.periods > 0 &&
    reading.seconds >= 1 && reading.seconds <= 9
      ? reading.seconds
      : null;
  return (
    <>
    <BoardSettings appearance={appearance} solid={solid} coordinates={coordinates} onCoordinates={onCoordinates} />
    <svg
      ref={svg}
      id="board"
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`${svgCoordinates ? inset - coordinateGutter : inset} ${svgCoordinates ? inset - coordinateGutter : inset} ${svgCoordinates ? width + 2 * coordinateGutter : width} ${svgCoordinates ? width + 2 * coordinateGutter : width}`}
      // Lowercase: Preact writes the prop name verbatim, and SVG only honours tabindex.
      tabindex={-1}
      onPointerMove={e => hover(playablePoint(state, pointAt(e, projected ? view : undefined)))}
      onPointerLeave={() => hover(null)}
      onPointerCancel={() => hover(null)}
      onClick={(e) => {
        const point = pointAt(e, projected ? view : undefined);
        const p = playablePoint(state, point);
        if (p === null) return;
        if (confirmMoves) select(p);
        else play(p);
      }}
    >
      <defs>
        <radialGradient id="black-stone" cx="50%" cy="50%" r="50%">
          {[
            [0, "#090909"],
            [0.55, "#050505"],
            [0.9, "#010101"],
            [1, "#000000"],
          ].map(([offset, color]) => (
            <stop key={offset} offset={offset} stopColor={String(color)} />
          ))}
        </radialGradient>
        <radialGradient id="white-stone" cx="32%" cy="26%" r="78%">
          {[
            [0, "#ffffff"],
            [0.35, "#fffefd"],
            [0.65, "#f9f7f1"],
            [0.85, "#efeae1"],
            [1, "#ded6c8"],
          ].map(([offset, color]) => (
            <stop key={offset} offset={offset} stopColor={String(color)} />
          ))}
        </radialGradient>
        <radialGradient id="white-stone-glow" cx="50%" cy="50%" r="50%">
          {[
            [0, 0.45],
            [0.35, 0.325],
            [0.7, 0.1],
            [1, 0],
          ].map(([offset, opacity]) => (
            <stop
              key={offset}
              offset={offset}
              stopColor="#fff"
              stopOpacity={opacity}
            />
          ))}
        </radialGradient>
        <filter id="stone-shadow" x="-25%" y="-25%" width="150%" height="160%">
          <feDropShadow
            dx={1}
            dy={1.6}
            stdDeviation={1.1}
            floodColor="#21190c"
            floodOpacity={shadow * .38 / .82}
          />
        </filter>
      </defs>
      <rect
        className="board-surface"
        x={inset}
        y={inset}
        width={width}
        height={width}
        fill={solid ? "transparent" : wood.color}
      />
      {!solid && wood.texture && <image href={wood.texture} x={inset} y={inset}
        width={width} height={width} pointerEvents="none" />}
      {/* The shader bakes its label atlas during initialization. */}
      {use3D && <Board3D flatBase={appearance.sides === 1} shadow={shadow} thickness={thickness} offsets={offsets} key={coordinates ? "labels" : "plain"} coordinates={coordinates}
        stones={s.stones} inset={inset} width={width} ready={ready} wood={appearance.wood}
        view={view} last={marker && last && !state.review?.variation && countdown === null
          ? last[2]! * size + last[1]! : -1} />}
      {svgCoordinates && (
        <g className="board-coordinates" pointerEvents="none" fill="currentColor"
          transform={`scale(${coordinateScale})`}
          textAnchor="middle" dominantBaseline="central">
          {Array.from({ length: size }, (_, i) => {
            const p = margin + i * step;
            const nearEdge = inset - coordinateGutter / 2;
            const farEdge = extent - inset + coordinateGutter / 2;
            const letter = "ABCDEFGHJKLMNOPQRST"[i];
            return <Fragment key={i}>
              <text {...label(p, nearEdge)}>{letter}</text>
              <text {...label(p, farEdge)}>{letter}</text>
              <text {...label(nearEdge, p)}>{size - i}</text>
              <text {...label(farEdge, p)}>{size - i}</text>
            </Fragment>;
          })}
        </g>
      )}
      <g display={solid ? "none" : undefined}>
      {!solid && <>
      <g stroke="#000" strokeWidth={1}>
        {Array.from({ length: size }, (_, i) => {
          const p = margin + i * step;
          return (
            <path
              key={i}
              vectorEffect="non-scaling-stroke"
              d={`M ${margin} ${p} H ${extent - margin} M ${p} ${margin} V ${extent - margin}`}
            />
          );
        })}
      </g>
      <g fill="#000">
        {[3, 9, 15].flatMap((y) =>
          [3, 9, 15].map((x) => (
            <circle key={`${x}:${y}`} {...location(y * size + x)} r={4} />
          )),
        )}
      </g>
      <BoardStones offsets={offsets} stones={s.stones} />
      </>}
      </g>

      <g pointerEvents="none">
        {Object.entries(state.review?.moveNumbers ?? {}).map(([point, number]) => {
          const { cx, cy } = position(Number(point), thickness);
          return <text key={point} className="variation-number"
            x={cx} y={cy} textAnchor="middle" dominantBaseline="central"
            fill={s.stones[Number(point)] === 1 ? "#fff" : "#000"}>{number}</text>;
        })}
        {marker && !state.review?.variation && (countdown !== null ? (
          <text
            className="byoyomi-countdown"
            x={marker.cx}
            y={marker.cy}
            textAnchor="middle"
            dominantBaseline="central"
            fill={last?.[0] === 1 ? "#fff" : "#000"}
          >
            {countdown}
          </text>
        ) : (
          !solid && <circle className="last-move" cx={marker.cx} cy={marker.cy} r={radius*.39}
            fill="none" stroke={last?.[0] === 1 ? "#fff" : "#000"} strokeWidth={radius*.164} />
        ))}
      </g>
      <g
        className={counted ? "counted-territory" : "estimated-territory"}
        pointerEvents="none"
      >
        {ownership?.map((color, p) => {
          // Keep the overlay fixed even as incoming moves change the live stones.
          if (!color || (estimate?.stones ?? s.stones)[p] === color)
            return null;
          const side = step * 0.28,
            { cx, cy } = position(p, s.stones[p] ? thickness : 0);
          return (
            <rect
              key={p}
              className={`territory-${color === 1 ? "black" : "white"}`}
              x={cx - side / 2}
              y={cy - side / 2}
              width={side}
              height={side}
              fill={color === 1 ? "#111" : "#fff"}
              stroke={color === 1 ? "#fff" : "#111"}
              strokeWidth={0.7}
            />
          );
        })}
      </g>
      <g className="stone-preview" opacity={0.4} pointerEvents="none">
        {preview !== null && (projected
          ? <ellipse cx={position(preview).cx} cy={position(preview).cy}
              rx={radius*position(preview).scale} ry={radius*position(preview).scale*Math.cos(view.tilt)}
              fill={s.turn === 1 ? "#111" : "#fff"} />
          : <Stone point={preview} color={s.turn} />)}
      </g>
    </svg>
    {confirmMoves && (appearance.floatingConfirm
      ? <FloatingConfirm coordinate={coordinate} onConfirm={confirm} />
      : coordinate !== null && <div className="move-confirmation" role="group" aria-label="Selected move">
          <span>{coordinate}</span>
          <button type="button" className="button" onClick={confirm}>Confirm</button>
        </div>)}
    </>
  );
}
