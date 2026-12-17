import { expect, test, type Page } from "@playwright/test";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { convexAs, expectConvexError, expectToast, isoInDays, pickDay, signedIn } from "./helpers";
import { USERS } from "./users";

// One story, in order: Lena lends, Bo borrows, Ada moderates.
test.describe.configure({ mode: "serial" });

const RUN = Date.now().toString(36).slice(-5);
const TOOL = `E2E Drill ${RUN}`;
const RENAMED = `E2E Hammer drill ${RUN}`;
const TEMP_TOOL = `E2E Temp ${RUN}`;
const START = isoInDays(3);
const END = isoInDays(5);
// n8n write-backs are only asserted when an n8n instance is wired to Convex.
const EXPECT_N8N = process.env.E2E_EXPECT_N8N === "1";

const toolCard = (page: Page, name: string) => page.getByRole("article", { name, exact: true });
const loanCard = (page: Page, tool: string) => page.getByTestId("loan-card").filter({ hasText: tool });

test("public page lists tools by name and category only", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Borrow what you need.");
  await expect(page.getByRole("button", { name: "Sign in to lend or borrow" })).toBeVisible();

  const list = page.getByTestId("public-tools");
  await expect(list.getByRole("listitem").first()).toBeVisible();
  // No owner, description, availability or request button for signed-out visitors.
  await expect(list).not.toContainText("Lent by");
  await expect(list).not.toContainText(/available|overdue|on loan/i);
  await expect(page.getByRole("button", { name: /request to borrow/i })).toHaveCount(0);

  // The server itself only returns name and category.
  const anonymous = new ConvexHttpClient(process.env.NEXT_PUBLIC_CONVEX_URL!);
  const tools = await anonymous.query(api.tools.listPublic, {});
  expect(tools.length).toBeGreaterThan(0);
  for (const tool of tools) expect(Object.keys(tool).sort()).toEqual(["_id", "category", "name"]);
  await expectConvexError(anonymous.query(api.tools.list, { today: isoInDays(0) }), "UNAUTHENTICATED");
});

test("signed-out visitors get a sign-in prompt on app pages", async ({ page }) => {
  await page.goto("/my/listings");
  await expect(page.getByText("Sign in to see the board")).toBeVisible();
});

test("lender lists, edits and deletes their own tool", async ({ browser }) => {
  const page = await signedIn(browser, "lender", "/my/listings");
  await expect(page.getByRole("heading", { name: "My listings" })).toBeVisible();

  // Create
  await page.getByRole("button", { name: "List a tool" }).first().click();
  const dialog = page.getByRole("dialog", { name: "List a tool" });
  await dialog.getByLabel("Name").fill(TOOL);
  await dialog.getByLabel("Category").selectOption("power tools");
  await dialog.getByText("Like new").click();
  await dialog.getByLabel(/Short description/).fill("18V, two batteries.");
  await dialog.getByRole("button", { name: "Add listing" }).click();
  await expectToast(page, "Tool listed");
  await expect(toolCard(page, TOOL)).toBeVisible();

  // Edit
  await toolCard(page, TOOL).getByRole("button", { name: "Edit" }).click();
  const edit = page.getByRole("dialog", { name: "Edit listing" });
  await expect(edit.getByLabel("Name")).toHaveValue(TOOL);
  await edit.getByLabel("Name").fill(RENAMED);
  await edit.getByRole("button", { name: "Save changes" }).click();
  await expectToast(page, "Changes saved");
  await expect(toolCard(page, RENAMED)).toBeVisible();
  await expect(toolCard(page, RENAMED)).toContainText("Like new");

  // Delete, with an in-app confirmation that can be backed out of
  await page.getByRole("button", { name: "List a tool" }).first().click();
  await page.getByRole("dialog", { name: "List a tool" }).getByLabel("Name").fill(TEMP_TOOL);
  await page.getByRole("dialog", { name: "List a tool" }).getByRole("button", { name: "Add listing" }).click();
  await expect(toolCard(page, TEMP_TOOL)).toBeVisible();

  await toolCard(page, TEMP_TOOL).getByRole("button", { name: "Delete" }).click();
  const confirm = page.getByRole("dialog", { name: `Delete "${TEMP_TOOL}"?` });
  await confirm.getByRole("button", { name: "Keep it" }).click();
  await expect(confirm).toBeHidden();
  await expect(toolCard(page, TEMP_TOOL)).toBeVisible();

  await toolCard(page, TEMP_TOOL).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("dialog", { name: `Delete "${TEMP_TOOL}"?` }).getByRole("button", { name: "Delete listing" }).click();
  await expectToast(page, "Listing deleted");
  await expect(toolCard(page, TEMP_TOOL)).toHaveCount(0);

  // Nobody else may edit it, even by calling Convex directly.
  await page.context().close();
});

