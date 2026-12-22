import { useEffect, useState } from "preact/hooks";
import { rankLabel } from "./game";
import { browseGames } from "./routes";

interface RecordRow {
  chessid: string;
  blacknick: string;
  whitenick: string;
  blackdan: number;
  whitedan: number;
  movenum: number;
  boardsize: number;
  gameendtime: string;
  winner: number;
  additionalrule: number;
}

export function RecentGames({ category }: { category: 2 | 3 }) {
  const [rows, setRows] = useState<RecordRow[]>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(true);
  const [revision, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    async function refresh() {
      if (!document.hidden) {
        setBusy(true);
        try {
          const url = new URL("https://h5.foxwq.com/yehuDiamond/chessbook_local/YHWQFetchChessList");
          url.search = new URLSearchParams({ dstuid: "0", type: String(category), lastcode: "0" }).toString();
          const response = await fetch(url, {
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
            cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
          });
          if (!response.ok) throw Error();
          const data = await response.json();
          if (data.result !== 0 || !Array.isArray(data.chesslist)) throw Error();
          if (controller.signal.aborted) return;
          const games: RecordRow[] = data.chesslist;
          setRows(games.filter(g => typeof g?.chessid === "string" && /^\d{1,20}$/.test(g.chessid)
            && Number(g.gameendtime) > 0 && [1, 2, 3].includes(g.winner))
            .sort((a, b) => Number(b.gameendtime) - Number(a.gameendtime)));
          setFailed(false);
        } catch {
          if (controller.signal.aborted) return;
          setFailed(true);
        }
        setBusy(false);
      }
      timer = window.setTimeout(refresh, 30000);
    }
    refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [category, revision]);

  return <>
    <div className="feed-status">
      <p role="status">{failed ? "Unable to refresh Fox records. Retrying in 30 seconds."
        : !rows ? "Loading recent games…" : "Completed games · Refreshes every 30 seconds"}</p>
      <button className="button" disabled={busy} onClick={() => retry(revision + 1)}>Refresh</button>
    </div>
    {rows?.length === 0 && <p>No finished games available.</p>}
    <div className="recent-games">{rows?.map(game => {
      const content = <>
        <span>● {game.blacknick} {rankLabel(game.blackdan)} · ○ {game.whitenick} {rankLabel(game.whitedan)}</span>
        <small>{game.boardsize}×{game.boardsize} · {game.movenum} moves · {["", "Black won", "White won", "Draw"][game.winner]}
          {" · "}{new Date(Number(game.gameendtime) * 1000).toLocaleString()}</small>
      </>;
      return game.boardsize === 19 && [0, 1, 5].includes(game.additionalrule ?? 0)
        ? <button className="button" key={game.chessid} onClick={() => browseGames(game.chessid)}>{content}</button>
        : <a className="button" key={game.chessid} target="_blank" rel="noopener noreferrer"
            href={"https://h5.foxwq.com/yehunewshare/?chessid=" + game.chessid + "&boardsize=" + Number(game.boardsize)}>
            {content}<small>Open on Fox ↗</small></a>;
    })}</div>
  </>;
}
