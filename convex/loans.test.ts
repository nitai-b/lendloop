import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import type { NotificationPayload } from "./lib/outbox";
import { createTool, day, outboxFor, setup, signIn } from "./test.setup";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function scenario() {
  const t = setup();
  const alice = await signIn(t, "Alice Lender");
  const bob = await signIn(t, "Bob Borrower");
  const carol = await signIn(t, "Carol");
  const toolId = await createTool(alice.as);
  return { t, alice, bob, carol, toolId };
}

describe("borrowing", () => {
  test("can't borrow your own tool or use invalid dates", async () => {
    const { alice, bob, toolId } = await scenario();
    await expect(
      alice.as.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(2) }),
    ).rejects.toThrow(/own tool/);
    await expect(
      bob.as.mutation(api.loans.request, { toolId, startDate: day(3), endDate: day(1) }),
    ).rejects.toThrow(/End date/);
    await expect(
      bob.as.mutation(api.loans.request, { toolId, startDate: day(-5), endDate: day(1) }),
    ).rejects.toThrow(/past/);
    await expect(
      bob.as.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(40) }),
    ).rejects.toThrow(/at most/);
  });

  test("only the lender can approve, decline or mark returned; only the borrower can cancel", async () => {
    const { alice, bob, carol, toolId } = await scenario();
    const loanId = await bob.as.mutation(api.loans.request, { toolId, startDate: day(0), endDate: day(1) });

    for (const as of [bob.as, carol.as]) {
      await expect(as.mutation(api.loans.approve, { loanId })).rejects.toThrow(/owner/);
      await expect(as.mutation(api.loans.decline, { loanId })).rejects.toThrow(/owner/);
    }
    await expect(alice.as.mutation(api.loans.cancel, { loanId })).rejects.toThrow(/borrower/);
    await expect(carol.as.mutation(api.loans.cancel, { loanId })).rejects.toThrow(/borrower/);

    await alice.as.mutation(api.loans.approve, { loanId });
    await expect(bob.as.mutation(api.loans.markReturned, { loanId })).rejects.toThrow(/owner/);
    await alice.as.mutation(api.loans.markReturned, { loanId });
    await expect(alice.as.mutation(api.loans.markReturned, { loanId })).rejects.toThrow(/already returned/);
  });

  test("each side only sees their own requests", async () => {
    const { alice, bob, carol, toolId } = await scenario();
    await bob.as.mutation(api.loans.request, { toolId, startDate: day(0), endDate: day(1) });
    expect(await bob.as.query(api.loans.myRequests, {})).toHaveLength(1);
    expect(await alice.as.query(api.loans.incoming, {})).toHaveLength(1);
    expect(await carol.as.query(api.loans.myRequests, {})).toHaveLength(0);
    expect(await carol.as.query(api.loans.incoming, {})).toHaveLength(0);
  });

  test("approving declines overlapping requests and blocks double-booking", async () => {
    const { alice, bob, carol, toolId } = await scenario();
    const bobs = await bob.as.mutation(api.loans.request, { toolId, startDate: day(1), endDate: day(3) });
    const carols = await carol.as.mutation(api.loans.request, { toolId, startDate: day(2), endDate: day(4) });
    const later = await carol.as.mutation(api.loans.request, { toolId, startDate: day(5), endDate: day(6) });

    await alice.as.mutation(api.loans.approve, { loanId: bobs });
    const statuses = Object.fromEntries(
      (await alice.as.query(api.loans.incoming, {})).map((l) => [l._id, l.status]),
    );
    expect(statuses).toEqual({ [bobs]: "approved", [carols]: "declined", [later]: "pending" });

    await expect(
      carol.as.mutation(api.loans.request, { toolId, startDate: day(3), endDate: day(3) }),
    ).rejects.toThrow(/already lent out/);
  });

  test("availability reflects current loans", async () => {
    const { alice, bob, toolId } = await scenario();
    const loanId = await bob.as.mutation(api.loans.request, { toolId, startDate: day(0), endDate: day(2) });
    await alice.as.mutation(api.loans.approve, { loanId });
    const [tool] = await bob.as.query(api.tools.list, {});
    expect(tool.availability).toEqual({ status: "on_loan", until: day(2), overdue: false });
    expect(tool.owner).toEqual({ firstName: "Alice", trustedLender: false });
  });
});

describe("notifications outbox", () => {
  test("each status change queues a minimal payload for the right recipient", async () => {
    const { t, alice, bob, toolId } = await scenario();
    const loanId = await bob.as.mutation(api.loans.request, { toolId, startDate: day(0), endDate: day(1) });
    await alice.as.mutation(api.loans.approve, { loanId });

    const rows = await outboxFor(t, loanId);
    expect(rows.map((r) => r.type)).toEqual(["loan.requested", "loan.approved"]);
    const [requested, approved] = rows.map((r) => JSON.parse(r.body) as NotificationPayload);
    expect(requested).toMatchObject({
      eventId: rows[0]._id,
      recipient: { role: "owner", firstName: "Alice" },
      counterparty: { firstName: "Bob" },
      tool: { name: "Cordless drill" },
    });
    expect(approved.recipient).toEqual({ role: "borrower", firstName: "Bob" });
    // Data minimization: no emails (nobody opted in), no ids of people, no full names.
    const raw = rows.map((r) => r.body).join();
    expect(raw).not.toMatch(/@example\.com|Lender|Borrower|users/);
  });

  test("email is included only for recipients who opted in", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice", { emailNotifications: true });
    const bob = await signIn(t, "Bob");
    const toolId = await createTool(alice.as);
    const loanId = await bob.as.mutation(api.loans.request, { toolId, startDate: day(0), endDate: day(1) });
    await alice.as.mutation(api.loans.approve, { loanId });
    const [toAlice, toBob] = (await outboxFor(t, loanId)).map((r) => JSON.parse(r.body) as NotificationPayload);
    expect(toAlice.recipient.email).toBe("alice@example.com");
    expect(toBob.recipient.email).toBeUndefined();
  });
});
