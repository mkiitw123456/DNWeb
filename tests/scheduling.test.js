import test from "node:test";
import assert from "node:assert/strict";
import {
  initialState,
  register,
  action,
  publicState,
  reset,
} from "../server/domain.js";
import { claimDeliveries } from "../server/deliveries.js";
import { splitGold } from "../shared/dividends.js";
import { resetRunPreview, dividendView, raidMessage, audit } from "../server/scheduling.js";
import {
  raidCalendarDays,
  searchRoster,
  taipeiDay,
  mine,
} from "../shared/scheduling.js";
process.env.INITIAL_ADMIN_PASSWORD = "scheduling-tests";
function fixture() {
  const s = initialState(),
    owner = s.users[0];
  reset(s);
  const a = register(s, { username: "WolfPlayer", password: "test" }),
    b = register(s, { username: "Other", password: "test" });
  for (const [u, name, professionId] of [
    [a, "完全不同的名字", s.professions[0].id],
    [a, "Archer", s.professions[1].id],
    [b, "別人的角色", s.professions[0].id],
  ])
    action(s, u, "character.save", { name, professionId, hp: 1, attack: 1 });
  for (const c of s.characters) action(s, c.ownerId === a.id ? a : b, "character.quickSave", {id:c.id,details:{raidOptIn:true}});
  const draft = {
    startsAt: new Date(Date.now() + 3600000).toISOString(),
    dungeonId: s.dungeons[0].id,
    slots: [s.characters[0].id, s.characters[2].id, ...Array(6).fill(null)],
  };
  return { s, owner, a, b, draft };
}
test("only owner delegates roles; delegates cannot change owner or other administrators credentials", () => {
  const { s, owner, a, b } = fixture();
  assert.throws(() => action(s, owner, "user.role", {id:a.id,admin:true}),{status:409});
  for (const member of [a,b]) action(s, owner, "account.review", {id:member.id,decision:"approve"});
  action(s, owner, "user.role", { id: a.id, admin: true });
  assert.equal(a.admin, true);
  assert.equal(publicState(s, a).canDelegate, false);
  for (const type of [
    "user.role",
    "maintenance.promoteOwner",
    "maintenance.cleanup",
  ])
    assert.throws(
      () => action(s, a, type, { id: b.id, admin: true, confirm: "MrAirWolf" }),
      { status: 403 },
    );
  assert.throws(
    () => action(s, a, "user.save", { ...owner, password: "hacked" }),
    { status: 403 },
  );
  assert.throws(
    () => action(s, a, "user.save", { ...b, admin: true, password: "" }),
    { status: 403 },
  );
  assert.throws(() =>
    action(s, owner, "user.role", { id: owner.id, admin: false }),
  );
  action(s, owner, "user.role", { id: a.id, admin: false });
  assert.equal(a.admin, false);
  owner.username = "RenamedOwner";
  assert.equal(publicState(s, owner).canDelegate, true);
});
test("eight slots validate members, duplicate owners, dates and revisions; management tools remain restricted", () => {
  const { s, owner, a, b, draft } = fixture();
  for (const type of [
    "raid.save",
    "raid.delete",
    "raidTemplate.save",
    "discordSettings.save",
    "delivery.retry",
  ])
    assert.throws(() => action(s, a, type, draft), { status: 403 });
  assert.throws(() => action(s, owner, "raid.save", { ...draft, slots: [] }));
  assert.throws(() =>
    action(s, owner, "raid.save", {
      ...draft,
      slots: [s.characters[0].id, s.characters[1].id, ...Array(6).fill(null)],
    }),
  );
  assert.throws(() =>
    action(s, owner, "raid.save", { ...draft, startsAt: "bad" }),
  );
  assert.throws(() =>
    action(s, owner, "raid.save", {
      ...draft,
      startsAt: new Date(Date.now() - 86400000).toISOString(),
    }),
  );
  action(s, owner, "raid.save", draft);
  const r = s.raids[0];
  assert.equal(r.slots.length, 8);
  assert.equal(publicState(s, a).raids.length, 1);
  assert.equal(publicState(s, a).roster.length, 0);
  assert.equal(publicState(s, owner).roster.length, 3);
  s.characters[0].note = "請開這隻補師";
  assert.equal(publicState(s, owner).roster.find(c => c.id === draft.slots[0]).note, "請開這隻補師");
  assert.equal(publicState(s, owner).raids[0].slots[0].note, "請開這隻補師");
  assert.equal(publicState(s, a).raids[0].slots[0].note, undefined);
  assert.equal(publicState(s, owner).characters.length, 0);
  assert.throws(
    () => action(s, owner, "raid.save", { ...draft, id: r.id, revision: 0 }),
    { status: 409 },
  );
  action(s, owner, "raid.save", { ...draft, id: r.id, revision: 1 });
  assert.equal(r.revision, 2);
  b.active = false;
  assert.throws(() =>
    action(s, owner, "raid.notify", { id: r.id, revision: r.revision }),
  );
  action(s, owner, "raid.delete", { id: r.id, revision: r.revision });
  assert.equal(s.raids.length, 0);
});
test("search matches any case-insensitive username or character fragment and applies profession filter", () => {
  const { s, a } = fixture();
  for (const q of ["W", "o", "l", "f", "wOlF"])
    assert.equal(
      searchRoster(s.characters, s.users, q, "").find((u) => u.id === a.id)
        .characters.length,
      2,
    );
  assert.equal(
    searchRoster(s.characters, s.users, "不同", "")[0].characters.length,
    1,
  );
  assert.equal(
    searchRoster(s.characters, s.users, "Wolf", s.professions[0].id)[0]
      .characters.length,
    1,
  );
  assert.equal(searchRoster(s.characters, s.users, "不存在", "").length, 0);
});
test("Taipei raid calendar handles month/year rollover and own participation", () => {
  assert.deepEqual(raidCalendarDays(Date.parse("2026-12-31T17:00:00Z")), [
    "2026-12-29", "2026-12-30", "2026-12-31",
    "2027-01-01",
    "2027-01-02",
    "2027-01-03",
    "2027-01-04",
    "2027-01-05",
    "2027-01-06",
    "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10",
  ]);
  assert.equal(taipeiDay(Date.parse("2026-11-10T16:01:00Z")), "2026-11-11");
  const { s, owner, a, draft } = fixture();
  action(s, owner, "raid.save", draft);
  assert.equal(mine(s.raids[0], a.id), true);
  assert.equal(mine(s.raids[0], owner.id), false);
});
test("Private preview has three lines and in-game character names and professions; public call retains emoji and tags", () => {
  const { s, owner, a, draft } = fixture();
  a.discordId = "123456789012345678";
  owner.discordId = "123456789012345679";
  s.professions[0].discordEmoji = "<:sword:123456789012345680>";
  action(s, owner, "raid.save", draft);
  const r = s.raids[0];
  r.startsAt = Date.parse("2026-11-10T12:30:00Z");
  a.nickname = "小狼";
  r.slots[1].professionId = "";
  const preview = raidMessage(s, r);
  assert.equal(preview.content, `時間：2026-11-10 20:30（台灣時間）\n副本：${r.dungeonName}\n團員：完全不同的名字（${s.professions[0].name}）、別人的角色（未設定職業）`);
  assert.deepEqual(preview.allowed_mentions, {parse: []});
  const message = raidMessage(s, r, true);
  assert.match(message.content, /<:sword:123456789012345680>/);
  assert.match(message.content, /8\. 待補/);
  assert.deepEqual(message.allowed_mentions, {
    parse: [],
    users: [a.discordId],
  });
});
test("a second preview of an unchanged raid skips previously notified members after partial delivery", () => {
  const { s, owner, a, b, draft } = fixture();
  a.discordId = "123456789012345678";
  action(s, owner, "raid.save", draft);
  const raid = s.raids[0];
  raid.previewReport = { revision: raid.revision, members: [
    { ownerId:a.id, reason:"" }, { ownerId:b.id, reason:"尚未綁定 Discord" },
  ] };
  action(s, owner, "raid.notify", { id:raid.id, revision:raid.revision });
  const recipients = s.deliveries.find(e => e.id === raid.notificationEventId).recipients;
  assert.deepEqual(recipients.map(m => m.ownerId), [a.id, b.id]);
  assert.deepEqual(recipients.map(m => m.alreadySent), [true, false]);
});
test("webhooks and emojis validate; secrets never appear in public state or logs", () => {
  const { s, owner, draft } = fixture();
  for (const url of [
    "https://evil.example/",
    "http://discord.com/api/webhooks/123/token",
    "https://discord.com@evil.example/api/webhooks/123/token",
  ])
    assert.throws(() =>
      action(s, owner, "discordSettings.save", { channel: "log", url }),
    );
  const url =
    "https://discord.com/api/webhooks/123456789012345678/secret-token";
  action(s, owner, "discordSettings.save", { channel: "log", url });
  audit(s, owner, "user.save", {
    username: "NewUser",
    password: "never-log-password",
  });
  const view = JSON.stringify(publicState(s, owner));
  assert.ok(!view.includes("secret-token"));
  assert.ok(!view.includes("never-log-password"));
  const p = s.professions[0];
  assert.throws(() =>
    action(s, owner, "profession.save", { ...p, discordEmoji: "@everyone" }),
  );
  action(s, owner, "profession.save", {
    ...p,
    discordEmoji: "<a:sword:123456789012345678>",
  });
  action(s, owner, "raid.save", draft);
  const r = s.raids[0];
  action(s, owner, "raid.notify", { id: r.id, revision: 1 });
  assert.throws(
    () => action(s, owner, "raid.notify", { id: r.id, revision: 1 }),
    { status: 409 },
  );
  assert.throws(
    () => action(s, owner, "raid.save", { ...draft, id: r.id, revision: 1 }),
    { status: 409 },
  );
});
test("a webhook claim interrupted by shutdown is visibly retryable after its lease ends", () => {
  const { s, owner } = fixture();
  const now = Date.now();
  audit(s, owner, "profile.nickname", {}, now);
  const event = s.deliveries[0];
  event.status = "sending";
  event.attemptAt = now;
  const visible = () =>
    publicState(s, owner).deliveries.find((e) => e.id === event.id);
  assert.equal(visible().retryable, false);
  assert.throws(() =>
    action(s, owner, "delivery.retry", { id: event.id }, now),
  );
  event.attemptAt = now - 61000;
  assert.equal(visible().retryable, true);
  action(s, owner, "delivery.retry", { id: event.id }, now);
  assert.equal(event.status, "pending");
});
test("templates preserve eight positions without date, remain admin-only, and never overwrite source raids", () => {
  const { s, owner, a, draft } = fixture();
  action(s, owner, "raid.save", draft);
  const r = s.raids[0];
  assert.throws(
    () =>
      action(s, a, "raidTemplate.save", {
        raidId: r.id,
        revision: 1,
        name: "Team",
      }),
    { status: 403 },
  );
  action(s, owner, "raidTemplate.save", {
    raidId: r.id,
    revision: 1,
    name: "Team",
  });
  const t = s.raidTemplates[0];
  assert.equal(t.startsAt, undefined);
  assert.equal(t.slots.length, 8);
  assert.deepEqual(t.slots, draft.slots);
  assert.equal(publicState(s, a).raidTemplates.length, 0);
  assert.throws(() =>
    action(s, owner, "raidTemplate.save", {
      raidId: r.id,
      revision: 1,
      name: "Team",
    }),
  );
  action(s, owner, "raid.save", {
    slots: t.slots,
    dungeonId: t.dungeonId,
    startsAt: new Date(Date.now() + 86400000).toISOString(),
  });
  assert.equal(s.raids.length, 2);
  assert.equal(s.raids[0].revision, 1);
  assert.notEqual(s.raids[0].id, s.raids[1].id);
  s.characters = s.characters.filter((c) => c.id !== t.slots[0]);
  assert.throws(() =>
    action(s, owner, "raid.save", {
      slots: t.slots,
      dungeonId: t.dungeonId,
      startsAt: draft.startsAt,
    }),
  );
  action(s, owner, "raidTemplate.delete", { id: t.id });
  assert.equal(s.raidTemplates.length, 0);
  assert.equal(s.raids.length, 2);
});

