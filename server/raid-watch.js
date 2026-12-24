import { WebSocketServer } from "ws";
import { authorizeRaidWatch } from "./handler.js";
import { plazaConnection, usePostgres } from "./postgres.js";
import { raidChannel, raidEvents } from "./raid-events.js";

export function mountRaidWatch(server) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 64 });
  let db, ready, heartbeat;
  function broadcast(event) {
    const message = /^[a-f0-9-]{36}$/i.test(event?.payload || "") ? "raid:" + event.payload : "changed";
    for (const ws of sockets.clients) if (ws.readyState === 1) ws.send(message);
  }
  function disconnect() {
    const old = db;
    db = ready = null;
    old?.end().catch(() => {});
    for (const ws of sockets.clients) ws.terminate();
    clearInterval(heartbeat);
    raidEvents.off("change", broadcast);
  }
  // One database listener per active server instance, shared by all viewers.
  async function listen() {
    if (!usePostgres()) raidEvents.on("change", broadcast);
    else {
      const client = db = plazaConnection();
      const lost = () => { if (client === db) disconnect(); };
      client.on("error", lost);
      client.on("end", lost);
      client.on("notification", broadcast);
      try {
        await client.connect();
        await client.query("LISTEN " + raidChannel);
      } catch (err) {
        lost();
        throw err;
      }
    }
    heartbeat = setInterval(() => {
      for (const ws of sockets.clients) {
        if (!ws.alive) ws.terminate();
        else { ws.alive = false; ws.ping(); }
      }
    }, 25000);
  }
  server.on("upgrade", async (req, socket, head) => {
    if (req.url?.split("?")[0] !== "/api/raid-live") return;
    socket.on("error", () => socket.destroy());
    try {
      if (new URL(req.headers.origin).host !== (req.headers["x-forwarded-host"] || req.headers.host))
        throw Error();
      await authorizeRaidWatch(req);
      await (ready ??= listen());
      if (socket.destroyed) return;
      sockets.handleUpgrade(req, socket, head, ws => {
        ws.alive = true;
        ws.on("pong", () => { ws.alive = true; });
        ws.on("error", () => ws.terminate());
        ws.on("close", () => { if (!sockets.clients.size) disconnect(); });
        ws.send("ready");
      });
    } catch {
      socket.destroy();
    } finally {
      if (!sockets.clients.size && socket.destroyed && ready)
        ready.then(() => { if (!sockets.clients.size) disconnect(); }).catch(() => {});
    }
  });
  server.on("close", disconnect);
}
