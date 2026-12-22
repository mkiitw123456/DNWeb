import { WebSocketServer } from "ws";
import { randomUUID } from "node:crypto";
import { enqueue, withMeter } from "./traffic.js";
import { plazaConnection, usePostgres, flushTraffic } from "./postgres.js";
import { plazaMember } from "./handler.js";
import { canWalk, rooms } from "../shared/estate.js";
import { estateAction, saveDeparture } from "./estate.js";

export function mountPlaza(
  server,
  authorize = plazaMember,
  connect = usePostgres() ? plazaConnection : null,
  store = estateAction,
  depart = store === estateAction ? saveDeparture : null,
) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  const channel =
    process.env.VERCEL_ENV === "production" ? "ddstar_town" : "ddstar_town_dev";
  const instance = randomUUID(),
    locals = new Map();
  let db,
    ready,
    timer,
    lastRead = 0;
  function meterSocket() {
    const bytes = db?.connection?.stream?.bytesRead;
    if (!bytes || !process.env.VERCEL || bytes <= lastRead) return;
    enqueue(
      { feature: "公會廣場", bytes: bytes - lastRead, transactions: 0 },
      flushTraffic,
    ).catch(() => {});
    lastRead = bytes;
  }
  const send = (ws, msg) => {
    if (ws.readyState === 1) ws.send(JSON.stringify(msg));
  };
  function broadcast(msg) {
    for (const ws of locals.keys()) send(ws, msg);
  }
  function publish(msg) {
    broadcast(msg);
    return relay(msg);
  }
  function relay(msg) {
    const active = db;
    if (db)
      return db
        .query("select pg_notify($1,$2)", [
          channel,
          JSON.stringify([instance, msg]),
        ])
        .catch(() => {
          if (active === db) disconnect();
        });
  }
  function disconnect() {
    meterSocket();
    lastRead = 0;
    const old = db;
    db = ready = null;
    old?.end().catch(() => {});
    clearInterval(timer);
    timer = null;
    for (const ws of locals.keys()) ws.close(1012);
  }
  async function listen() {
    if (!connect) return;
    const client = (db = connect());
    client.on("error", () => {
      if (db === client) disconnect();
    });
    client.on("end", () => {
      if (db === client) disconnect();
    });
    client.on("notification", ({ payload }) => {
      try {
        const [sender, msg] = JSON.parse(payload);
        if (sender === instance) return;
        broadcast(msg);
        if (msg.type === "hello")
          for (const player of locals.values()) relay({ type: "here", player });
      } catch {}
    });
    await client.connect();
    await client.query("LISTEN " + channel);
  }
  server.on("upgrade", async (req, socket, head) => {
    if (req.url?.split("?")[0] !== "/api/plaza") return;
    socket.on("error", () => socket.destroy());
    try {
      if (
        new URL(req.headers.origin).host !==
        (req.headers["x-forwarded-host"] || req.headers.host)
      )
        throw Error();
      const meter = { feature: "公會廣場", bytes: 0, transactions: 0 };
      const user = await withMeter(meter, () => authorize(req));
      if (meter.transactions && process.env.VERCEL)
        enqueue(meter, flushTraffic).catch(() => {});
      if (socket.destroyed) return;
      await (ready ??= listen().catch((err) => {
        disconnect();
        throw err;
      }));
      if (socket.destroyed) {
        if (!locals.size) disconnect();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        const player = {
          room: "hall",
          wear: {},
          id: user.id,
          name: user.name,
          sid: randomUUID(),
          x: 144 + 32 * Math.floor(Math.random() * 7),
          y: 218,
        };
        for (
          let i = 0;
          i < 7 &&
          [...locals.values()].some(
            (u) => u.x === player.x && u.y === player.y,
          );
          i++
        )
          player.x = player.x >= 336 ? 144 : player.x + 32;
        locals.set(ws, player);
        send(ws, {
          type: "welcome",
          id: user.id,
          players: [...locals.values()],
        });
        publish({ type: "hello", player });
        ws.alive = true;
        ws.on("pong", () => {
          ws.alive = true;
        });
        timer ??= setInterval(() => {
          meterSocket();
          for (const [peer, p] of locals) {
            if (!peer.alive) {
              peer.terminate();
              continue;
            }
            peer.alive = false;
            peer.ping();
            publish({ type: "here", player: p });
          }
        }, 30000);
        let home,
          working = false,
          loadAt = 0;
        async function action(msg) {
          if (working) {
            send(ws, { type: "estateError", error: "請稍後再試" });
            return;
          }
          working = true;
          const usage = { feature: "公會宅邸", bytes: 0, transactions: 0 };
          try {
            const result = await withMeter(usage, () =>
              store(user, { ...msg, initial: !home }),
            );
            home = result.house;
            const changed =
              JSON.stringify(player.wear) !==
              JSON.stringify(result.inventory.wear);
            player.wear = result.inventory.wear;
            if (!canWalk(home, player.room, player.x, player.y)) {
              player.x = 240;
              player.y = 194;
            }
            send(ws, { type: "estate", result });
            if (result.note && !result.personal)
              publish({ type: "renovated", version: home.version });
            if (changed || msg.action === "state" || result.note)
              publish({ type: "here", player });
          } catch (e) {
            send(ws, {
              type: "estateError",
              error: e.status ? e.message : "暫時無法同步，請稍後再試",
            });
          } finally {
            working = false;
            if (usage.transactions && process.env.VERCEL)
              enqueue(usage, flushTraffic).catch(() => {});
          }
        }
        let moveAt = 0,
          chatAt = 0;
        ws.on("message", (raw) => {
          try {
            const msg = JSON.parse(raw.toString()),
              now = Date.now();
            if (msg.type === "estate") {
              if (msg.action === "state" && now < loadAt) {
                send(ws, { type: "estateError", error: "稍後重試" });
                return;
              }
              if (msg.action === "state") loadAt = now + 200;
              action(msg);
              return;
            }
            if (
              msg.type === "enter" &&
              typeof msg.room === "string" &&
              Object.hasOwn(rooms, msg.room)
            ) {
              moveAt = now + 125;
              player.room = msg.room;
              player.x = 240;
              player.y = 194;
              const occupied = (x, y) =>
                [...locals.values()].some(
                  (u) =>
                    u !== player &&
                    u.room === msg.room &&
                    u.x === x &&
                    u.y === y,
                );
              for (const x of [240, 208, 272, 176, 304, 144, 336])
                if (
                  home &&
                  canWalk(home, msg.room, x, 194) &&
                  !occupied(x, 194)
                ) {
                  player.x = x;
                  break;
                }
              publish({ type: "enter", player });
              return;
            }
            if (
              msg.type === "move" &&
              now >= moveAt &&
              home &&
              canWalk(home, player.room, msg.x, msg.y) &&
              msg.x % 8 === 0 &&
              (msg.y - 2) % 8 === 0
            ) {
              moveAt = now + 125;
              player.x = msg.x;
              player.y = msg.y;
              publish({ type: "move", player });
            } else if (
              msg.type === "say" &&
              now >= chatAt &&
              typeof msg.text === "string" &&
              msg.text.trim()
            ) {
              chatAt = now + 1000;
              publish({
                type: "say",
                player,
                text: [...msg.text.trim()].slice(0, 48).join(""),
              });
            }
          } catch {}
        });
        ws.on("error", () => ws.terminate());
        ws.on("close", async () => {
          locals.delete(ws);
          const other = [...locals.values()].find((u) => u.id === player.id);
          const usage = { feature: "公會宅邸", bytes: 0, transactions: 0 };
          await Promise.all([
            publish(
              other ? { type: "here", player: other } : { type: "bye", player },
            ),
            !other &&
              home &&
              depart &&
              withMeter(usage, () => depart(user, player)).catch(() =>
                console.warn("宅邸離線位置儲存失敗"),
              ),
          ]);
          if (usage.transactions && process.env.VERCEL)
            enqueue(usage, flushTraffic).catch(() => {});
          if (!locals.size) disconnect();
        });
      });
    } catch {
      socket.destroy();
    }
  });
  server.on("close", disconnect);
}
