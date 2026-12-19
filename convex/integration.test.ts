import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "./_generated/api";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, signRequest, verifyRequest } from "./lib/hmac";
import {
  CONVEX_TO_N8N_SECRET,
  N8N_TO_CONVEX_SECRET,
  createTool,
  day,
  outboxFor,
  setup,
  signIn,
  type T,
} from "./test.setup";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function requestLoan(t: T) {
  const alice = await signIn(t, "Alice");
  const bob = await signIn(t, "Bob");
  const toolId = await createTool(alice.as);
  const loanId = await bob.as.mutation(api.loans.request, { toolId, startDate: day(0), endDate: day(1) });
  return { alice, bob, toolId, loanId };
}

/** Lets the delivery action scheduled by the mutation run (and any retries it schedules once). */
async function runScheduled(t: T) {
  vi.runOnlyPendingTimers();
  await t.finishInProgressScheduledFunctions();
}

describe("Convex → n8n delivery", () => {
  test("sends a correctly signed webhook and marks it delivered", async () => {
    const t = setup();
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response("ok", { status: 200 });
    });
    const { loanId } = await requestLoan(t);
    await runScheduled(t);

    expect(calls).toHaveLength(1);
    const headers = calls[0].init.headers as Record<string, string>;
    const verdict = await verifyRequest({
      secret: CONVEX_TO_N8N_SECRET,
      method: "POST",
      path: new URL(calls[0].url).pathname,
      body: calls[0].init.body as string,
      timestamp: headers[TIMESTAMP_HEADER],
      signature: headers[SIGNATURE_HEADER],
    });
    expect(verdict).toEqual({ ok: true });
    expect((await outboxFor(t, loanId))[0]).toMatchObject({ status: "delivered", attempts: 1 });
  });

  test("retries 5xx responses with backoff", async () => {
    const t = setup();
    vi.stubGlobal("fetch", async () => new Response("down", { status: 503 }));
    const { loanId } = await requestLoan(t);
    await runScheduled(t);
    const [row] = await outboxFor(t, loanId);
    expect(row).toMatchObject({ status: "pending", attempts: 1, lastError: "n8n responded 503" });
    expect(row.nextAttemptAt).toBeGreaterThan(Date.now());
  });

  test("gives up after the maximum number of attempts", async () => {
    const t = setup();
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("connection refused");
    });
    const { loanId } = await requestLoan(t);
    for (let i = 0; i < 6; i++) await runScheduled(t);
    expect((await outboxFor(t, loanId))[0]).toMatchObject({ status: "failed", attempts: 5 });
  });

  test("fails fast on 4xx (e.g. rejected signature) and can be retried by an admin", async () => {
    const t = setup();
    let status = 401;
    vi.stubGlobal("fetch", async () => new Response("", { status }));
    const { loanId } = await requestLoan(t);
    await runScheduled(t);
    const [row] = await outboxFor(t, loanId);
    expect(row).toMatchObject({ status: "failed", attempts: 1 });

    const admin = await signIn(t, "Ada", { admin: true });
    expect((await admin.as.query(api.admin.failedDeliveries, {})).outbox).toHaveLength(1);
    status = 200;
    await admin.as.mutation(api.admin.retryDelivery, { outboxId: row._id });
    await runScheduled(t);
    expect((await outboxFor(t, loanId))[0].status).toBe("delivered");
  });

  test("marks deliveries failed (visibly) when n8n isn't configured", async () => {
    const t = setup();
    delete process.env.N8N_NOTIFY_WEBHOOK_URL;
    const { loanId } = await requestLoan(t);
    await runScheduled(t);
    expect((await outboxFor(t, loanId))[0]).toMatchObject({ status: "failed" });
  });
});

async function signedFetch(t: T, method: "GET" | "POST", path: string, body = "", secret = N8N_TO_CONVEX_SECRET) {
  const headers = await signRequest({ secret, method, path, body });
  return await t.fetch(path, {
    method,
    headers: { ...headers, "content-type": "application/json" },
    ...(method === "POST" ? { body } : {}),
  });
}