test("profession emoji paste trims surrounding spaces and newlines without accepting malformed codes", () => {
  const { s, owner } = fixture();
  const p = s.professions[0];
  action(s, owner, "profession.save", {
    ...p,
    discordEmoji: " \n<:Swordsman:1570037315982721054> \t",
  });
  assert.equal(p.discordEmoji, "<:Swordsman:1570037315982721054>");
  action(s, owner, "profession.save", { ...p, discordEmoji: "   " });
  assert.equal(p.discordEmoji, "");
  assert.throws(() =>
    action(s, owner, "profession.save", { ...p, discordEmoji: 123 }),
  );
  assert.throws(() =>
    action(s, owner, "profession.save", { ...p, discordEmoji: ":Swordsman:" }),
  );
});
test("short Discord emoji names resolve exact names, animated codes and whitespace", () => {
  const { s, owner } = fixture(),
    p = s.professions[0];
  s.discordEmojis = [
    { name: "Swordsman", id: "1570037315982721054", animated: false },
    { name: "Animated", id: "1570037315982721055", animated: true },
  ];
  action(s, owner, "profession.save", { ...p, discordEmoji: " :Swordsman: " });
  assert.equal(p.discordEmoji, "<:Swordsman:1570037315982721054>");
  action(s, owner, "profession.save", { ...p, discordEmoji: ":Animated:" });
  assert.equal(p.discordEmoji, "<a:Animated:1570037315982721055>");
  assert.throws(
    () =>
      action(s, owner, "profession.save", {
        ...p,
        discordEmoji: ":swordsman:",
      }),
    /找不到/,
  );
  s.discordEmojis.push({ ...s.discordEmojis[0], id: "1570037315982721056" });
  assert.throws(
    () =>
      action(s, owner, "profession.save", {
        ...p,
        discordEmoji: ":Swordsman:",
      }),
    /同名/,
  );
});

