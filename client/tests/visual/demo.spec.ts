import { test, expect } from "playwright/test";

test("the board demo works without connecting to Fox", async ({ page }) => {
  const connections: string[] = [];
  page.on("websocket", socket => connections.push(socket.url()));
  await page.goto("/");
  await page.getByText("Try the 3D board").click();
  await page.getByRole("button", { name: "Clear" }).click();
  await page.locator("#board").click();
  await expect(page.getByText(/White to play/)).toBeVisible();
  await page.getByText("Undo").click();
  await expect(page.getByText(/Black to play/)).toBeVisible();
  await page.getByText("Reset sample").click();
  await expect(page.getByText("Undo")).toBeEnabled();
  await page.getByRole("button", { name: "Board settings" }).click();
  await page.getByLabel("Coordinates").check();
  await expect(page.locator("#goban")).toHaveAttribute("data-rendered", "coordinates");
  await expect(page.locator(".board-coordinates")).toHaveCount(0);
  await page.getByLabel("Coordinates").uncheck();
  await expect(page.locator("#goban")).toHaveAttribute("data-rendered", "plain");
  expect(connections.filter(url => !url.startsWith("ws://127.0.0.1:"))).toEqual([]);
});

test("the demo shares moves and coordinates between 2D and 3D", async ({ page }) => {
  await page.goto("/?demo");
  const mode = (name: string) => page.getByRole("button", { name, exact: true });
  await page.locator("#goban[data-rendered]").waitFor();
  await mode("Board settings").click();
  await mode("2D").click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#goban")).toHaveCount(0);
  await expect(page.locator(".board-stones .stone")).toHaveCount(20);
  await mode("Clear").click();
  await page.getByRole("button", { name: "Board settings" }).click();
  await page.getByLabel("Coordinates").check();
  await page.keyboard.press("Escape");
  await page.locator("#board").click();
  await expect(page.locator(".board-stones .stone")).toHaveCount(1);
  await mode("Board settings").click();
  await mode("3D").click();
  await page.keyboard.press("Escape");
  await expect(page.locator("#goban")).toHaveAttribute("data-rendered", "coordinates");
  await expect(mode("Board settings")).toBeVisible();
  await expect(page.getByText(/White to play/)).toBeVisible();
  await mode("Undo").click();
  await mode("Board settings").click();
  await mode("2D").click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".board-coordinates text")).toHaveCount(76);
  await expect(page.locator(".board-stones .stone")).toHaveCount(0);
});

test("the Fox viewer follows unfinished records until a result arrives", async ({ page }) => {
  let calls = 0;
  await page.clock.install();
  await page.route("**/YHWQFetchChess?*", route => route.fulfill({
    json: { result: 0, chess: ++calls === 1 ? "(;SZ[19];B[dd])" : "(;SZ[19]RE[B+R];B[dd];W[pp])" },
  }));
  await page.goto("/?dev-screen=matchmaking&games=123");
  await expect(page.getByText(/Move 1 · Checking/)).toBeVisible();
  await page.clock.fastForward(31000);
  await expect(page.getByText(/Move 2 · B\+R/)).toBeVisible();
  await page.clock.fastForward(31000);
  expect(calls).toBe(2);
});

test("signed-out game URLs stay at login without fetching records", async ({ page }) => {
  let requests = 0;
  await page.route("**/YHWQFetchChess?*", route => { requests++; return route.abort(); });
  await page.route("**/YHWQFetchChessList?*", route => { requests++; return route.abort(); });
  await page.goto("/?games");
  await expect(page.locator("#login-form")).toBeVisible();
  await expect(page.locator(".recent-games")).toHaveCount(0);
  await page.goto("/?games=123");
  await expect(page.locator("#login-form")).toBeVisible();
  await expect(page.getByRole("button", { name: "Browse Fox games" })).toHaveCount(0);
  await expect(page.locator("iframe")).toHaveCount(0);
  expect(requests).toBe(0);
});

test("signed-in players browse their own history and return without logging in again", async ({ page }) => {
  await page.route("**/YHWQFetchChessList?*", route => route.fulfill({ json: { result: 0, chesslist: [] } }));
  await page.route("**/YHWQFetchChess?*", route => route.fulfill({
    json: { result: 0, chess: "(;SZ[19]RE[B+R];B[dd];W[pp])" },
  }));
  await page.goto("/?dev-screen=matchmaking");
  await page.getByRole("button", { name: "Browse Fox games" }).click();
  await page.getByRole("button", { name: "My games" }).click();
  await page.locator(".my-games button").first().click();
  await expect(page.getByText(/Move 2 · B\+R/)).toBeVisible();
  await page.getByText("All games").click();
  await page.getByText("Back to matchmaking").click();
  await expect(page.getByRole("button", { name: "Browse Fox games" })).toBeVisible();
});