async function overdueLoan(t: T) {
  vi.stubGlobal("fetch", async () => new Response("ok"));
  const { alice, loanId } = await requestLoan(t);
  await alice.as.mutation(api.loans.approve, { loanId });
  // Move the loan's dates into the past.
  await t.run((ctx) => ctx.db.patch("loans", loanId, { startDate: day(-5), endDate: day(-2) }));
  return loanId;
}

describe("n8n → Convex endpoints", () => {
  test("reject unsigned, wrongly signed and wrong-secret requests", async () => {
    const t = setup();
    expect((await t.fetch("/n8n/overdue-loans", { method: "GET" })).status).toBe(401);
    expect((await signedFetch(t, "GET", "/n8n/overdue-loans", "", "w".repeat(40))).status).toBe(401);
    // A signature for one route doesn't work on another.
    const headers = await signRequest({ secret: N8N_TO_CONVEX_SECRET, method: "GET", path: "/n8n/overdue-loans", body: "" });
    const res = await t.fetch("/n8n/activity", { method: "POST", headers, body: "" });
    expect(res.status).toBe(401);
  });

  test("overdue-loans returns minimal fields for overdue loans only", async () => {
    const t = setup();
    const loanId = await overdueLoan(t);
    const res = await signedFetch(t, "GET", "/n8n/overdue-loans");
    expect(res.status).toBe(200);
    const data = (await res.json()) as { loans: unknown[] };
    expect(data.loans).toEqual([
      {
        loanId,
        idempotencyKey: `remind:${loanId}:${day(0)}`,
        toolName: "Cordless drill",
        endDate: day(-2),
        daysOverdue: 2,
        borrower: { firstName: "Bob" },
      },
    ]);
  });

  test("reminder write-back is idempotent and hides the loan from today's list", async () => {
    const t = setup();
    const loanId = await overdueLoan(t);
    const body = JSON.stringify({
      idempotencyKey: `remind:${loanId}:${day(0)}`,
      kind: "reminder_sent",
      loanId,
      channel: "discord",
      n8nExecutionId: "42",
    });
    const first = await (await signedFetch(t, "POST", "/n8n/activity", body)).json();
    const second = await (await signedFetch(t, "POST", "/n8n/activity", body)).json();
    expect(first).toEqual({ ok: true, duplicate: false });
    expect(second).toEqual({ ok: true, duplicate: true });

    const events = await t.run((ctx) => ctx.db.query("automationEvents").collect());
    expect(events).toHaveLength(1);
    const overdue = (await (await signedFetch(t, "GET", "/n8n/overdue-loans")).json()) as { loans: unknown[] };
    expect(overdue.loans).toEqual([]);

    // The bonus: activity shows on the loan.
    const admin = await signIn(t, "Ada", { admin: true });
    const [view] = await admin.as.query(api.admin.listLoans, {});
    expect(view.activity).toMatchObject([{ kind: "reminder_sent", channel: "discord" }]);
  });

  test("a failed reminder doesn't block recording a later success", async () => {
    const t = setup();
    const loanId = await overdueLoan(t);
    const key = `remind:${loanId}:${day(0)}`;
    for (const kind of ["reminder_failed", "reminder_sent"]) {
      const res = await signedFetch(t, "POST", "/n8n/activity", JSON.stringify({ idempotencyKey: key, kind, loanId }));
      expect(await res.json()).toEqual({ ok: true, duplicate: false });
    }
  });

  test("rejects malformed payloads with 400", async () => {
    const t = setup();
    for (const body of ["not json", "{}", JSON.stringify({ idempotencyKey: "x", kind: "reminder_sent" })]) {
      expect((await signedFetch(t, "POST", "/n8n/activity", body)).status).toBe(400);
    }
    const bogus = JSON.stringify({ idempotencyKey: "remind:a:b", kind: "reminder_sent", loanId: "nope" });
    expect((await signedFetch(t, "POST", "/n8n/activity", bogus)).status).toBe(400);
  });
});
