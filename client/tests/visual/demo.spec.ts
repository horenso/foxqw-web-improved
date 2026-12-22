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
  expect(connections).toEqual([]);
});