test("raid save and Discord notify recheck the selected dungeon in the scheduled week", () => {
  const { s, owner, draft } = fixture();
  const c = s.characters[0], dungeon = s.dungeons[0];
  // Hold the fixture within one weekly period, independent of the system clock.
  const start = Date.parse("2026-11-24T20:00:00+08:00");
  reset(s, start);
  draft.startsAt = new Date(start + 3600000).toISOString();
  action(s, owner, "raid.save", draft, start);
  const raid = s.raids[0];
  c.runs[dungeon.id] = dungeon.max;
  assert.throws(() => action(s, owner, "raid.save", draft, start), /場次已用完/);
  assert.throws(() => action(s, owner, "raid.notify", { id: raid.id, revision: raid.revision }, start), /已無可用副本場次/);
  assert.equal(s.deliveries.some(e => e.channel === "raid"), false);
  draft.startsAt = new Date(start + 7 * 86400000).toISOString();
  action(s, owner, "raid.save", draft, start);
  assert.equal(s.raids.length, 2);
  assert.equal(c.runs[dungeon.id], dungeon.max);
});

test("admins can save a settled roster without changing seats or charging another run", () => {
  const { s, owner, a, draft } = fixture();
  const now = Date.now();
  action(s, owner, "raid.save", { ...draft, startsAt: new Date(now).toISOString() }, now);
  const raid = s.raids[0];
  action(s, owner, "raid.settle", { id: raid.id, revision: raid.revision }, now);
  const before = structuredClone({ raids: s.raids, characters: s.characters });
  const payload = { raidId: raid.id, revision: raid.revision, name: "Final roster" };
  assert.throws(() => action(s, a, "raidTemplate.save", payload, now), { status: 403 });
  action(s, owner, "raidTemplate.save", payload, now);
  assert.deepEqual(s.raidTemplates[0].slots, draft.slots);
  assert.deepEqual({ raids: s.raids, characters: s.characters }, before);
});

