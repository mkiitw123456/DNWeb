import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { estateTxn } from "../server/estate.js";
import {
  catalog,
  expansion,
  product,
  emptyHouse,
  validSpot,
  crops,
  canWalk,
} from "../shared/estate.js";

function fixture(balance = 500) {
  const docs = new Map(
    ["a", "b"].map((memberId) => [
      "member_" + memberId,
      { memberId, total: balance, count: 15, starDust: 100 },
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
      {
        room: "hall",
        nonce: randomUUID(),
        version: 0,
        quotedPrice: product(
          docs.get("estate_home") || emptyHouse(),
          p.room || "hall",
          p.sku,
        )?.price,
        ...p,
      },
      10000 + time,
    );
  return { docs, send };
}
test("crowdfunding never overdrafts or duplicates an asset, public items are movable by all", async () => {
  const { send, docs } = fixture();
  const pledge = { action: "donate", sku: "table", amount: 15 };
  await send("a", pledge);
  await assert.rejects(send("a", pledge), { status: 409 });
  await assert.rejects(send("b", { ...pledge, version: 1, amount: 226 }));
  const v = await send("b", { ...pledge, version: 1, amount: 225 });
  const obj = v.house.items.at(-1);
  assert.equal(obj.owner, null);
  assert.equal(docs.get("member_a").total, 485);
  assert.equal(v.total, 275);
  assert.equal(v.house.funds.table, undefined);
  const move = { action: "place", id: obj.id, x: 176, y: 182, version: 2 };
  await send("a", move);
  await assert.rejects(send("b", move), { status: 409 });
  await send("b", { action: "pack", id: obj.id, version: 3 });
  assert.equal(docs.get("estate_home").items.at(-1).room, null);
});
test("personal wardrobe, private furnishings, expansion and insufficient balance", async () => {
  const { send, docs } = fixture(1000);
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
  assert.equal(docs.get("member_a").total, 100);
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

test("ten levels keep previous tiles and permit placement across negative coordinates", async () => {
  const { docs, send } = fixture();
  docs.get("member_a").total = 50000;
  for (let version = 0; version < 9; version++) {
    const { house } = await send("a", {
      action: "buy",
      sku: "expand-hall",
      version,
    });
    assert.equal(house.levels.hall, version + 1);
    assert(validSpot(house, "hall", "new", 80, 110));
    if (version === 8) assert(validSpot(house, "hall", "new", -176, -82));
  }
  await assert.rejects(
    send("a", { action: "buy", sku: "expand-hall", version: 9 }),
  );
});
test("body changes are free and halo survives equipping a hat alongside new slots", async () => {
  const { docs, send } = fixture(2000);
  docs.set("estate_bag_a", {
    wear: { hat: "halo" },
    owned: ["halo"],
    version: 0,
  });
  const body = await send("a", { action: "body", body: "female" });
  assert.equal(body.total, 2000);
  let v = body;
  for (const sku of ["bow", "hood", "pants0", "boots1", "gloves3"])
    v = await send("a", { action: "buy", sku, version: v.inventory.version });
  assert.deepEqual(v.inventory.wear, {
    body: "female",
    hat: "bow",
    accessory: "halo",
    outfit: "hood",
    pants: "pants0",
    boots: "boots1",
    gloves: "gloves3",
  });
  await assert.rejects(
    send("a", { action: "body", body: "unknown", version: 6 }),
  );
});

test("estate prices start at three check-ins and reject stale quotes without charging", async () => {
  assert(
    [...catalog.map((i) => i.price), ...expansion].every(
      (n) => Number.isSafeInteger(n) && n >= 180,
    ),
  );
  const { send, docs } = fixture(180);
  await assert.rejects(
    send("a", { action: "buy", sku: "chair", quotedPrice: 20 }),
    { status: 409 },
  );
  assert.equal(docs.get("member_a").total, 180);
  assert.equal((await send("a", { action: "buy", sku: "chair" })).total, 0);
  docs.get("member_b").total = 179;
  await assert.rejects(
    send("b", { action: "buy", sku: "chair", version: 1 }),
    /星星不足/,
  );
});
