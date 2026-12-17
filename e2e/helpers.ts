import { clerk } from "@clerk/testing/playwright";
import { expect, type Browser, type Page } from "@playwright/test";
import { ConvexHttpClient } from "convex/browser";
import { USERS, type UserKey } from "./users";

/** A fresh browser context signed in as one of the test users. */
export async function signedIn(browser: Browser, who: UserKey, path = "/tools"): Promise<Page> {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto("/");
  await clerk.signIn({ page, emailAddress: USERS[who].email });
  await page.goto(path);
  return page;
}

/** A Convex client acting with the page's Clerk session, to probe the server directly. */
export async function convexAs(page: Page): Promise<ConvexHttpClient> {
  const token = await page.evaluate(() => window.Clerk.session?.getToken());
  if (!token) throw new Error("No Clerk session token in the page");
  const client = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
  client.setAuth(token);
  return client;
}

/** Asserts that a Convex call fails with the given ConvexError code. */
export async function expectConvexError(call: Promise<unknown>, code: string) {
  const error = await call.then(
    () => null,
    (err: unknown) => err as { data?: { code?: string } },
  );
  expect(error, `expected ${code}, but the call succeeded`).not.toBeNull();
  expect(error?.data?.code).toBe(code);
}

export async function expectToast(page: Page, title: string | RegExp) {
  await expect(page.getByTestId("toast").filter({ hasText: title }).first()).toBeVisible();
}

/** "2026-12-20" -> the calendar button's accessible name prefix, e.g. "Sunday, December 20, 2026". */
export function dayLabel(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function isoInDays(days: number): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return new Date(local.getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

/** Clicks a day in the borrow calendar, paging months forward if needed. */
export async function pickDay(page: Page, iso: string) {
  const dialog = page.getByRole("dialog");
  const day = dialog.getByRole("button", { name: new RegExp(`^${dayLabel(iso)}`) });
  for (let i = 0; i < 3 && !(await day.isVisible()); i++) {
    await dialog.getByRole("button", { name: "Next month" }).click();
  }
  await day.click();
}
