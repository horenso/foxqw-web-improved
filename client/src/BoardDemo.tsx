import { OrbitControls, useOrbit } from "./Orbit";
import { useMemo, useState } from "preact/hooks";
import { stoneOffsets } from "./stone-offsets";
import { BoardView } from "./BoardView";
import { Board } from "./board";
import { Session } from "./session";
import type { parseSgf } from "./sgf";
import { browseGames, navigateTo, reviewPath, appRoot } from "./routes";
import type { UIState } from "./state";

const sample = [72, 300, 60, 303, 79, 288, 287, 268, 286, 267, 248, 249, 246, 230, 229, 210, 216, 144, 145, 125];

export function BoardDemo({ record, gameId, error }: {
  record?: ReturnType<typeof parseSgf>;
  gameId?: string;
  error?: string;
}) {
  const [moves, setMoves] = useState(sample);
  const [preview, hover] = useState<number | null>(null);
  const orbit = useOrbit();
  const [use3D, setUse3D] = useState(true);
  function selectView(next: boolean) {
    if (next === use3D) return;
    hover(null);
    orbit.toggle(false);
    orbit.ready(false);
    setUse3D(next);
  }
  const [coordinates, showCoordinates] = useState(false);
  const [seed] = useState(() => Math.floor(Math.random() * 2 ** 32));
  const [fuzzy, setFuzzy] = useState(() => {
    try { return localStorage.getItem("foxwq-web.fuzzy") === "on"; }
    catch { return false; }
  });
  const initial = useMemo(() => new Session().snapshot(), []);
  const board = useMemo(() => {
    if (record) return record.board;
    const position = new Board();
    for (const p of moves) position.play(p % 19, Math.floor(p / 19));
    return position;
  }, [moves, record]);
  const offsets = useMemo(() => fuzzy ? stoneOffsets(board, seed) : undefined, [board, seed, fuzzy]);
  const state: UIState = {
    session: {
      ...initial, phase: "playing", gameId: gameId ?? "demo", spectating: !!record, color: board.turn,
      stones: board.stones, turn: board.turn, captures: board.captures,
      moves: board.moves.length, last_move: board.moves.at(-1) ?? null,
      koStones: board.history.at(-1) ?? null,
    },
    preview, now: 0, frozen: true, prompt: null, focused: null, menuError: "", error: "",
    form: { username: "", passwordLength: 0, remember: false },
  };
  return <section className="board-demo">
    <header>
      <h1>{record ? "Fox game" : "Board demo"}</h1>
      <div className="board-mode" role="group" aria-label="Board view">
        <button className="button" aria-pressed={!use3D} onClick={() => selectView(false)}>2D</button>
        <button className="button" aria-pressed={use3D} onClick={() => selectView(true)}>3D</button>
      </div>
      {record ? <button className="button" onClick={() => browseGames()}>All games</button> : <a href={appRoot}>Back to login</a>}
    </header>
    {record && gameId ? <>
      <p>● {record.players[1].name} · ○ {record.players[2].name}</p>
      <p aria-live="polite">Move {board.moves.length} · {error || (record.result && record.result !== "?" ? record.result : "Checking for moves every 30s")} · <button className="button" onClick={() => navigateTo(reviewPath(gameId))}>Review moves</button></p>
    </> : <p aria-live="polite">{board.turn === 1 ? "Black" : "White"} to play · {orbit.solid && orbit.active ? "Drag the board to rotate and tilt." : "Tap an intersection to place a stone."}</p>}
    <BoardView offsets={offsets} use3D={use3D} orbit={orbit} state={state} hover={hover} coordinates={coordinates}
      play={point => { hover(null); setMoves([...moves, point]); }} />
    <footer>
      {use3D && <OrbitControls orbit={orbit} />}
      {!record && <>
      <button className="button" disabled={!moves.length} onClick={() => setMoves(moves.slice(0, -1))}>Undo</button>
      <button className="button" onClick={() => setMoves([])}>Clear</button>
      <button className="button" onClick={() => setMoves(sample)}>Reset sample</button>
      </>}
      <label><input type="checkbox" checked={fuzzy} onChange={event => {
        const enabled = event.currentTarget.checked;
        setFuzzy(enabled);
        try { localStorage.setItem("foxwq-web.fuzzy", enabled ? "on" : "off"); } catch { /* Session only. */ }
      }} /> Fuzzy stone placement</label>
      <label><input type="checkbox" checked={coordinates} onChange={() => showCoordinates(!coordinates)} /> Coordinates</label>
    </footer>
  </section>;
}