test("signed-in players can switch between completed Fox feeds", async ({ page }) => {
  await page.route("**/YHWQFetchChessList?*", route => {
    const high = new URL(route.request().url()).searchParams.get("type") === "2";
    const game = { chessid: "1797930282010001653", boardsize: high ? 19 : 13, winner: 1,
      blacknick: "Black", whitenick: "White", blackdan: 20, whitedan: 21, movenum: 110, gameendtime: "1700000000" };
    return route.fulfill({ json: { result: 0, chesslist: [game, { ...game, chessid: "123", winner: 0 }] } });
  });
  await page.goto("/?dev-screen=matchmaking&games");
  await expect(page.locator(".recent-games button")).toHaveText(/19×19/);
  await page.getByRole("button", { name: "All ranks" }).click();
  await expect(page.locator(".recent-games a")).toHaveAttribute("href", /chessid=1797930282010001653&boardsize=13/);
  await expect(page.locator(".recent-games button")).toHaveCount(0);
});

test("board settings preserve tilt and wood across top view and reload", async ({ page }) => {
  await page.goto("/?demo");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Board settings").click();
  const angle = page.getByRole("slider", { name: /Angle/ });
  await angle.fill("35");
  await page.getByLabel(/Stone height/).fill("14.3");
  await page.getByLabel(/Stone shadows/).fill("0");
  await button("Walnut").click();
  await button("Top view").click();
  await expect(angle).toHaveValue("0");
  await button("Restore angle").click();
  await expect(angle).toHaveValue("35");
  await page.reload();
  await button("Board settings").click();
  await expect(angle).toHaveValue("35");
  await expect(page.getByLabel(/Stone height/)).toHaveValue("14.3");
  await expect(page.getByLabel(/Stone shadows/)).toHaveValue("0");
  await expect(button("Walnut")).toHaveAttribute("aria-pressed", "true");
  const rect = (await page.locator("#board").boundingBox())!;
  await page.mouse.click(rect.x + rect.width * 0.1, rect.y + rect.height * 0.8);
  await expect(page.getByText(/Black to play/)).toBeVisible();
  await expect(angle).toHaveCount(0);
  await button("Board settings").click();
  await button("2D").click();
  await expect(angle).toHaveCount(0);
  await expect(page.getByLabel(/Stone height/)).toHaveCount(0);
  await expect(page.locator("#stone-shadow feDropShadow")).toHaveAttribute("flood-opacity", "0");
  await expect(page.locator("#board image")).toHaveAttribute("href", /walnut/);
  await button("Solid").click();
  await expect(page.locator("#board image")).toHaveCount(0);
  await page.reload();
  await button("Board settings").click();
  await expect(button("2D")).toHaveAttribute("aria-pressed", "true");
  await expect(button("Solid")).toHaveAttribute("aria-pressed", "true");
  await button("Maple").click();
  await expect(page.locator(".board-surface")).toHaveAttribute("fill", "#eed4aa");
});

test("fuzzy placement lives in board settings and keeps the saved layout preference", async ({ page }) => {
  await page.goto("/?demo");
  const gear = page.getByRole("button", { name: "Board settings" });
  const fuzzy = page.getByLabel("Fuzzy stone placement");
  await expect(page.locator("footer")).not.toContainText("Fuzzy stone placement");
  await gear.click();
  await page.getByRole("button", { name: "2D" }).click();
  await page.keyboard.press("Escape");
  const positions = () => page.locator(".board-stones .stone").evaluateAll(nodes => nodes.map(n => n.outerHTML));
  const centered = await positions();
  await gear.click();
  await fuzzy.check();
  await expect.poll(positions).not.toEqual(centered);
  await fuzzy.uncheck();
  await expect.poll(positions).toEqual(centered);
  await fuzzy.check();
  await page.reload();
  await gear.click();
  await expect(fuzzy).toBeChecked();
  await page.goto("/?dev-screen=board-black");
  await gear.click();
  await expect(fuzzy).toBeChecked();
});

test("confirm moves keeps a selection local until explicitly submitted", async ({ page }) => {
  await page.goto("/?demo");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const board = page.locator("#board");
  await button("Board settings").click();
  await button("2D").click();
  await page.getByLabel("Confirm moves").check();
  await page.keyboard.press("Escape");
  await button("Clear").click();
  await expect(button("Undo")).toBeDisabled();
  await board.click();
  await page.mouse.move(0, 0);
  await expect(page.locator(".stone-preview .stone")).toHaveCount(1);
  await expect(page.locator(".board-stones .stone")).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Selected move" })).toContainText("K10");
  const box = (await board.boundingBox())!;
  await board.click({ position: { x: box.width * .605, y: box.height / 2 } });
  await expect(page.getByRole("group", { name: "Selected move" })).toContainText("M10");
  await expect(button("Cancel")).toHaveCount(0);
  await page.getByRole("heading", { name: "Board demo" }).click();
  await expect(button("Confirm")).toHaveCount(0);
  await expect(page.locator(".board-stones .stone")).toHaveCount(0);
  await button("Board settings").click();
  await button("3D").click();
  await page.goto("/?dev-screen=board-black");
  await page.locator("#goban[data-rendered]").waitFor();
  await board.click();
  await expect(page.locator("#black-player.to-play")).toBeVisible();
  await expect(button("Confirm")).toBeVisible();
  await button("Confirm").click();
  await expect(page.locator("#white-player.to-play")).toBeVisible();
  await expect(button("Confirm")).toHaveCount(0);
});