test("raid settlement debits only final seats, validates the whole roster and rejects repeats", () => {
  const { s, owner, a, draft } = fixture();
  const now = Date.now();
  draft.startsAt = new Date(now).toISOString();
  action(s, owner, "raid.save", draft, now);
  const raid = s.raids[0], dungeon = s.dungeons[0];
  const payload = () => ({id:raid.id,revision:raid.revision});
  assert.throws(() => action(s,a,"raid.settle",payload(),now-1),/尚未到出團時間/);
  s.characters[2].runs[dungeon.id] = dungeon.max;
  assert.throws(() => action(s,owner,"raid.settle",payload(),now),{status:409});
  assert.equal(s.characters[0].runs[dungeon.id] || 0,0);
  action(s,owner,"raid.seat",{...payload(),index:1,characterId:null},now);
  action(s,owner,"raid.seat",{...payload(),index:0,characterId:s.characters[1].id},now);
  action(s,a,"raid.settle",payload(),now);
  assert.equal(raid.settledBy,a.id);
  assert.throws(() => action(s,owner,"raid.settle",payload(),now),{status:409});
  assert.throws(() => action(s,owner,"raid.seat",{...payload(),index:0,characterId:null},now),{status:409});
  assert.equal(s.characters[1].runs[dungeon.id],1);
  assert.equal(s.characters[0].runs[dungeon.id] || 0,0);
  assert.equal(s.characters[2].runs[dungeon.id],dungeon.max);
});

