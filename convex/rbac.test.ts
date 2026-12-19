import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { createTool, day, setup, signIn } from "./test.setup";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("authentication", () => {
  test("signed-out callers can't use user functions", async () => {
    const t = setup();
    await expect(t.query(api.tools.list, {})).rejects.toThrow(/sign in/i);
    await expect(
      t.mutation(api.tools.create, { name: "Saw", category: "hand_tools", condition: "good", description: "x" }),
    ).rejects.toThrow(/sign in/i);
  });

  test("the public list exposes only name and category", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice Smith");
    await createTool(alice.as);
    expect(await t.query(api.tools.listPublic, {})).toEqual([
      { name: "Cordless drill", category: "power_tools" },
    ]);
  });

  test("users.store never grants admin, even on re-store", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    await alice.as.mutation(api.users.store, {});
    expect((await alice.as.query(api.users.me, {}))?.role).toBe("user");
  });
});

describe("listings", () => {
  test("only the owner can edit or delete a listing", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    const bob = await signIn(t, "Bob");
    const toolId = await createTool(alice.as);
    const edit = { toolId, name: "Mine now", category: "garden", condition: "worn", description: "x" } as const;

    await expect(bob.as.mutation(api.tools.update, edit)).rejects.toThrow(/own listings/);
    await expect(bob.as.mutation(api.tools.remove, { toolId })).rejects.toThrow(/own listings/);
    await alice.as.mutation(api.tools.update, edit);
    await alice.as.mutation(api.tools.remove, { toolId });
    expect(await alice.as.query(api.tools.mine, {})).toEqual([]);
  });

  test("owner is set from the session, not the client", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    const toolId = await createTool(alice.as);
    const tool = await t.run((ctx) => ctx.db.get("tools", toolId));
    expect(tool?.ownerId).toBe(alice.userId);
  });

  test("input is validated server-side", async () => {
    const t = setup();
    const alice = await signIn(t, "Alice");
    await expect(
      alice.as.mutation(api.tools.create, { name: " ", category: "garden", condition: "good", description: "x" }),
    ).rejects.toThrow(/Name must be/);
  });
});

describe("admin", () => {
  test("regular users can't call admin functions", async () => {
    const t = setup();
    const bob = await signIn(t, "Bob");
    const alice = await signIn(t, "Alice");
    const toolId = await createTool(alice.as);
    await expect(bob.as.query(api.admin.listLoans, {})).rejects.toThrow(/Admins only/);
    await expect(bob.as.mutation(api.admin.removeTool, { toolId })).rejects.toThrow(/Admins only/);
    await expect(
      bob.as.mutation(api.admin.setTrustedLender, { userId: bob.userId, trusted: true }),
    ).rejects.toThrow(/Admins only/);
  });

  test("admins can remove any listing (even one on loan) and mark trusted lenders", async () => {
    const t = setup();
    const admin = await signIn(t, "Ada", { admin: true });
    const alice = await signIn(t, "Alice");
    const bob = await signIn(t, "Bob");
    const toolId = await createTool(alice.as);
    const loanId = await bob.as.mutation(api.loans.request, { toolId, startDate: day(0), endDate: day(2) });
    await alice.as.mutation(api.loans.approve, { loanId });

    await expect(alice.as.mutation(api.tools.remove, { toolId })).rejects.toThrow(/approved loan/);
    await admin.as.mutation(api.admin.removeTool, { toolId });
    await admin.as.mutation(api.admin.setTrustedLender, { userId: alice.userId, trusted: true });

    expect(await t.query(api.tools.listPublic, {})).toEqual([]);
    expect((await admin.as.query(api.admin.listLoans, {})).length).toBe(1);
    const audit = await t.run((ctx) => ctx.db.query("auditLog").collect());
    expect(audit.map((a) => a.action).sort()).toEqual(["tool.removed_by_admin", "user.trusted_lender_set"]);
  });
});
