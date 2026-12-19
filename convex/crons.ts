import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Safety net for the outbox: picks up deliveries whose action crashed mid-flight.
crons.interval("sweep stale outbox rows", { minutes: 5 }, internal.outbox.sweepStale, {});

export default crons;
