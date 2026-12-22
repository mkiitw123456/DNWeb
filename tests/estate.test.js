import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { estateTxn } from "../server/estate.js";
import {
  catalog,
  emptyHouse,
  validSpot,
  crops,
  canWalk,
} from "../shared/estate.js";

function fixture() {
  const docs = new Map(
    ["a", "b"].map((memberId) => [
      "member_" + memberId,
      { memberId, total: 500, count: 15, starDust: 100 },
    ]),
  );
  const send = (id, p, time = 0) =>
    estateTxn(
      {
        get: async (key) => structuredClone(docs.get(key)),
        set: (key, value) => docs.set(key, structuredClone(value)),
        estateMembers: async () => ["a", "b", "offline"],
      },
      { id, username: id, admin: id === "admin" },
      { room: "hall", nonce: randomUUID(), version: 0, ...p },
      10000 + time,
    );
  return { docs, send };
}
test("crowdfunding never overdrafts or duplicates an asset, public items are movable by all", async () => {
  const { send, docs } = fixture();
  const pledge = { action: "donate", sku: "table", amount: 15 };
  await send("a", pledge);
  await assert.rejects(send("a", pledge), { status: 409 });
  await assert.rejects(send("b", { ...pledge, version: 1, amount: 21 }));
  const v = await send("b", { ...pledge, version: 1, amount: 20 });
  const obj = v.house.items.at(-1);
  assert.equal(obj.owner, null);
  assert.equal(docs.get("member_a").total, 485);
  assert.equal(v.total, 480);
  assert.equal(v.house.funds.table, undefined);
  const move = { action: "place", id: obj.id, x: 176, y: 182, version: 2 };
  await send("a", move);
  await assert.rejects(send("b", move), { status: 409 });
  await send("b", { action: "pack", id: obj.id, version: 3 });
  assert.equal(docs.get("estate_home").items.at(-1).room, null);
});
test("personal wardrobe, private furnishings, expansion and insufficient balance", async () => {
  const { send, docs } = fixture();
  const own = await send("a", { action: "buy", sku: "rabbit" });
  assert.equal(own.inventory.wear.hat, "rabbit");
  await assert.rejects(send("b", { action: "equip", sku: "rabbit" }));
  await assert.rejects(send("a", { action: "buy", sku: "rabbit", version: 1 }));
  const buy = await send("a", { action: "buy", sku: "chair" });
  const id = buy.house.items.at(-1).id;
  await assert.rejects(
    send("b", { action: "place", id, x: 176, y: 182, version: 1 }),
    { status: 403 },
  );
  await assert.rejects(
    send("a", { action: "place", id, x: 144, y: 134, version: 1 }),
  );
  const ex = await send("a", { action: "buy", sku: "expand-hall", version: 1 });
  assert.equal(ex.house.levels.hall, 1);
  assert(validSpot(ex.house, "hall", id, 80, 110));
  await assert.rejects(
    send("a", { action: "buy", sku: "expand-hall", version: 2 }),
    /星星不足/,
  );
  assert.equal(docs.get("member_a").total, 235);
  assert.equal(docs.get("member_a").starDust, 100);
});
test("only mature crops pay, offline members credited once, retry cannot double-pay", async () => {
  for (const crop of crops) {
    const { docs, send } = fixture();
    const command = {
      room: "garden",
      id: "first-field",
      action: "plant",
      crop: crop.id,
    };
    await send("a", command);
    const harvest = { ...command, action: "harvest", version: 1 };
    await assert.rejects(send("b", harvest), /成長/);
    await assert.rejects(send("a", { ...harvest, action: "pack" }));
    const now = crop.hours * 3600000;
    const v = await send("b", harvest, now);
    await assert.rejects(send("a", harvest, now), { status: 409 });
    assert.equal(v.total, 500 + crop.reward);
    assert.equal(docs.get("member_a").count, 15);
    assert.equal(docs.get("member_offline").total, crop.reward);
    assert.equal(
      [...docs.keys()].filter((k) => k.startsWith("records/ledger/")).length,
      3,
    );
  }
});
test("catalog and starter furniture have unique keys and keep the entrance open", () => {
  assert.equal(new Set(catalog.map((p) => p.id)).size, catalog.length);
  const h = emptyHouse();
  for (const p of h.items) assert(validSpot(h, p.room, p.id, p.x, p.y), p.id);
  for (const room of Object.keys(h.levels)) assert(canWalk(h, room, 240, 194));
});
