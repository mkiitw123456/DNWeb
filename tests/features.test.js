import { test } from "node:test";
import assert from "node:assert/strict";
import { action, initialState, publicState, reset } from "../server/domain.js";
import { isRelated } from "../src/filters.js";
process.env.INITIAL_ADMIN_PASSWORD = "feature-test";
test("legacy state migration and profession CRUD preserve characters and enforce admin access", () => {
  const s = initialState(),
    admin = s.users[0];
  delete s.professions;
  delete s.professionIconsMigrated;
  reset(s);
  assert.equal(s.professions.length, 12);
  action(s, admin, "user.save", { username: "Member", password: "test" });
  const member = s.users[1];
  assert.throws(
    () =>
      action(s, member, "profession.save", {
        name: "戰士",
        icon: "/icons/Swordsman.png",
      }),
    { status: 403 },
  );
  assert.throws(() =>
    action(s, admin, "profession.save", {
      name: "戰士",
      icon: "https://untrusted.example/icon.png",
    }),
  );
  action(s, admin, "profession.save", {
    name: "戰士",
    icon: "/icons/Swordsman.png",
  });
  const profession = s.professions.at(-1);
  assert.equal(profession.icon, "/icons/Swordsman.png");
  assert.throws(() =>
    action(s, admin, "profession.save", {
      name: "戰士",
      icon: "/icons/Swordsman.png",
    }),
  );
  action(s, member, "character.save", {
    name: "角色",
    hp: 50,
    fatigue: 700,
    attack: 60,
    professionId: profession.id,
  });
  const c = s.characters[0];
  assert.equal(c.professionId, profession.id);
  assert.throws(() =>
    action(s, member, "character.save", { ...c, professionId: "missing" }),
  );
  action(s, admin, "profession.save", {
    ...profession,
    name: "劍士",
    icon: "/icons/Mercenary.png",
  });
  const view = publicState(s, member);
  assert.equal(
    view.professions.find((p) => p.id === c.professionId).icon,
    "/icons/Mercenary.png",
  );
  assert.throws(
    () => action(s, member, "profession.delete", { id: profession.id }),
    { status: 403 },
  );
  action(s, admin, "profession.delete", { id: profession.id });
  assert.equal(s.characters[0].professionId, "");
  assert.equal(s.characters[0].hp, undefined);
  assert.equal(s.characters[0].attack, undefined);
  assert.equal(s.characters.length, 1);
});
test("gear supports legacy characters, partial edits, clear and owner permissions", () => {
  const s = initialState(),
    admin = s.users[0];
  action(s, admin, "user.save", { username: "Member", password: "test" });
  const member = s.users[1];
  action(s, member, "character.save", { name: "舊角色" });
  const c = s.characters[0];
  delete c.gear;
  Object.assign(c, { hp: 250, attack: 111 });
  const legacy = publicState(s, member).characters[0];
  assert.deepEqual(legacy.gear, {
    equipment: null,
    weapon: null,
    accessory: null,
  });
  assert.equal(legacy.hp, undefined);
  assert.equal(legacy.attack, undefined);
  const update = (slot, grade, who = member) =>
    action(s, who, "character.gear", { id: c.id, slot, grade });
  update("weapon", "L");
  action(s, member, "character.save", {
    id: c.id,
    name: "新名稱",
    gear: { equipment: "A" },
  });
  update("accessory", "S", admin);
  assert.deepEqual(c.gear, { equipment: "A", weapon: "L", accessory: "S" });
  action(s, member, "character.save", { id: c.id, name: "新名稱", hp: 2000 });
  assert.equal(c.hp, 250);
  assert.equal(c.gear.weapon, "L");
  assert.throws(() => update("weapon", "A", { id: "stranger" }), {
    status: 403,
  });
  for (const [slot, grade] of [
    ["armor", "A"],
    ["weapon", "B"],
    ["__proto__", "L"],
    ["accessory", ""],
    ["weapon", undefined],
  ])
    assert.throws(() => update(slot, grade), { status: 400 });
  assert.throws(
    () =>
      action(s, admin, "character.save", {
        id: c.id,
        name: c.name,
        gear: { weapon: "A", accessory: "SS" },
      }),
    { status: 400 },
  );
  assert.deepEqual(c.gear, { equipment: "A", weapon: "L", accessory: "S" });
  update("weapon", null);
  assert.equal(c.gear.weapon, null);
});
test("batched gear updates validate the whole patch and only change requested slots", () => {
  const s = initialState(),
    admin = s.users[0];
  action(s, admin, "character.save", {
    name: "旅行者",
    gear: { accessory: "S" },
  });
  const c = s.characters[0];
  const update = (payload, who = admin) =>
    action(s, who, "character.gear", { id: c.id, ...payload });
  assert.throws(
    () => update({ gear: { equipment: "L" } }, { id: "another-owner" }),
    { status: 403 },
  );
  assert.deepEqual(update({ gear: { equipment: "A", weapon: "S" } }), {
    id: c.id,
    gear: { equipment: "A", weapon: "S", accessory: "S" },
  });
  for (const payload of [
    { gear: {} },
    { gear: null },
    { gear: "weapon" },
    { gear: ["L"] },
    { gear: { weapon: "L", accessory: "X" } },
    { gear: { armor: "L" } },
    { gear: { weapon: "L" }, slot: "weapon" },
    { gear: { weapon: "L" }, grade: "A" },
  ])
    assert.throws(() => update(payload), { status: 400 });
  assert.deepEqual(c.gear, { equipment: "A", weapon: "S", accessory: "S" });
  update({ gear: { weapon: null } });
  assert.deepEqual(c.gear, { equipment: "A", weapon: null, accessory: "S" });
});
test("quick character patches enforce ownership, validate all fields before commit and retain unrelated values", () => {
  const s = initialState();
  const admin = s.users[0];
  s.dungeons = [
    { id: "d", name: "副本", max: 2 },
    { id: "d2", name: "巢穴", max: 5 },
  ];
  s.quantityTypes = [{ id: "q", name: "票券" }];
  action(s, admin, "character.save", {
    name: "測試",
    gear: { accessory: "S" },
  });
  const c = s.characters[0];
  const save = (patch, user = admin) =>
    action(s, user, "character.quickSave", { id: c.id, ...patch });
  assert.throws(() => save({ runs: { d: 1 } }, { id: "stranger" }), {
    status: 403,
  });
  assert.equal(save({details:{note:"先打海龍"}}).note, "先打海龍");
  assert.equal(save({details:{note:""}}).note, "");
  save({ runs: { d2: "complete" }, quantities: { q: 3 } });
  for (const patch of [
    {},
    { details: { note: "字".repeat(501) } },
    { details: { note: 0 } },
    { runs: [] },
    { gear: {} },
    { quantities: null },
    { gear: { weapon: "S" }, runs: { d: 3 } },
    { runs: { d: 1 }, quantities: { q: -1 } },
    { runs: { missing: 1 } },
    { runs: { d: "2" } },
    { gear: { weapon: "L" }, hp: 1 },
  ])
    assert.throws(() => save(patch), { status: 400 });
  assert.throws(() => save({ quantities: { absent: 2 } }), { status: 404 });
  const changed = save({
    runs: { d: "complete" },
    quantities: { q: 0 },
    gear: { equipment: "A" },
  });
  assert.deepEqual(changed.runs, { d2: 5, d: 2 });
  assert.deepEqual(changed.quantities, { q: 0 });
  assert.deepEqual(changed.gear, {
    equipment: "A",
    weapon: null,
    accessory: "S",
  });
});
test("cost notes survive sale, edit, claiming and history; old records remain compatible", () => {
  const s = initialState(),
    u = s.users[0];
  action(s, u, "listing.save", {
    name: "道具",
    price: 1000,
    cost: 100,
    costNote: "  封印費\n材料費  ",
    taxed: true,
    participants: [u.id],
  });
  const listing = s.listings[0];
  assert.equal(listing.costNote, "封印費\n材料費");
  action(s, u, "listing.save", { ...listing, costNote: "" });
  assert.equal(listing.costNote, "");
  action(s, u, "listing.save", { ...listing, costNote: "手續費" });
  const settlementId = action(s, u, "listing.sell", { id: listing.id });
  const settlement = s.settlements[0];
  assert.equal(settlement.costNote, "手續費");
  assert.ok(settlement.completedAt);
  action(s, u, "settlement.claim", {
    id: settlementId,
    userId: u.id,
    claimed: false,
  });
  action(s, u, "settlement.edit", {
    id: settlementId,
    name: "道具",
    price: 1000,
    cost: 100,
    costNote: "補充：封印費",
    taxed: true,
  });
  action(s, u, "settlement.claim", { id: settlementId, userId: u.id });
  assert.ok(settlement.completedAt);
  assert.equal(settlement.costNote, "補充：封印費");
  assert.throws(() =>
    action(s, u, "listing.save", {
      name: "bad",
      price: 100,
      cost: 1,
      taxed: true,
      participants: [u.id],
      costNote: "x".repeat(301),
    }),
  );
  action(s, u, "listing.save", {
    name: "舊格式",
    price: 10,
    cost: 0,
    taxed: false,
    participants: [u.id],
  });
  assert.equal(s.listings[1].costNote, "");
});
test("related filters include creator or participant, including archived settlements", () => {
  assert.equal(
    isRelated({ ownerId: "me", participants: ["other"] }, "me"),
    true,
  );
  assert.equal(
    isRelated({ ownerId: "other", participants: ["me"] }, "me"),
    true,
  );
  assert.equal(
    isRelated(
      { ownerId: "other", payouts: [{ userId: "me" }], completedAt: 1 },
      "me",
    ),
    true,
  );
  assert.equal(
    isRelated({ ownerId: "other", payouts: [{ userId: "other" }] }, "me"),
    false,
  );
});