test("a single run is reserved across raids, released on cancellation, then completed on settlement", () => {
  const { s, owner, draft } = fixture();
  const at = Date.parse("2026-11-24T20:00:00+08:00");
  reset(s, at);
  const c = s.characters[0], dungeon = s.dungeons[0];
  dungeon.max = 1;
  draft.slots = [c.id, ...Array(7).fill(null)];
  draft.startsAt = new Date(at).toISOString();
  action(s, owner, "raid.save", draft, at);
  const first = s.raids[0];
  action(s, owner, "raid.save", {...draft, id:first.id, revision:first.revision}, at);
  const later = {...draft, startsAt:new Date(at+3600000).toISOString()};
  assert.throws(() => action(s, owner, "raid.save", later, at), /已排 .*20:00/);
  action(s, owner, "raid.save", {...later, slots:Array(8).fill(null)}, at);
  const second = s.raids[1];
  const pick = () => action(s, owner, "raid.seat", {id:second.id,revision:second.revision,index:0,characterId:c.id}, at);
  assert.throws(pick, /已排 .*20:00/);
  action(s, owner, "raid.delete", {id:first.id,revision:first.revision}, at);
  assert.equal(c.runs[dungeon.id] || 0, 0);
  pick();
  action(s, owner, "raid.settle", {id:second.id,revision:second.revision}, at+3600000);
  assert.equal(c.runs[dungeon.id], 1);
});

test("delayed raid can announce immediate entry without changing its scheduled time or counters", () => {
  const { s, owner, a, draft } = fixture();
  a.discordId = "123456789012345678";
  const start = Date.parse("2026-11-24T20:30:00+08:00"), delayed = start + 1800000;
  reset(s,start);
  action(s,owner,"raid.save",{...draft,startsAt:new Date(start).toISOString()},start);
  const r=s.raids[0], payload={id:r.id,revision:r.revision};
  assert.throws(()=>action(s,owner,"raid.notify",payload,delayed),/出團時間已過/);
  action(s,owner,"raid.notify",{...payload,joinNow:true},delayed);
  const event=s.deliveries.find(e=>e.id===r.notificationEventId);
  assert.match(event.message.content,/^直接進隊\n/);
  assert.doesNotMatch(event.message.content,/20:30|台灣時間|<t:/);
  assert.deepEqual(event.message.allowed_mentions.users,[a.discordId]);
  assert.equal(r.startsAt,start);
  assert.equal(s.characters[0].runs[draft.dungeonId] || 0,0);
});

test("retrying a raid creation after a lost reply does not reserve another run", () => {
  const { s, owner, draft } = fixture();
  const submissionId = crypto.randomUUID();
  const payload = { ...draft, submissionId };
  action(s, owner, "raid.save", payload);
  const first = structuredClone(s.raids[0]);
  action(s, owner, "raid.save", payload);
  assert.deepEqual(s.raids, [first]);
  assert.throws(() => action(s, owner, "raid.save", { ...payload, slots: Array(8).fill(null) }), { status: 409 });
});

test("guild arrangement is opt-in and applies to new seats, saved teams and direct requests", () => {
  const { s, owner, a, b, draft } = fixture();
  action(s, owner, "raid.save", draft);
  const raid = s.raids[0];
  const setOptIn = (c, enabled) => action(s,a,"character.quickSave",{id:c.id,details:{raidOptIn:enabled}});
  assert.throws(() => setOptIn(s.characters[2],false), {status:403});
  setOptIn(s.characters[0],false);
  a.raidOptIn = true; // A legacy account preference must not opt in a character.
  assert.deepEqual(publicState(s,owner).roster.filter(c=>c.ownerId===a.id).map(c=>c.id),[s.characters[1].id]);
  setOptIn(s.characters[1],false);
  assert.ok(publicState(s, owner).roster.every(c => c.ownerId !== a.id));
  assert.equal(publicState(s, a).raids[0].slots[0].characterId, draft.slots[0]);
  assert.throws(() => action(s, a, "raid.seat", {id:raid.id, revision:1, index:0, characterId:null}), {status:403});
  assert.throws(() => action(s, owner, "raid.save", draft), /公會安排/);
  assert.throws(() => action(s, owner, "raid.seat", {id:raid.id, revision:1, index:0, characterId:s.characters[1].id}), /公會安排/);
  action(s, owner, "raid.save", {...draft,id:raid.id,revision:1});
  action(s, owner, "character.quickSave", {id:s.characters[1].id, details:{raidOptIn:true}});
  assert.deepEqual(publicState(s, owner).roster.filter(c=>c.ownerId===a.id).map(c=>c.id),[s.characters[1].id]);
  assert.equal(s.characters[0].raidOptIn,false);
  action(s, owner, "raid.seat", {id:raid.id,revision:2,index:0,characterId:s.characters[1].id});
  assert.equal(raid.slots[0].characterId,s.characters[1].id);
});

