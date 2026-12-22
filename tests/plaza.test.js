import test from "node:test";
import assert from "node:assert/strict";
import { route, walkable, positionKey } from "../shared/plaza.js";
import { dailyBudget, warnForDay } from "../shared/traffic-budget.js";
test("plaza path skirts fountain, bounds and an occupied destination", () => {
  const path = route(144, 178, 336, 178);
  assert.deepEqual(path.at(-1), [336, 178]);
  assert(path.every((p) => walkable(...p)));
  assert(!walkable(240, 178));
  assert(!walkable(-1, 90));
  const occupied = new Set([positionKey(336, 178)]);
  assert.notDeepEqual(route(144, 178, 336, 178, occupied).at(-1), [336, 178]);
});
test("one owner DM per over-budget Taipei day, retry after failure", async () => {
  const sent = new Set(),
    calls = [];
  const send = async (m, msg, id) => {
    calls.push(id);
    return "";
  };
  const check = (day, bytes, fn = send) =>
    warnForDay(day, bytes, "100000000000000000", sent, fn);
  await check(100, dailyBudget);
  assert.equal(calls.length, 0);
  await assert.rejects(check(100, dailyBudget + 1, async () => "offline"));
  await check(100, dailyBudget + 1);
  await check(100, dailyBudget * 2);
  await check(101, dailyBudget * 2);
  assert.deepEqual(calls, ["ddstar-traffic-100", "ddstar-traffic-101"]);
});

test(
  "plaza disconnect snapshots only the last session at its final position",
  { timeout: 5000 },
  async (t) => {
    const { createServer } = await import("node:http");
    const { once } = await import("node:events");
    const { WebSocket } = await import("ws");
    const { mountPlaza } = await import("../server/plaza.js");
    const { emptyHouse } = await import("../shared/estate.js");
    const h = createServer(),
      departed = [],
      sockets = [];
    const house = emptyHouse();
    house.levels.hall = 9;
    mountPlaza(
      h,
      async () => ({ id: "one", name: "Wolf" }),
      null,
      async () => ({ house, inventory: { wear: { body: "female" } } }),
      async (_, player) => {
        departed.push(player);
      },
    );
    h.listen(0, "127.0.0.1");
    await once(h, "listening");
    t.after(() => {
      for (const ws of sockets) ws.terminate();
      h.close();
    });
    const host = "127.0.0.1:" + h.address().port;
    function wait(ws, type) {
      return new Promise((resolve) => {
        function cb(raw) {
          const msg = JSON.parse(raw);
          if (msg.type === type) {
            ws.off("message", cb);
            resolve(msg);
          }
        }
        ws.on("message", cb);
      });
    }
    async function open() {
      const ws = new WebSocket("ws://" + host + "/api/plaza", {
        origin: "http://" + host,
      });
      sockets.push(ws);
      await wait(ws, "welcome");
      ws.send(JSON.stringify({ type: "estate", action: "state" }));
      await wait(ws, "estate");
      return ws;
    }
    const a = await open(),
      b = await open();
    const here = wait(b, "here");
    a.close();
    await here;
    assert.equal(departed.length, 0);
    b.send(JSON.stringify({ type: "move", x: -80, y: -62 }));
    await wait(b, "move");
    b.close();
    await once(b, "close");
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(departed.length, 1);
    assert.equal(departed[0].y, -62);
    assert.equal(departed[0].wear.body, "female");
  },
);
