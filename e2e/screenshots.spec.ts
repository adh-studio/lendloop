import { devices, test, type Page } from "@playwright/test";
import { convexRun } from "./global-setup";
import { isoInDays, pickDay, signedIn } from "./helpers";
import { USERS } from "./users";

// Regenerates the README screenshots from the running app:
//   npm run screenshots
// Reseeds the demo data first, with the test admin as the "you" of the demo.

const OUT = "docs/screenshots";

async function shot(page: Page, name: string, fullPage = true) {
  // Hide the Next.js dev overlay button and wait for enter animations.
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  // Only demo and test accounts may appear: drop any real neighbor's row.
  await page.evaluate(() => {
    for (const row of document.querySelectorAll('[data-testid="neighbor-row"]')) {
      const email = row.querySelector('[data-testid="neighbor-email"]')?.textContent?.trim() ?? "";
      if (!email.endsWith("@example.com")) row.remove();
    }
  });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage });
}

test.use({ viewport: { width: 1440, height: 900 } });

test("README screenshots", async ({ browser, page }) => {
  test.setTimeout(180_000);
  convexRun("seed:reset", { keepTestUsers: true, demoFor: USERS.admin.email });

  await page.goto("/");
  await page.getByTestId("public-tools").waitFor();
  await page.getByRole("button", { name: "Sign in to lend or borrow" }).waitFor();
  await shot(page, "landing");

  const app = await signedIn(browser, "admin", "/tools");
  await app.setViewportSize({ width: 1440, height: 900 });
  await app.getByTestId("tool-card").first().waitFor();
  await shot(app, "browse");

  await app.getByRole("article", { name: "Carpet cleaner", exact: true }).getByRole("button", { name: "Request to borrow" }).click();
  await pickDay(app, isoInDays(2));
  await pickDay(app, isoInDays(3));
  await shot(app, "borrow-calendar", false);
  await app.keyboard.press("Escape");

  await app.goto("/my/incoming");
  await app.getByTestId("loan-card").first().waitFor();
  await shot(app, "incoming");

  await app.goto("/my/requests");
  await app.getByTestId("loan-card").first().waitFor();
  await shot(app, "requests");

  await app.goto("/admin");
  await app.getByTestId("neighbor-row").first().waitFor();
  await app.getByTestId("loan-card").first().waitFor();
  await shot(app, "admin");
  await app.context().close();

  const mobile = await browser.newContext({ ...devices["iPhone 13"] });
  const phone = await mobile.newPage();
  const { clerk } = await import("@clerk/testing/playwright");
  await phone.goto("/");
  await clerk.signIn({ page: phone, emailAddress: USERS.admin.email });
  await phone.goto("/tools");
  await phone.getByTestId("tool-card").first().waitFor();
  await shot(phone, "mobile-browse", false);
  await phone.goto("/my/incoming");
  await phone.getByTestId("loan-card").first().waitFor();
  await shot(phone, "mobile-incoming", false);
  await mobile.close();

  // Back to the normal demo (the real admin owns the demo listing again).
  convexRun("seed:reset", {});
});
