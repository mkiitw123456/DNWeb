import { EventEmitter } from "node:events";

// Only an invalidation signal. Clients reload through the normal permission checks.
export const raidEvents = new EventEmitter();
export const raidChannel = process.env.VERCEL_ENV === "production" ? "ddstar_raids" : "ddstar_raids_dev";
export const notifyRaids = (client,raidId = "") =>
  client.query("select pg_notify($1, $2)", [raidChannel, raidId]);