test("borrower requests dates with validation", async ({ browser }) => {
  const page = await signedIn(browser, "borrower");
  await page.getByLabel("Search tools").fill(RENAMED);
  await expect(page.getByText("1 tool match")).toBeVisible();
  const card = toolCard(page, RENAMED);
  await expect(card).toContainText("Lent by Lena");
  await card.getByRole("button", { name: "Request to borrow" }).click();

  const dialog = page.getByRole("dialog", { name: `Borrow the ${RENAMED}` });
  // Past days are disabled, and nothing can be sent before a range is picked.
  await expect(dialog.getByRole("button", { name: /in the past$/ }).first()).toHaveAttribute("aria-disabled", "true");
  await expect(dialog.getByRole("button", { name: "Send request" })).toBeDisabled();

  await pickDay(page, START);
  await pickDay(page, END);
  await expect(dialog.getByTestId("range-summary")).toContainText("3 days");
  await dialog.getByLabel(/Note for Lena/).fill("For the garden shed.");
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expectToast(page, "Request sent");

  await page.getByRole("link", { name: /My requests/ }).click();
  const loan = loanCard(page, RENAMED);
  await expect(loan).toContainText("Pending");
  await expect(loan.getByTestId("loan-timeline")).toContainText("Request sent");
  if (EXPECT_N8N) await expect(loan.getByTestId("loan-timeline")).toContainText("Lender notified", { timeout: 20_000 });

  // The server applies the same rules as the calendar.
  const convex = await convexAs(page);
  const tool = (await convex.query(api.tools.list, { today: isoInDays(0) })).find((t) => t.name === RENAMED)!;
  await expectConvexError(
    convex.mutation(api.loans.request, { toolId: tool._id, startDate: isoInDays(-3), endDate: isoInDays(-2) }),
    "INVALID",
  );
  await expectConvexError(
    convex.mutation(api.loans.request, { toolId: tool._id, startDate: START, endDate: END }),
    "INVALID", // already pending for these dates
  );
  await page.context().close();
});

test("non-owners cannot act on a request (UI hides it, server refuses)", async ({ browser }) => {
  const page = await signedIn(browser, "borrower", "/my/requests");
  const loan = loanCard(page, RENAMED);
  await expect(loan).toBeVisible();
  await expect(loan.getByRole("button", { name: "Approve" })).toHaveCount(0);
  await expect(loan.getByRole("button", { name: "Decline" })).toHaveCount(0);
  await expect(loan.getByRole("button", { name: "Cancel request" })).toBeVisible();

  const convex = await convexAs(page);
  const mine = await convex.query(api.loans.myRequests, { today: isoInDays(0) });
  const loanId = mine.find((l) => l.toolName === RENAMED)!._id;
  await expectConvexError(convex.mutation(api.loans.approve, { loanId }), "FORBIDDEN");
  await expectConvexError(convex.mutation(api.loans.markReturned, { loanId }), "FORBIDDEN");
  await expectConvexError(convex.query(api.loans.listAll, { today: isoInDays(0) }), "FORBIDDEN");

  const tool = (await convex.query(api.tools.list, { today: isoInDays(0) })).find((t) => t.name === RENAMED)!;
  await expectConvexError(
    convex.mutation(api.tools.update, {
      toolId: tool._id,
      name: "Hijacked",
      category: "other",
      condition: "worn",
      description: "",
    }),
    "FORBIDDEN",
  );
  await expectConvexError(convex.mutation(api.tools.remove, { toolId: tool._id }), "FORBIDDEN");

  await page.goto("/admin");
  await expect(page.getByText("Admins only")).toBeVisible();
  await page.context().close();
});

