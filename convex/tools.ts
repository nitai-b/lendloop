import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { publicQuery, userMutation, userQuery } from "./lib/functions";
import { assertCanEditTool } from "./lib/access";
import { appError } from "./lib/errors";
import { LIMITS } from "./lib/constants";
import { cleanText, firstName, todayIso } from "./lib/validation";
import { categoryValidator, conditionValidator } from "./schema";
import { removeToolAndDeclinePending } from "./lib/toolRemoval";

const MAX_LIST = 200;

/**
 * Landing page: what's available, for signed-out visitors.
 * Returns name and category ONLY: no owner, description or ids.
 */
export const listPublic = publicQuery({
  args: {},
  returns: v.array(v.object({ name: v.string(), category: categoryValidator })),
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_status_category", (q) => q.eq("status", "active"))
      .take(MAX_LIST);
    const today = todayIso();
    const result: { name: string; category: Doc<"tools">["category"] }[] = [];
    for (const tool of tools) {
      if ((await availability(ctx, tool._id, today)).status === "available") {
        result.push({ name: tool.name, category: tool.category });
      }
    }
    return result;
  },
});

/** Signed-in browse view: all active tools with availability, optionally by category. */
export const list = userQuery({
  args: { category: v.optional(categoryValidator) },
  handler: async (ctx, { category }) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_status_category", (q) =>
        category ? q.eq("status", "active").eq("category", category) : q.eq("status", "active"),
      )
      .take(MAX_LIST);
    const today = todayIso();
    return await Promise.all(
      tools.map(async (tool) => {
        const owner = await ctx.db.get("users", tool.ownerId);
        return {
          ...toolView(tool),
          owner: {
            firstName: firstName(owner?.name ?? ""),
            trustedLender: owner?.trustedLender ?? false,
          },
          isMine: tool.ownerId === ctx.viewer._id,
          availability: await availability(ctx, tool._id, today),
        };
      }),
    );
  },
});

/** "My listings". */
export const mine = userQuery({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner_status", (q) => q.eq("ownerId", ctx.viewer._id).eq("status", "active"))
      .take(MAX_LIST);
    const today = todayIso();
    return await Promise.all(
      tools.map(async (tool) => ({
        ...toolView(tool),
        availability: await availability(ctx, tool._id, today),
      })),
    );
  },
});

const toolFields = {
  name: v.string(),
  category: categoryValidator,
  condition: conditionValidator,
  description: v.string(),
};

export const create = userMutation({
  args: toolFields,
  returns: v.id("tools"),
  handler: async (ctx, args) => {
    return await ctx.db.insert("tools", {
      ownerId: ctx.viewer._id, // always the caller: never taken from the client
      ...cleanToolFields(args),
      status: "active",
    });
  },
});

export const update = userMutation({
  args: { toolId: v.id("tools"), ...toolFields },
  returns: v.null(),
  handler: async (ctx, { toolId, ...fields }) => {
    const tool = await getActiveTool(ctx, toolId);
    assertCanEditTool(ctx.viewer, tool);
    await ctx.db.patch("tools", toolId, cleanToolFields(fields));
    return null;
  },
});

/** Owner deletes their own listing. (Admins use `admin.removeTool`.) */
export const remove = userMutation({
  args: { toolId: v.id("tools") },
  returns: v.null(),
  handler: async (ctx, { toolId }) => {
    const tool = await getActiveTool(ctx, toolId);
    assertCanEditTool(ctx.viewer, tool);
    const onLoan = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
      .first();
    if (onLoan) {
      throw appError("CONFLICT", "This tool has an approved loan. Mark it returned before deleting.");
    }
    await removeToolAndDeclinePending(ctx, tool, ctx.viewer._id);
    return null;
  },
});

// --- helpers ---------------------------------------------------------------

async function getActiveTool(ctx: QueryCtx, toolId: Id<"tools">) {
  const tool = await ctx.db.get("tools", toolId);
  if (!tool || tool.status !== "active") throw appError("NOT_FOUND", "Tool not found.");
  return tool;
}

function cleanToolFields(fields: {
  name: string;
  category: Doc<"tools">["category"];
  condition: Doc<"tools">["condition"];
  description: string;
}) {
  return {
    name: cleanText(fields.name, "Name", LIMITS.toolName),
    category: fields.category,
    condition: fields.condition,
    description: cleanText(fields.description, "Description", LIMITS.description),
  };
}

function toolView(tool: Doc<"tools">) {
  return {
    _id: tool._id,
    name: tool.name,
    category: tool.category,
    condition: tool.condition,
    description: tool.description,
  };
}

export type Availability =
  | { status: "available"; nextBookedFrom?: string }
  | { status: "on_loan"; until: string; overdue: boolean };

/**
 * Derived from approved loans: "on loan" if one covers today or is overdue
 * (approved, end date passed, not yet returned).
 */
export async function availability(
  ctx: QueryCtx,
  toolId: Id<"tools">,
  today: string,
): Promise<Availability> {
  const approved = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
    .take(50);
  const current = approved.find((l) => l.startDate <= today);
  if (current) {
    return { status: "on_loan", until: current.endDate, overdue: current.endDate < today };
  }
  const upcoming = approved.map((l) => l.startDate).sort()[0];
  return upcoming ? { status: "available", nextBookedFrom: upcoming } : { status: "available" };
}