test("3D stone shapes retain separate height ranges and saved values", async ({ page }) => {
  await page.goto("/?demo");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const canvas = page.locator("#goban[data-rendered]");
  const frame = () => canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL());
  await canvas.waitFor();
  await button("Board settings").click();
  await expect(button("Double-sided")).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel(/Angle/).fill("55");
  await page.getByLabel(/Stone height/).fill("7");
  await expect(page.getByText("Stone height · 7.0 mm")).toBeVisible();
  const original = await frame();
  await button("One-sided").click();
  const height = page.getByLabel(/Stone height/);
  await expect(height).toHaveValue("5");
  await expect(height).toHaveAttribute("min", "3.5");
  await expect(height).toHaveAttribute("max", "7");
  await height.fill("3.5");
  await expect.poll(async () => (await frame()) !== original).toBe(true);
  await page.reload();
  await canvas.waitFor();
  await button("Board settings").click();
  await expect(button("One-sided")).toHaveAttribute("aria-pressed", "true");
  await expect(height).toHaveValue("3.5");
  await button("Double-sided").click();
  await expect(height).toHaveValue("7");
  await expect(height).toHaveAttribute("min", "7");
  await expect(height).toHaveAttribute("max", "14.3");
  await expect.poll(async () => (await frame()) === original).toBe(true);
  await button("2D").click();
  await expect(page.getByRole("group", { name: "Stone shape" })).toHaveCount(0);
});

test("floating Confirm can be dragged without playing and remembers its position", async ({ page, isMobile }) => {
  await page.goto("/?demo");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const board = page.locator("#board");
  const floating = page.getByLabel("Floating confirm button");
  await button("Board settings").click();
  await button("2D").click();
  await expect(floating).toHaveCount(0);
  await page.getByLabel("Confirm moves").check();
  await floating.check();
  await page.keyboard.press("Escape");
  await button("Clear").click();
  await expect(button("Undo")).toBeDisabled();
  const confirm = button("Confirm");
  await expect(confirm).toBeVisible();
  await expect(confirm).toBeDisabled();
  await expect(confirm).toHaveCSS("opacity", "0.48");
  const idleCenter = (await confirm.boundingBox())!;
  // A real pointer press reaches the draggable control even while confirmation is disabled.
  if (isMobile) await page.touchscreen.tap(idleCenter.x + idleCenter.width / 2, idleCenter.y + idleCenter.height / 2);
  else await page.mouse.click(idleCenter.x + idleCenter.width / 2, idleCenter.y + idleCenter.height / 2);
  await expect(button("Undo")).toBeDisabled();
  const before = (await confirm.boundingBox())!;
  const start = { x: before.x + before.width / 2, y: before.y + before.height * .65 };
  await confirm.evaluate(element => {
    element.addEventListener("gotpointercapture", event => {
      element.releasePointerCapture((event as PointerEvent).pointerId);
    }, { once: true });
  });
  const end = { x: 120, y: 120 };
  if (isMobile) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [start] });
    for (let step = 1; step <= 8; step++) {
      const x = start.x + (end.x - start.x) * step / 8;
      const y = start.y + (end.y - start.y) * step / 8;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(end.x, end.y, { steps: 8 });
    await page.mouse.up();
  }
  await expect(confirm).toBeVisible();
  await expect(page.getByText(/Black to play/)).toBeVisible();
  const moved = (await confirm.boundingBox())!;
  expect(moved.x + moved.width / 2).toBeCloseTo(end.x, 0);
  expect(moved.y + moved.height * .65).toBeCloseTo(end.y, 0);
  await expect(confirm).toBeDisabled();
  await page.reload();
  await button("Clear").click();
  await expect(button("Undo")).toBeDisabled();
  await expect(confirm).toBeDisabled();
  const restored = (await confirm.boundingBox())!;
  expect(restored.x).toBeCloseTo(moved.x, 0);
  expect(restored.y).toBeCloseTo(moved.y, 0);
  await board.click();
  await expect(confirm).toBeEnabled();
  await expect(confirm).toHaveCSS("opacity", "1");
  await page.getByRole("heading", { name: "Board demo" }).click();
  await expect(confirm).toBeDisabled();
  await expect(button("Undo")).toBeDisabled();
  await board.click();
  if (isMobile) await confirm.tap();
  else await confirm.click();
  await expect(page.getByText(/White to play/)).toBeVisible();
  await expect(confirm).toBeVisible();
  await expect(confirm).toBeDisabled();
});