test("lender approves, overlapping dates get blocked, then declines another request", async ({ browser }) => {
  const lender = await signedIn(browser, "lender", "/tools");
  await expect(lender.getByRole("link", { name: /Incoming/ })).toContainText("1");
  await lender.getByRole("link", { name: /Incoming/ }).click();

  const pending = loanCard(lender, RENAMED);
  await expect(pending).toContainText("requested by Bo");
  await expect(pending).toContainText("For the garden shed.");
  await pending.getByRole("button", { name: "Approve" }).click();
  await expectToast(lender, "Request approved");
  await expect(loanCard(lender, RENAMED)).toContainText("Approved");
  await expect(loanCard(lender, RENAMED).getByTestId("loan-timeline")).toContainText("Approved by the lender");

  // Bo sees the approval and the booked days; an overlapping range is refused.
  const borrower = await signedIn(browser, "borrower", "/my/requests");
  await expect(loanCard(borrower, RENAMED)).toContainText("Approved");
  if (EXPECT_N8N) {
    await expect(loanCard(borrower, RENAMED).getByTestId("loan-timeline")).toContainText("Borrower notified of the approval", {
      timeout: 20_000,
    });
  }
  await borrower.goto("/tools");
  await borrower.getByLabel("Search tools").fill(RENAMED);
  await toolCard(borrower, RENAMED).getByRole("button", { name: "Request to borrow" }).click();
  const dialog = borrower.getByRole("dialog", { name: `Borrow the ${RENAMED}` });
  await expect(dialog.getByRole("button", { name: /already booked$/ })).toHaveCount(3);
  await pickDay(borrower, isoInDays(2));
  await pickDay(borrower, isoInDays(6));
  await expect(dialog.getByRole("alert")).toHaveText(/overlap a booking/);
  await expect(dialog.getByRole("button", { name: "Send request" })).toBeDisabled();

  // A free range goes through; Lena declines it.
  await pickDay(borrower, isoInDays(8));
  await pickDay(borrower, isoInDays(9));
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expectToast(borrower, "Request sent");

  await lender.reload();
  const second = lender.getByTestId("loan-card").filter({ hasText: RENAMED }).filter({ hasText: "Pending" });
  await second.getByRole("button", { name: "Decline" }).click();
  await expectToast(lender, "Request declined");

  await borrower.goto("/my/requests");
  await expect(borrower.getByRole("region", { name: "History" }).getByTestId("loan-card").filter({ hasText: RENAMED })).toContainText(
    "Declined",
  );
  await borrower.context().close();

  // The tool comes back.
  const out = lender.getByRole("region", { name: "Lent out or booked" }).getByTestId("loan-card").filter({ hasText: RENAMED });
  await out.getByRole("button", { name: "Mark as returned" }).click();
  await expectToast(lender, "Marked as returned");
  await expect(lender.getByRole("region", { name: "History" }).getByTestId("loan-card").filter({ hasText: "Returned" }).filter({ hasText: RENAMED })).toBeVisible();
  await lender.context().close();
});

test("admin marks a Trusted Lender and removes a listing", async ({ browser }) => {
  const page = await signedIn(browser, "admin", "/admin");
  await expect(page.getByRole("heading", { name: "Admin" })).toBeVisible();

  const lena = page.getByTestId("neighbor-row").filter({ hasText: USERS.lender.email });
  const toggle = lena.getByRole("switch");
  if ((await toggle.getAttribute("aria-checked")) === "true") {
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
  }
  await toggle.click();
  await expectToast(page, "Lena is now a Trusted Lender");
  await expect(toggle).toHaveAttribute("aria-checked", "true");

  await page.goto("/tools");
  await page.getByLabel("Search tools").fill(RENAMED);
  const card = toolCard(page, RENAMED);
  await expect(card).toContainText("Trusted Lender");

  await card.getByRole("button", { name: "Remove listing (admin)" }).click();
  await page.getByRole("dialog", { name: `Remove "${RENAMED}" from the board?` }).getByRole("button", { name: "Remove listing" }).click();
  await expectToast(page, "Listing removed");
  await expect(toolCard(page, RENAMED)).toHaveCount(0);

  // Admins moderate but do not impersonate: they cannot decide someone else's request.
  const convex = await convexAs(page);
  const all = await convex.query(api.loans.listAll, { today: isoInDays(0) });
  expect(all.some((l) => l.toolName === RENAMED)).toBe(true);
  const someoneElses = all.find((l) => l.status === "pending" && !l.isOwner);
  if (someoneElses) {
    await expectConvexError(convex.mutation(api.loans.approve, { loanId: someoneElses._id as Id<"loans"> }), "FORBIDDEN");
  }
  await page.context().close();
});
