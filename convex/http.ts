/**
 * HTTP endpoints called by n8n, served at <deployment>.convex.site.
 * Every route requires a valid HMAC signature (see lib/hmac.ts) made with
 * N8N_TO_CONVEX_SECRET; the body is verified before it is parsed.
 */
import { httpRouter } from "convex/server";
import { httpAction, env, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verifyRequest } from "./lib/hmac";
import { todayIso } from "./lib/validation";

const MAX_BODY_BYTES = 16 * 1024;

const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

/** Wraps a handler so it only ever runs for correctly signed requests. */
function signed(handler: (ctx: ActionCtx, body: string) => Promise<Response>) {
  return httpAction(async (ctx, request) => {
    const secret = env.N8N_TO_CONVEX_SECRET;
    if (!secret) {
      console.error("[http] N8N_TO_CONVEX_SECRET is not set; refusing request");
      return json(503, { error: "not_configured" });
    }
    const length = Number(request.headers.get("content-length") ?? 0);
    if (length > MAX_BODY_BYTES) return json(413, { error: "too_large" });
    const body = await request.text();
    if (body.length > MAX_BODY_BYTES) return json(413, { error: "too_large" });

    const path = new URL(request.url).pathname;
    const result = await verifyRequest({
      secret,
      method: request.method,
      path,
      body,
      timestamp: request.headers.get(TIMESTAMP_HEADER),
      signature: request.headers.get(SIGNATURE_HEADER),
    });
    if (!result.ok) {
      console.warn(`[http] rejected ${request.method} ${path}: ${result.reason}`);
      return json(401, { error: "unauthorized" }); // no detail for the caller
    }
    return await handler(ctx, body);
  });
}

const http = httpRouter();

http.route({
  path: "/n8n/overdue-loans",
  method: "GET",
  handler: signed(async (ctx) => {
    const today = todayIso();
    const loans = await ctx.runQuery(internal.automation.listOverdue, { today });
    return json(200, { asOf: today, loans });
  }),
});

http.route({
  path: "/n8n/activity",
  method: "POST",
  handler: signed(async (ctx, body) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      return json(400, { error: "invalid_json" });
    }
    try {
      // Argument validators on `automation.record` reject unexpected shapes.
      const result = await ctx.runMutation(internal.automation.record, parsed as never);
      return json(200, { ok: true, ...result });
    } catch (err) {
      console.warn(`[http] /n8n/activity rejected: ${String(err).slice(0, 200)}`);
      return json(400, { error: "invalid_payload" });
    }
  }),
});

export default http;