test("guest seats are admin-managed, reusable across raids and exempt from run charges", () => {
  const {s, owner, a, draft} = fixture();
  const person = {name:"臨時補位", professionId:s.professions[0].id};
  assert.throws(() => action(s,a,"raid.guestAdd",person), {status:403});
  action(s,owner,"raid.guestAdd",person);
  assert.throws(() => action(s,owner,"raid.guestAdd",person));
  const [guest] = s.raidGuests;
  assert.deepEqual(publicState(s,a).raidGuests, []);
  const slots = [guest.id, ...Array(7).fill(null)];
  action(s,owner,"raid.save",{...draft, slots});
  action(s,owner,"raid.save",{...draft, slots:Array(8).fill(null)});
  const [first, second] = s.raids;
  action(s,owner,"raid.seat",{id:second.id,revision:second.revision,index:3,characterId:guest.id});
  assert.throws(() => action(s,owner,"raid.seat",{id:second.id,revision:second.revision,index:4,characterId:guest.id}));
  action(s,owner,"raid.notify",{id:second.id,revision:second.revision});
  assert.match(s.deliveries.at(-1).message.content,/臨時補位/);
  const runs = structuredClone(s.characters.map(c=>c.runs));
  first.startsAt = Date.now() - 1;
  action(s,owner,"raid.settle",{id:first.id,revision:first.revision});
  assert.ok(first.settledAt);
  assert.deepEqual(s.characters.map(c=>c.runs),runs);
});

test("admin account editor creates, updates and clears a member nickname", () => {
  const {s, owner, a} = fixture();
  const fields = {username:"GuestTest",password:"sample",nickname:" 團員甲 "};
  action(s,owner,"user.save",fields);
  const member = s.users.find(u => u.username === fields.username);
  assert.equal(member.nickname,"團員甲");
  const edit = {id:member.id,username:member.username};
  action(s,owner,"user.save",edit);
  assert.equal(member.nickname,"團員甲");
  assert.throws(() => action(s,a,"user.save",{...edit,nickname:"測試"}),{status:403});
  action(s,owner,"user.save",{...edit,nickname:"團員乙"});
  assert.equal(member.nickname,"團員乙");
  assert.throws(() => action(s,owner,"user.save",{...edit,nickname:"甲".repeat(31)}));
  action(s,owner,"user.save",{...edit,nickname:""});
  assert.equal(member.nickname,"");
});

test("settlement confirms the current used counts before charging the other seats", () => {
  const {s, owner, draft} = fixture();
  const now = Date.now(), dungeon = s.dungeons[0];
  dungeon.max = 3;
  draft.startsAt = new Date(now).toISOString();
  action(s,owner,"raid.save",draft,now);
  const raid = s.raids[0], payload = {id:raid.id, revision:raid.revision};
  const manual = s.characters[0], other = s.characters[2];
  manual.runs[dungeon.id] = 1;
  assert.throws(() => action(s,owner,"raid.settle",payload,now),
    e => e.raidSettlementReview?.[0]?.id === manual.id);
  manual.runs[dungeon.id] = 2;
  assert.throws(() => action(s,owner,"raid.settle",{...payload,skipUsed:{[manual.id]:1}},now),{status:409});
  assert.equal(other.runs[dungeon.id] || 0,0);
  action(s,owner,"raid.settle",{...payload,skipUsed:{[manual.id]:2}},now);
  assert.equal(manual.runs[dungeon.id],2);
  assert.equal(other.runs[dungeon.id],1);
  assert.ok(raid.settledAt);
});

test("dividends keep exact donation and round each eighth down to tens", () => {
  assert.deepEqual(splitGold(10000), {amount:10000, donation:500, share:1180, remainder:60});
  assert.deepEqual(splitGold(10001), {amount:10001, donation:500.05, share:1180, remainder:60.95});
  for (const invalid of [0, -1, 1.5, "20", 1e13, Infinity]) assert.equal(splitGold(invalid), null);
});

