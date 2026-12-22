import { OrbitControls, useOrbit } from "./Orbit";
import { useMemo, useState } from "preact/hooks";
import { BoardView } from "./BoardView";
import { Board } from "./board";
import { Session } from "./session";
import { appRoot } from "./routes";
import type { UIState } from "./state";

const sample = [72, 300, 60, 303, 79, 288, 287, 268, 286, 267, 248, 249, 246, 230, 229, 210, 216, 144, 145, 125];

export function BoardDemo() {
  const [moves, setMoves] = useState(sample);
  const [preview, hover] = useState<number | null>(null);
  const orbit = useOrbit();
  const [coordinates, showCoordinates] = useState(false);
  const initial = useMemo(() => new Session().snapshot(), []);
  const board = useMemo(() => {
    const position = new Board();
    for (const p of moves) position.play(p % 19, Math.floor(p / 19));
    return position;
  }, [moves]);
  const state: UIState = {
    session: {
      ...initial, phase: "playing", gameId: "demo", color: board.turn,
      stones: board.stones, turn: board.turn, captures: board.captures,
      moves: moves.length, last_move: board.moves.at(-1) ?? null,
      koStones: board.history.at(-1) ?? null,
    },
    preview, now: 0, frozen: true, prompt: null, focused: null, menuError: "", error: "",
    form: { username: "", passwordLength: 0, remember: false },
  };
  return <section className="board-demo">
    <header><h1>3D board demo</h1><a href={appRoot}>Back to login</a></header>
    <p aria-live="polite">{board.turn === 1 ? "Black" : "White"} to play · {orbit.active ? "Drag the board to rotate and tilt." : "Tap an intersection to place a stone."}</p>
    <BoardView orbit={orbit} state={state} hover={hover} coordinates={coordinates}
      play={point => { hover(null); setMoves([...moves, point]); }} />
    <footer>
      <OrbitControls orbit={orbit} />
      <button className="button" disabled={!moves.length} onClick={() => setMoves(moves.slice(0, -1))}>Undo</button>
      <button className="button" onClick={() => setMoves([])}>Clear</button>
      <button className="button" onClick={() => setMoves(sample)}>Reset sample</button>
      <label><input type="checkbox" checked={coordinates} onChange={() => showCoordinates(!coordinates)} /> Coordinates</label>
    </footer>
  </section>;
}
