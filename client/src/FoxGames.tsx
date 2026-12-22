import { useEffect, useState } from "preact/hooks";
import { BoardDemo } from "./BoardDemo";
import type { Session } from "./session";
import type { HistoryGame } from "./player-history";
import { browseGames, reviewPath } from "./routes";
import { fetchGameSgf, parseSgf } from "./sgf";

import { RecentGames } from "./RecentGames";

function MyGames({ session }: { session: Session }) {
  const [games, setGames] = useState<HistoryGame[]>();
  const [failed, setFailed] = useState(false);
  const [revision, refresh] = useState(0);
  useEffect(() => {
    let current = true;
    setFailed(false);
    setGames(undefined);
    session.playerInfo.history(session.uid, revision > 0).then(
      rows => { if (current) setGames(rows); },
      () => { if (current) setFailed(true); },
    );
    return () => { current = false; };
  }, [session, revision]);
  return <>
    <h2>My recent games <button className="button" disabled={!games && !failed}
      onClick={() => refresh(revision + 1)}>Refresh</button></h2>
    {failed ? <p role="alert">Could not load your Fox history. Try Refresh.</p>
      : !games ? <p>Loading games…</p>
      : !games.length ? <p>No recent games found.</p>
      : <div className="my-games">{games.map(game =>
        <button key={game.id} className="button" onClick={() => browseGames(game.id)}>
          <span>{game.color === "Black" ? "●" : "○"} vs {game.opponent} {game.opponentRank}</span>
          <span>{game.result} · {new Date(game.date * 1000).toLocaleDateString()}</span>
        </button>)}</div>}
  </>;
}

export function FoxGames({ session, id }: { session: Session; id: string }) {
  const [feed, setFeed] = useState<1 | 2 | 3>(() => {
    const value = history.state?.foxFeed;
    return value === 1 || value === 3 ? value : 2;
  });
  const [error, setError] = useState("");
  const [record, setRecord] = useState<ReturnType<typeof parseSgf>>();
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let timer: number | undefined;
    async function refresh() {
      try {
        const game = parseSgf(await fetchGameSgf(id, controller.signal));
        if (controller.signal.aborted) return;
        setRecord(game);
        setError("");
        if (game.result && game.result !== "?") return;
      } catch {
        if (controller.signal.aborted) return;
        setError("Fox could not provide this 19×19 record. Check the game ID or try again later.");
        return;
      }
      timer = window.setTimeout(refresh, 30000);
    }
    refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id]);

  function open(input: string) {
    const value = input.trim();
    const game = value.match(/[?&]chessid=(\d+)(?:&|#|$)/i)?.[1] ?? value;
    try {
      reviewPath(game);
      browseGames(game);
    } catch { setError("Enter a numeric game ID or a Fox share link containing chessid."); }
  }

  if (id && record) return <BoardDemo record={record} gameId={id} error={error} />;
  return <section className="fox-games">
    <header><h1>Fox games</h1><button className="button" onClick={() => browseGames(null)}>Back to matchmaking</button></header>
    {error && <p role="alert">{error}</p>}
    {id ? <p>{!error && "Loading game… "}<button className="button" onClick={() => browseGames()}>Back to games</button></p> : <>
      <nav className="game-feeds" aria-label="Game lists">
        {([2, 3, 1] as const).map(value => <button key={value} className="button"
          aria-pressed={feed === value} onClick={() => {
            history.replaceState({ ...history.state, foxFeed: value }, "");
            setFeed(value);
          }}>{["", "My games", "High ranks", "All ranks"][value]}</button>)}
      </nav>
      {feed === 1 ? <MyGames session={session} /> : <RecentGames key={feed} category={feed} />}
      <form onDragOver={event => event.preventDefault()} onDrop={event => {
        event.preventDefault();
        const link = event.dataTransfer?.getData("text/uri-list").split("\n").find(line => !line.startsWith("#"));
        open(link || event.dataTransfer?.getData("text/plain") || "");
      }} onSubmit={event => {
        event.preventDefault();
        open(String(new FormData(event.currentTarget).get("game")));
      }}>
        <input required name="game" className="text-input" aria-label="Fox share link or game ID"
          placeholder="Fox share link or game ID" />
        <button className="button">View on board</button>
      </form>
      <p>Drag or paste a Fox game link into the field above to open it in 2D or 3D.
        Records without a result are checked every 30 seconds. Fox may publish moves only after play ends.</p>
    </>}
  </section>;
}