test("raid drops preserve participants, settle once and notify only the intended users", () => {
  const {s,owner,a,b,draft} = fixture();
  const now = Date.now();
  owner.discordId = "123456789012345678";
  a.discordId = "223456789012345678";
  action(s,owner,"raid.save",{...draft, startsAt:new Date(now).toISOString()},now);
  const raid = s.raids[0], base = {id:raid.id, revision:raid.revision};
  assert.throws(() => action(s,owner,"raid.settle",{...base,drops:[" "]},now));
  assert.ok(!raid.settledAt);
  action(s,owner,"raid.settle",{...base,drops:["盾 @everyone","盾"]},now);
  assert.throws(() => action(s,owner,"raid.settle",base,now));
  assert.equal(s.dividends.length,1);
  const group = s.dividends[0], [item, other] = group.items;
  assert.equal(dividendView(s.dividends,a).length,1);
  assert.equal(dividendView(s.dividends,{id:"stranger"}).length,0);
  assert.deepEqual(dividendView(s.dividends,owner)[0].members,["完全不同的名字","別人的角色"]);
  s.raids = [];
  const sale = {id:group.id,itemId:item.id,amount:10000};
  assert.throws(() => action(s,b,"dividend.sell",sale,now),{status:403});
  assert.throws(() => action(s,owner,"dividend.sell",{...sale,amount:0},now));
  action(s,owner,"dividend.sell",sale,now);
  assert.equal(item.sale.share,1180);
  assert.equal(other.sale,undefined);
  assert.throws(() => action(s,owner,"dividend.sell",sale,now),{status:409});
  s.discordWebhooks.raid = "";
  assert.deepEqual(claimDeliveries(s,[item.eventId]),[]);
  assert.equal(item.status,"unconfigured");
  s.discordWebhooks.raid = "https://example.invalid/raid";
  action(s,owner,"dividend.retry",sale,now);
  const [job] = claimDeliveries(s,[item.eventId]);
  assert.equal(job.url,s.discordWebhooks.raid);
  assert.deepEqual(job.message.allowed_mentions,{parse:[],users:[owner.discordId,a.discordId]});
  assert.match(job.message.content,/別人的角色/);
  assert.match(job.message.content,/1,180/);
  assert.throws(() => action(s,owner,"dividend.retry",sale,now),{status:409});
  assert.equal(item.sale.amount,10000);
});

test("resetting one dungeon covers unlisted characters and preserves bookings and settled history", () => {
  const {s,owner,a,draft} = fixture();
  const now = Date.now(), id = draft.dungeonId;
  s.dungeons[0].max = 5;
  for (const c of s.characters) c.runs = {[id]:1, other:2};
  s.characters[1].raidOptIn = false;
  action(s,owner,"raid.save",{...draft,startsAt:new Date(now).toISOString()},now);
  const raid = s.raids[0];
  const finished = {...structuredClone(raid), id:"done",settledAt:now};
  s.raids.push(finished);
  const history = structuredClone(finished);
  const preview = resetRunPreview(s,id,now);
  assert.equal(preview.count,3);
  const payload = {id,stamp:preview.stamp};
  assert.throws(()=>action(s,a,"dungeon.resetRuns",payload,now),{status:403});
  s.characters[1].runs[id]++;
  assert.throws(()=>action(s,owner,"dungeon.resetRuns",payload,now),{status:409});
  assert.equal(s.dungeons[0].runsResetAt,undefined);
  action(s,owner,"dungeon.resetRuns",{id,stamp:resetRunPreview(s,id,now).stamp},now);
  assert.equal(s.dungeons[0].runsResetAt,now);
  assert.equal(s.dungeons[1].runsResetAt,undefined);
  assert.ok(s.characters.every(c => c.runs[id]===0 && c.runs.other===2));
  assert.deepEqual(finished,history);
  assert.equal(raid.slots[0].characterId,draft.slots[0]);
  assert.equal(raid.slots[0].usedAtBooking,0);
  s.characters[0].runs[id] = 1;
  assert.throws(()=>action(s,owner,"raid.settle",{id:raid.id,revision:raid.revision},now),
    e=>e.raidSettlementReview?.[0].used === 1);
});