test("existing guilds gain both Kali professions once and members can create or switch characters", () => {
  const s = initialState();
  const admin = s.users[0];
  s.professions = s.professions.filter(p => !["dancer","screamer"].includes(p.id));
  delete s.kaliProfessionsAdded;
  const originals = structuredClone(s.professions);
  reset(s);
  reset(s);
  assert.deepEqual(s.professions.slice(0,10), originals);
  assert.equal(s.professions.length, 12);
  action(s,admin,"user.save",{username:"KaliTest",password:"test"});
  const member = s.users[1];
  for (const [name,job] of [["物卡","Dancer"],["魔卡","Screamer"]]) {
    const profession = publicState(s,member).professions.find(p => p.name === name);
    assert.equal(profession.icon,"/icons/"+job+".png");
    assert.ok(profession.discordEmoji.startsWith("<:"+job+":"));
    action(s,member,"character.save",{name,professionId:profession.id});
  }
  const [first,second] = publicState(s,member).characters;
  assert.deepEqual([first.professionId,second.professionId],["dancer","screamer"]);
  action(s,member,"character.save",{id:first.id,name:first.name,professionId:second.professionId});
  reset(s);
  assert.equal(publicState(s,member).characters.find(c=>c.id===first.id).professionId,"screamer");
  action(s,admin,"profession.delete",{id:"dancer"});
  reset(s);
  assert.ok(!s.professions.some(p => p.id==="dancer"));
});
