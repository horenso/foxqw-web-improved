import { useEffect, useState } from "preact/hooks";
import { BoardDemo } from "./BoardDemo";
import { appRoot, reviewPath } from "./routes";
import { fetchGameSgf, parseSgf } from "./sgf";

const catalog = "https://www.foxwq.com/qipu.html";

export function FoxGames() {
  const id = new URLSearchParams(location.search).get("games");
  const [error, setError] = useState("");
  const [record, setRecord] = useState<ReturnType<typeof parseSgf>>();
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    let timer: number | undefined;
    async function refresh() {
      try {
        const game = parseSgf(await fetchGameSgf(id!, controller.signal));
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
      location.assign("?games=" + game);
    } catch { setError("Enter a numeric game ID or a Fox share link containing chessid."); }
  }

  if (id && record) return <BoardDemo record={record} gameId={id} error={error} />;
  return <section className="fox-games">
    <header><h1>Fox games</h1><a href={appRoot}>Back to login</a></header>
    {error && <p role="alert">{error}</p>}
    {id ? <p>{!error && "Loading game… "}<a href="?games">Back to games</a></p> : <>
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
      <h2>Latest records <a target="_blank" rel="noopener noreferrer" href={catalog}>Open on Fox ↗</a></h2>
      <iframe title="Fox tournament records" src={catalog} referrerPolicy="no-referrer"
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" />
    </>}
  </section>;
}