function recruit() {
  const {s,owner,a,b,draft} = fixture();
  const leader = s.characters[0];
  leader.professionId = "paladin";
  leader.raidOptIn = false;
  const payload = {...draft, slots:[leader.id,...Array(7).fill(null)]};
  action(s,a,"raid.save",payload);
  const raid = s.raids[0];
  function join(user,characterId) {
    action(s,user,"raid.seat",{id:raid.id,index:1,revision:1,startsAt:raid.startsAt,
      dungeonId:raid.dungeonId,selfService:true,characterId});
  }
  return {s,owner,a,b,raid,join,payload};
}
test("member creation is paladin only, self only, cannot edit another seat or join twice",()=>{
  const {s,a,b,raid,join,payload}=recruit();
  assert.throws(()=>action(s,b,"raid.save",payload),{status:403});
  assert.throws(()=>action(s,a,"raid.save",{...payload,slots:[s.characters[1].id,...Array(7).fill(null)]}),{status:403});
  assert.throws(()=>join(b,s.characters[1].id),{status:403});
  assert.throws(()=>join(a,s.characters[1].id),{status:409});
  join(b,s.characters[2].id);
  const leave={id:raid.id,index:1,revision:2,startsAt:raid.startsAt,dungeonId:raid.dungeonId,selfService:true,characterId:null};
  assert.throws(()=>action(s,a,"raid.seat",leave),{status:403});
  action(s,b,"raid.seat",leave);
  assert.equal(raid.slots[1],null);
});
test("same snapshot joins fill separate seats, last seat cannot be stolen",()=>{
  const {s,b,raid,join}=recruit();
  join(b,s.characters[2].id);
  for(let i=2;i<=8;i++){
    const u={...b,id:"user"+i};
    s.users.push(u);
    s.characters.push({...s.characters[2],ownerId:u.id,id:"hero"+i,professionId:i===2?"priest":"hunter"});
    if(i===8) assert.throws(()=>join(u,"hero8"),/已滿/);
    else join(u,"hero"+i);
  }
  assert.equal(raid.slots[1].ownerId,b.id);
  assert.equal(new Set(raid.slots.map(x=>x.ownerId)).size,8);
  assert.equal(raid.slots[7].characterId,"hero7");
});
test("fourth full L blocked on join, admin assignment, full roster save and later gear changes",()=>{
  const {s,b,owner,raid,join,payload}=recruit();
  const gear={equipment:"L",weapon:"L",accessory:"L"};
  s.characters[0].gear=gear;
  for(let i=1;i<=3;i++){
    const u={...b,id:"user"+i};
    s.users.push(u);
    s.characters.push({...s.characters[2],ownerId:u.id,id:"hero"+i,gear,professionId:i===1?"priest":"hunter"});
    if(i!==3) join(u,"hero"+i);
    else {
      assert.throws(()=>join(u,"hero3"),/全身 L/);
      assert.throws(()=>action(s,owner,"raid.seat",{id:raid.id,index:3,revision:3,characterId:"hero3"}),/全身 L/);
      assert.throws(()=>action(s,owner,"raid.save",{...payload,id:raid.id,revision:3,
        slots:[payload.slots[0],"hero1","hero2","hero3",null,null,null,null]}),/全身 L/);
      s.characters.at(-1).gear={...gear,weapon:"S"};
      join(u,"hero3");
      assert.throws(()=>action(s,u,"character.quickSave",{id:"hero3",gear:{weapon:"L"}}),/全身 L/);
    }
  }
});

test("raid notes are public, admin-only and do not change roster revision or invites", () => {
  const {s,owner,a,draft} = fixture();
  action(s,owner,"raid.save",draft);
  const r=s.raids[0], revision=r.revision;
  const note={id:r.id,previous:"",note:"分隊\n準時出發"};
  assert.throws(()=>action(s,a,"raid.note",note),{status:403});
  action(s,owner,"raid.note",note);
  assert.equal(publicState(s,a).raids[0].note,note.note);
  assert.equal(r.revision,revision);
  assert.throws(()=>action(s,owner,"raid.note",note),{status:409});
  action(s,a,"raid.save",{...draft,id:r.id,revision,note:"override"});
  assert.equal(r.note,note.note);
  action(s,owner,"raid.note",{id:r.id,previous:note.note,note:""});
  assert.equal(r.note,"");
});

test("receipts are per item and seat, reject stale changes and send only TIP", () => {
  const {s,owner,a,draft} = fixture(), now=Date.now();
  action(s,owner,"raid.save",{...draft,startsAt:new Date(now).toISOString()},now);
  const {id,revision}=s.raids[0];
  action(s,owner,"raid.settle",{id,revision,drops:["盾","長劍"]},now);
  const itemId=s.dividends[0].items[0].id;
  const payload={id,itemId,index:0,previous:null,received:true};
  assert.throws(()=>action(s,owner,"dividend.receive",payload,now));
  action(s,owner,"dividend.sell",{id,itemId,amount:10000},now);
  assert.throws(()=>action(s,a,"dividend.receive",payload,now),{status:403});
  const count=s.deliveries.length;
  action(s,owner,"dividend.receive",payload,now);
  audit(s,owner,"dividend.receive",payload,now);
  assert.deepEqual(s.deliveries.slice(count).map(e=>e.channel),["important"]);
  assert.match(s.deliveries.at(-1).message.content,/完全不同的名字/);
  const view=()=>dividendView(s.dividends,a)[0].items;
  assert.deepEqual(view()[0].received,[now,null]);
  assert.equal(view()[1].received,undefined);
  assert.throws(()=>action(s,owner,"dividend.receive",payload,now),{status:409});
  action(s,owner,"dividend.receive",{...payload,previous:now,received:false},now);
  assert.deepEqual(view()[0].received,[null,null]);
});
