import { execFileSync } from "node:child_process";
import { chromium, type FullConfig } from "@playwright/test";
import { clerk, clerkSetup } from "@clerk/testing/playwright";
import { USERS } from "./users";

const CLERK_API = "https://api.clerk.com/v1";

async function clerkApi(path: string, init?: RequestInit) {
  const res = await fetch(`${CLERK_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}`,
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
  if (!res.ok) throw new Error(`Clerk API ${path} answered ${res.status}: ${await res.text()}`);
  return res.json();
}

/** Creates the Clerk test user if it does not exist yet. */
async function ensureClerkUser(email: string, firstName: string) {
  const found = (await clerkApi(`/users?email_address=${encodeURIComponent(email)}`)) as unknown[];
  if (found.length > 0) return;
  await clerkApi("/users", {
    method: "POST",
    body: JSON.stringify({
      email_address: [email],
      first_name: firstName,
      skip_password_requirement: true,
      skip_password_checks: true,
    }),
  });
}

/** `npx convex run`, against whichever deployment .env.local points to. */
export function convexRun(fn: string, args: Record<string, unknown>) {
  return execFileSync("npx", ["convex", "run", fn, JSON.stringify(args)], {
    encoding: "utf8",
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

export default async function globalSetup(config: FullConfig) {
  if (!process.env.CLERK_SECRET_KEY?.startsWith("sk_test_")) {
    throw new Error("E2E needs a Clerk development secret key (sk_test_...) in .env.local");
  }
  // Fetches a Testing Token so Clerk's bot protection lets the browser through.
  await clerkSetup();

  for (const user of Object.values(USERS)) await ensureClerkUser(user.email, user.firstName);

  // Sign each user in once so their Convex `users` row exists, then promote the admin.
  const baseURL = config.projects[0].use.baseURL!;
  const browser = await chromium.launch();
  for (const user of Object.values(USERS)) {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    await page.goto("/");
    await clerk.signIn({ page, emailAddress: user.email });
    await page.goto("/tools");
    await page.getByRole("heading", { name: "Browse tools" }).waitFor();
    await context.close();
  }
  await browser.close();

  convexRun("users:setRole", { email: USERS.admin.email, role: "admin" });
}
