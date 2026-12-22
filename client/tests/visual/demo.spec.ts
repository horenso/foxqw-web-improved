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
  await mode("Orbit").click();
  await mode("2D").click();
  await expect(page.locator("#goban")).toHaveCount(0);
  await expect(page.locator(".board-stones .stone")).toHaveCount(20);
  await mode("Clear").click();
  await page.getByLabel("Coordinates").check();
  await page.locator("#board").click();
  await expect(page.locator(".board-stones .stone")).toHaveCount(1);
  await mode("3D").click();
  await expect(page.locator("#goban")).toHaveAttribute("data-rendered", "coordinates");
  await expect(mode("Orbit")).toBeVisible();
  await expect(page.getByText(/White to play/)).toBeVisible();
  await mode("Undo").click();
  await mode("2D").click();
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
  await page.goto("/?games=123");
  await expect(page.locator("#login-form")).toBeVisible();
  await expect(page.getByRole("button", { name: "Browse Fox games" })).toHaveCount(0);
  await expect(page.locator("iframe")).toHaveCount(0);
  expect(requests).toBe(0);
});

test("signed-in players browse their own history and return without logging in again", async ({ page }) => {
  await page.route("**/qipu.html", route => route.fulfill({ body: "Records" }));
  await page.route("**/YHWQFetchChess?*", route => route.fulfill({
    json: { result: 0, chess: "(;SZ[19]RE[B+R];B[dd];W[pp])" },
  }));
  await page.goto("/?dev-screen=matchmaking");
  await page.getByRole("button", { name: "Browse Fox games" }).click();
  await page.locator(".my-games button").first().click();
  await expect(page.getByText(/Move 2 · B\+R/)).toBeVisible();
  await page.getByText("All games").click();
  await page.getByText("Back to matchmaking").click();
  await expect(page.getByRole("button", { name: "Browse Fox games" })).toBeVisible();
});
