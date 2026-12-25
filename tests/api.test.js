import { WebSocket } from "ws";
import { once } from "node:events";
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { initialState, register } from "../server/domain.js";
import { periods, raidWeekStart } from "../shared/scheduling.js";
import { randomUUID, createHmac } from "node:crypto";
import { mkdtemp, rm, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
let child, folder, adminCookie, memberCookie;
const url = "http://127.0.0.1:5174/api/app";
async function call(type, payload, cookie) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify({ type, payload }),
  });
  return {
    status: response.status,
    data: await response.json(),
    cookie: response.headers.get("set-cookie")?.split(";")[0],
    setCookie: response.headers.get("set-cookie"),
  };
}
before(async () => {
  folder = await mkdtemp(join(tmpdir(), "dnweb-test-"));
  process.env.INITIAL_ADMIN_PASSWORD = "test-password";
  process.env.INITIAL_ADMIN_DISCORD_ID = "810000000000000000";
  const seed=initialState();
  const legacy=register(seed,{username:"LegacyMember",password:"legacy-password"});
  legacy.discordId="810000000000000024";
  await writeFile(join(folder,"state.json"),JSON.stringify(seed));
  child = spawn(process.execPath, ["--import","./tests/fixtures/vip-discord.mjs","server/dev.js"], {
    env: {
      ...process.env,
      PORT: "5174", TEST_DISCORD_INBOX:join(folder,"dm.txt"),
      LOCAL_DATA_DIR: folder,
      DOTENV_CONFIG_PATH:join(folder,"unused"), DISCORD_GUILD_ID:"810000000000000000", DISCORD_BOT_TOKEN:"test", INITIAL_ADMIN_DISCORD_ID:"810000000000000000",
      INITIAL_ADMIN_PASSWORD: "test-password",
      SESSION_SECRET: "isolated-test-secret",
      DDSTAR_DATABASE_URL: "",
      FIREBASE_SERVICE_ACCOUNT_JSON: "",
      DISCORD_WEBHOOK_URL: "",
    },
    stdio: "pipe",
  });
  let ready = false;
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(url);
      ready = true;
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  assert.ok(ready, "test server started");
});

let fixtureId = 1;
async function approved(payload) {
  const signup = await call("register",{...payload,discordName:payload.username});
  assert.equal(signup.status,202);
  const list = await call("state",{},adminCookie);
  const applicant = list.data.users.find(u=>u.username===payload.username && u.review==="pending");
  const discordId = String(810000000000000000n+BigInt(fixtureId++));
  assert.equal((await call("account.review",{id:applicant.id,decision:"approve",discordId},adminCookie)).status,200);
  return call("login",payload);
}
test("signup waits for manual review; approved non-VIPs receive their own characters and restricted raid access",async()=>{
  const login=await call("login",{username:"MrAirWolf",password:"test-password"});
  adminCookie=login.cookie;
  const payload={username:"NewMember",password:" password with spaces "};
  assert.equal((await call("register",payload)).status,400);
  const registration=await call("register",{...payload,discordName:"Discord Wolf",admin:true});
  assert.equal(registration.status,202);
  assert.equal(registration.cookie,undefined);
  assert.deepEqual(registration.data,{review:"pending"});
  assert.equal((await fetch(url)).status,401);
  assert.equal((await call("login",payload)).status,403);
  assert.equal((await call("register",{...payload,discordName:"Other"})).status,409);
  const list=(await call("state",{},adminCookie)).data;
  const applicant=list.users.find(u=>u.username===payload.username);
  assert.equal(applicant.active,false);
  const state=JSON.parse(await readFile(join(folder,"state.json"),"utf8"));
  const queue = await call("accountReviews.state",{},adminCookie);
  assert.equal(queue.status,200);
  assert.equal(queue.data.pending.find(u=>u.id===applicant.id).discordName,"Discord Wolf");
  assert.ok(queue.data.pending.every(u=>!("password" in u)));
  const notice=state.deliveries.find(e=>e.channel==="important" && e.message.content.includes("Discord Wolf"));
  assert.deepEqual(notice.message.allowed_mentions.users,["810000000000000000"]);
  assert.equal((await call("account.review",{id:applicant.id,decision:"approve"},adminCookie)).status,200);
  assert.ok(!(await call("accountReviews.state",{},adminCookie)).data.pending.some(u=>u.id===applicant.id));
  const member=await call("login",payload);
  assert.equal((await call("accountReviews.state",{},member.cookie)).status,403);
  assert.equal(member.data.raidOnly,true);
  assert.equal(member.data.activity,undefined);
  assert.equal(member.data.me.admin,false);
  assert.equal((await call("guildPanel.state",{page:"raids"},member.cookie)).status,200);
  for(const [type,p] of [["activity.state",{}],["competition.state",{}],["profile.discordRequest",{discordId:"810000000000000000"}],["raid.save",{}],["account.review",{}],["memberCharacters.state",{ownerId:applicant.id}]])
    assert.equal((await call(type,p,member.cookie)).status,403);
  const made = await call("character.save",{name:"Member character"},member.cookie);
  assert.equal(made.status,200);
  const id = made.data.savedRecordId;
  assert.equal(made.data.characters.find(c=>c.id===id).ownerId,applicant.id);
  assert.equal(made.data.raidOnly,true);
  const other = await call("character.save",{name:"Other character"},adminCookie);
  assert.equal((await call("character.delete",{id:other.data.savedRecordId},member.cookie)).status,403);
  const edited = await call("character.quickSave",{id,details:{raidOptIn:true}},member.cookie);
  assert.equal(edited.status,200);
  const days = [[["19:00","22:00"]],null,null,null,null,null,null];
  assert.equal((await call("profile.playTimes",{days},member.cookie)).status,200);
  const ownView = await call("guildPanel.state",{page:"characters"},member.cookie);
  assert.equal(ownView.status,200);
  assert.deepEqual(ownView.data.me.playTimes,days);
  assert.deepEqual(ownView.data.characters.map(c=>c.id),[id]);
  assert.equal(ownView.data.characters[0].raidOptIn,true);
  assert.equal((await call("character.delete",{id},member.cookie)).status,200);
  await call("character.delete",{id:other.data.savedRecordId},adminCookie);
  assert.equal(member.data.discordDirectoryConfigured,true);
  const discordId = "820000000000000001";
  const matches = await call("discord.members",{query:"visi"},member.cookie);
  assert.equal(matches.data.members[0].id,discordId);
  assert.equal((await call("profile.discordCode",{discordId},member.cookie)).status,200);
  const code = (await readFile(join(folder,"dm.txt"),"utf8")).match(/驗證碼 ([\w-]{12})/)[1];
  assert.equal((await call("profile.discordRequest",{discordId,code:"incorrect"},member.cookie)).status,403);
  const linked = await call("profile.discordRequest",{discordId,code},member.cookie);
  assert.equal(linked.status,200);
  assert.equal(linked.data.me.discordId,discordId);
  assert.equal(linked.data.raidOnly,true);
  assert.match(member.setCookie,/HttpOnly; SameSite=Lax; Max-Age=34560000/);
  const token = JSON.parse(Buffer.from(member.cookie.split("=")[1].split(".")[0], "base64url"));
  assert.equal(token.persistent,true);
  assert.equal(token.exp,undefined);
  const restored = await fetch(url+"?bootstrap=1",{headers:{cookie:member.cookie}});
  assert.equal((await restored.json()).me.id,member.data.me.id);
  assert.match(restored.headers.get("set-cookie"),/Max-Age=34560000/);
  for (const invalid of [{username:""},{username:"x".repeat(31)},{password:"   "},{password:"x".repeat(129)},{password:123}])
    assert.equal((await call("register",{username:"Invalid",password:"valid",discordName:"name",...invalid})).status,400);
  const crossSite=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json",origin:"https://wrong.example"},
    body:JSON.stringify({type:"register",payload:{username:"CrossSite",password:"valid",discordName:"name"}})});
  assert.equal(crossSite.status,403);
  const concurrency=await Promise.all([1,2].map(()=>call("register",{...payload,username:"Concurrent",discordName:"abc"})));
  assert.deepEqual(concurrency.map(r=>r.status).sort(),[202,409]);
  const rejected=(await call("state",{},adminCookie)).data.users.find(u=>u.username==="Concurrent");
  await call("account.review",{id:rejected.id,decision:"reject"},adminCookie);
  assert.equal((await call("login",{...payload,username:"Concurrent"})).status,403);
  assert.match((await call("logout",{},member.cookie)).setCookie,/Max-Age=0/);
});
test("legacy VIP members and existing cookies stay locked until review, then retain their Discord link",async()=>{
  const list=(await call("state",{},adminCookie)).data;
  const member=list.users.find(u=>u.username==="LegacyMember");
  assert.equal(member.review,"pending");
  const payload={username:member.username,password:"legacy-password"};
  const value=Buffer.from(JSON.stringify({id:member.id,version:0,persistent:true})).toString("base64url");
  const sig=createHmac("sha256","isolated-test-secret").update(value).digest("base64url");
  const oldCookie="dn_session="+value+"."+sig;
  assert.equal((await call("state",{},oldCookie)).status,401);
  assert.equal((await call("login",payload)).status,403);
  assert.equal((await call("account.review",{id:member.id,decision:"approve"},adminCookie)).status,200);
  assert.equal((await call("state",{},oldCookie)).status,401);
  const login=await call("login",payload);
  assert.equal(login.status,200);
  assert.equal(login.data.me.discordId,member.discordId);
  assert.ok(login.data.activity);
});
after(async () => {
  child?.kill();
  await new Promise((r) => setTimeout(r, 300));
  if (folder) await rm(folder, { recursive: true, force: true });
});
test("API login, member permissions, simultaneous sell/claim and durable data", async () => {
  assert.equal((await call("listing.sell", { id: "fake" })).status, 401);
  assert.equal(
    (await call("login", { username: "MrAirWolf", password: "wrong" })).status,
    401,
  );
  const login = await call("login", {
    username: "MrAirWolf",
    password: "test-password",
  });
  assert.equal(login.status, 200);
  adminCookie = login.cookie;
  const admin = login.data.me;
  const created = await call(
    "user.save",
    { username: "Alice", password: "simple", discordId: "123456789012345678" },
    adminCookie,
  );
  assert.equal(created.status, 200);
  const member = created.data.users.find((x) => x.username === "Alice");
  memberCookie = (
    await call("login", { username: "alice", password: "simple" })
  ).cookie;
  assert.equal(
    (await call("dungeon.save", { name: "forbidden", max: 2 }, memberCookie))
      .status,
    403,
  );
  assert.equal(
    (
      await call(
        "character.save",
        {
          name: "Alice character",
          hp: 100,
          fatigue: 20,
          attack: 10,
          ownerId: admin.id,
        },
        memberCookie,
      )
    ).data.characters[0].ownerId,
    member.id,
  );
  await call(
    "character.save",
    { name: "Admin character", hp: 100, fatigue: 20, attack: 10 },
    adminCookie,
  );
  const memberView = await fetch(url, {
    headers: { cookie: memberCookie },
  }).then((r) => r.json());
  assert.equal(memberView.characters.length, 1);
  assert.equal(memberView.characters[0].ownerId, member.id);
  const adminView = await fetch(url, { headers: { cookie: adminCookie } }).then(
    (r) => r.json(),
  );
  const otherCharacter = adminView.characters.find(
    (c) => c.ownerId === admin.id,
  );
  assert.equal(
    (await call("character.save", { ...otherCharacter, hp: 999 }, memberCookie))
      .status,
    403,
  );
  assert.equal(
    (
      await call(
        "character.run",
        {
          id: otherCharacter.id,
          dungeonId: memberView.dungeons[0].id,
          count: 1,
        },
        memberCookie,
      )
    ).status,
    403,
  );
  assert.equal(JSON.stringify(memberView).includes("password"), false);
  const listed = await call(
    "listing.save",
    {
      name: "Test sword",
      price: 1001,
      cost: 100,
      taxed: true,
      participants: [admin.id, member.id],
    },
    adminCookie,
  );
  const listing = listed.data.listings[0];
  const sales = await Promise.all([
    call("listing.sell", { id: listing.id }, adminCookie),
    call("listing.sell", { id: listing.id }, adminCookie),
  ]);
  for (const sale of sales) assert.equal(sale.status, 200);
  const settlement = sales[1].data.settlements[0];
  assert.equal(sales[1].data.settlements.length, 1);
  assert.equal(settlement.notification, "unconfigured");
  assert.equal(
    settlement.payouts.reduce((n, p) => n + p.amount, 0),
    800,
  );
  assert.deepEqual(
    settlement.payouts.map((p) => p.amount),
    [400, 400],
  );
  assert.equal(settlement.remainder, 1);
  assert.equal(settlement.net, 801);
  assert.equal(
    (
      await call(
        "settlement.claim",
        { id: settlement.id, userId: admin.id },
        memberCookie,
      )
    ).status,
    403,
  );
  await Promise.all([
    call(
      "settlement.claim",
      { id: settlement.id, userId: admin.id },
      adminCookie,
    ),
    call(
      "settlement.claim",
      { id: settlement.id, userId: member.id },
      memberCookie,
    ),
  ]);
  const state = await fetch(url, { headers: { cookie: adminCookie } }).then(
    (r) => r.json(),
  );
  assert.ok(state.settlements[0].completedAt);
  const origin = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      cookie: adminCookie,
      origin: "https://wrong.example",
    },
    body: JSON.stringify({ type: "logout" }),
  });
  assert.equal(origin.status, 403);
  assert.equal(
    (await call("webhook.save", { url: "https://wrong.example" }, adminCookie))
      .status,
    400,
  );
  await call("user.save", { ...member, password: "changed" }, adminCookie);
  assert.equal(
    (await fetch(url, { headers: { cookie: memberCookie } })).status,
    401,
  );
});

test("retired groups cannot reveal characters and onboarding persists per account", async () => {
  const a = await approved({ username: "GroupA", password: "test" });
  const b = await approved({ username: "GroupB", password: "test" });
  await call("character.save", { name: "SecretA", hp: 1, attack: 2 }, a.cookie);
  assert.equal(
    (await call("group.create", { name: "API group" }, a.cookie)).status,
    410,
  );
  const done = await call(
    "onboarding.complete",
    { userId: b.data.me.id },
    a.cookie,
  );
  assert.equal(done.status, 200);
  const own = await fetch(url, { headers: { cookie: a.cookie } }).then((r) =>
    r.json(),
  );
  const other = await fetch(url, { headers: { cookie: b.cookie } }).then((r) =>
    r.json(),
  );
  const ownerId = own.me.id;
  await call("character.quickSave",{id:own.characters[0].id,details:{raidOptIn:true,note:"出團用"}},a.cookie);
  assert.equal((await call("memberCharacters.state",{ownerId},b.cookie)).status,403);
  const snapshot=await call("memberCharacters.state",{ownerId},adminCookie);
  assert.equal(snapshot.status,200);
  const days = [[["19:00","22:00"]],null,null,null,null,null,null];
  const adminBefore = await call("state",{},adminCookie);
  assert.equal((await call("profile.playTimes",{ownerId,days},b.cookie)).status,403);
  assert.equal((await call("profile.playTimes",{ownerId,days},adminCookie)).status,200);
  assert.deepEqual((await call("memberCharacters.state",{ownerId},adminCookie)).data.playTimes,days);
  assert.deepEqual((await call("state",{},adminCookie)).data.me.playTimes,adminBefore.data.me.playTimes);
  assert.equal((await call("character.save",{ownerId,name:"代建角色"},adminCookie)).status,200);
  const added = (await call("memberCharacters.state",{ownerId},adminCookie)).data.characters.find(c=>c.name==="代建角色");
  assert.equal(added.ownerId,ownerId);
  assert.equal((await call("character.delete",{id:added.id},adminCookie)).status,200);
  assert.deepEqual(snapshot.data.characters.map(c=>[c.name,c.raidOptIn,c.note]),[["SecretA",true,"出團用"]]);
  assert.equal((await call("memberCharacters.state",{ownerId:b.data.me.id},adminCookie)).data.characters.length,0);
  assert.equal(own.me.onboardingCompleted, true);
  assert.equal(other.me.onboardingCompleted, undefined);
  assert.equal(other.characters.length, 0);
  assert.deepEqual(other.groups, []);
  assert.deepEqual(other.invitations, []);
});

test("raid API enforces delegation, persists templates and records creation logs", async () => {
  const owner = await call("login", {
    username: "MrAirWolf",
    password: "test-password",
  });
  const a = await approved({
    username: "RaidMember",
    password: "test",
  });
  const b = await approved({
    username: "RaidDelegate",
    password: "test",
  });
  const created = await call(
    "character.save",
    { name: "RaidHero", hp: 1, attack: 1 },
    a.cookie,
  );
  const draft = {
    startsAt: new Date(Date.now() + 3600000).toISOString(),
    dungeonId: owner.data.dungeons[0].id,
    slots: [created.data.characters[0].id, ...Array(7).fill(null)],
  };
  assert.equal((await call("raid.save", draft, b.cookie)).status, 403);
  assert.equal(
    (await call("user.role", { id: b.data.me.id, admin: true }, owner.cookie))
      .status,
    200,
  );
  assert.equal(
    (await call("user.role", { id: a.data.me.id, admin: true }, b.cookie))
      .status,
    403,
  );
  assert.equal((await call("raid.save", draft, b.cookie)).status, 409);
  await call("character.quickSave", {id:created.data.characters[0].id,details:{raidOptIn:true}}, a.cookie);
  const made = await call("raid.save", draft, b.cookie);
  assert.equal(made.status, 200);
  const r = made.data.raids[0];
  assert.equal(
    (
      await call(
        "raidTemplate.save",
        { raidId: r.id, revision: 1, name: "API team" },
        b.cookie,
      )
    ).status,
    200,
  );
  const notified = await call(
    "raid.notify",
    { id: r.id, revision: 1 },
    b.cookie,
  );
  assert.equal(notified.status, 200);
  assert.equal(notified.data.raids[0].notification, "failed");
  assert.equal(notified.data.raids[0].previewReport.members[0].reason, "Discord 不允許 Bot 私訊此成員");
  const view = await fetch(url, { headers: { cookie: a.cookie } }).then((r) =>
    r.json(),
  );
  assert.equal(view.raids.length, 1);
  assert.equal(view.roster.length, 0);
  assert.deepEqual(view.raidTemplates, []);
  const adminView = await fetch(url, {
    headers: { cookie: owner.cookie },
  }).then((r) => r.json());
  assert.equal(adminView.raidTemplates.length, 1);
  assert.ok(
    adminView.deliveries.some(
      (e) => e.summary.includes("建立角色") && e.summary.includes("RaidHero"),
    ),
  );
  assert.ok(
    adminView.deliveries.some(
      (e) => e.summary.includes("建立帳號") && e.summary.includes("RaidMember"),
    ),
  );
  await call("user.role", { id: b.data.me.id, admin: false }, owner.cookie);
  assert.equal((await call("raid.save", draft, b.cookie)).status, 403);
});

test("editor create retries are scoped to actor and type and replay neither writes nor notifications", async () => {
  const owner = await call("login", {
    username: "MrAirWolf",
    password: "test-password",
  });
  const { cookie } = owner;
  const createKey = randomUUID();
  const rows = [
    [
      "user.save",
      "users",
      {
        username: "EditorRetryUser",
        password: "unique-retry-test-value",
        credentialInput: randomUUID(),
      },
    ],
    ["character.save", "characters", { name: "資料重送角色" }],
    ["dungeon.save", "dungeons", { name: "資料重送副本", max: 2 }],
    ["quantityType.save", "quantityTypes", { name: "資料重送計數" }],
    [
      "profession.save",
      "professions",
      { name: "資料重送職業", icon: "/icons/Swordsman.png" },
    ],
  ];
  for (const [type, collection, fields] of rows) {
    const createAttempt = randomUUID();
    const payload = { ...fields, createKey, createAttempt };
    const [one, two] = await Promise.all([
      call(type, payload, cookie),
      call(type, payload, cookie),
    ]);
    assert.equal(one.status, 200);
    assert.equal(two.status, 200);
    assert.ok(one.data.savedRecordId);
    assert.equal(two.data.savedRecordId, one.data.savedRecordId);
    assert.equal(
      one.data.savedCreateAttempt || two.data.savedCreateAttempt,
      createAttempt,
    );
    assert.equal(
      two.data[collection].filter(
        (x) => (x.name || x.username) === (fields.name || fields.username),
      ).length,
      1,
    );
    const data = () =>
      readFile(join(folder, "state.json"), "utf8").then(JSON.parse);
    const before = await data();
    const replay = await call(
      type,
      { ...payload, createAttempt: randomUUID(), name: "未經更新不得生效" },
      cookie,
    );
    assert.equal(replay.data.savedCreateAttempt, createAttempt);
    assert.equal(
      replay.data.savedCredentialInput,
      fields.credentialInput || null,
    );
    assert.equal(replay.data.editorCreateReceipts, undefined);
    const after = await data();
    assert.deepEqual(after[collection], before[collection]);
    assert.deepEqual(
      after.deliveries.map((e) => e.id),
      before.deliveries.map((e) => e.id),
    );
    assert.deepEqual(after.editorCreateReceipts, before.editorCreateReceipts);
    assert.ok(
      !JSON.stringify(after.editorCreateReceipts).includes(
        "unique-retry-test-value",
      ),
    );
  }
  const other = await approved({
    username: "OtherEditor",
    password: "retry-member",
  });
  const payload = {
    createKey,
    createAttempt: randomUUID(),
    name: "資料重送角色",
  };
  const extra = await call("character.save", payload, other.cookie);
  assert.equal(extra.status, 200);
  assert.notEqual(
    extra.data.savedRecordId,
    (await call("character.save", payload, cookie)).data.savedRecordId,
  );
  assert.equal(
    (await call("dungeon.save", { ...payload, max: 2 }, other.cookie)).status,
    403,
  );
  assert.equal(
    (
      await call(
        "character.delete",
        { id: extra.data.savedRecordId },
        other.cookie,
      )
    ).status,
    200,
  );
  assert.equal(
    (await call("character.save", payload, other.cookie)).status,
    409,
  );
  assert.equal(
    (
      await call(
        "character.save",
        { ...payload, createKey: [createKey] },
        cookie,
      )
    ).status,
    400,
  );
});
test("concurrent self-service joins allocate different seats and notify other viewers",async(t)=>{
  const members=[];
  for(const [username,professionId] of [["LeadTank","paladin"],["JoinA","priest"],["JoinB","mercenary"]]) {
    const {cookie}=await approved({username,password:"test"});
    const created=await call("character.save",{name:username,professionId},cookie);
    assert.equal(created.status,200);
    members.push({cookie,id:created.data.savedRecordId});
  }
  const [tank,...players]=members;
  const dungeonId=(await call("state",{},tank.cookie)).data.dungeons[0].id;
  const created=await call("raid.save",{startsAt:new Date(Date.now()+7200000).toISOString(),
    dungeonId,slots:[tank.id,...Array(7).fill(null)]},tank.cookie);
  assert.equal(created.status,200);
  const raid=created.data.raids.find(r=>r.slots[0]?.characterId===tank.id);
  const watch = new WebSocket("ws://127.0.0.1:5174/api/raid-live", {
    origin:"http://127.0.0.1:5174", headers:{cookie:tank.cookie},
  });
  t.after(() => watch.terminate());
  const signal = AbortSignal.timeout(5000);
  assert.equal(String((await once(watch,"message",{signal}))[0]),"ready");
  const changed = once(watch,"message",{signal});
  const results=await Promise.all(players.map(player=>call("raid.seat",{
    selfService:true,partial:true,id:raid.id,revision:raid.revision,startsAt:raid.startsAt,dungeonId,
    index:1,characterId:player.id},player.cookie)));
  assert.equal(String((await changed)[0]),"changed");
  assert.deepEqual(results.map(r=>r.status),[200,200]);
  const saved=(await call("state",{},tank.cookie)).data.raids.find(r=>r.id===raid.id);
  assert.deepEqual(saved.slots.filter(Boolean).map(x=>x.characterId).sort(),members.map(x=>x.id).sort());
});

test("a non-admin paladin reschedules and competing transfers keep the losing member's original seat", async () => {
  const admin = await call("login", { username: "MrAirWolf", password: "test-password" });
  async function ok(type, payload, cookie = admin.cookie) {
    const { status, data } = await call(type, payload, cookie);
    assert.equal(status, 200, type + ": " + data.error);
    return data;
  }
  async function member(username, professionId) {
    const credentials = { username, password: "test" };
    await ok("user.save", credentials);
    const { cookie, data } = await call("login", credentials);
    assert.equal(data.me.admin, false);
    assert.equal(data.raidOnly, true);
    const character = await ok("character.save", { name: username, professionId }, cookie);
    return { cookie, characterId: character.savedRecordId };
  }
  const a = await member("TransferA", "priest");
  const b = await member("TransferB", "paladin");
  const c = await member("TransferC", "priest");
  const dungeonId = (await ok("dungeon.save", { name: "硬核", max: 1 })).savedRecordId;
  const start = raidWeekStart(periods().week + 1);
  const time = hour => new Date(start + hour * 3600000).toISOString();
  const guests = [];
  for (let i = 0; i < 6; i++) {
    const data = await ok("raid.guestAdd", { name: "Guest" + i, professionId: i ? "hunter" : "mercenary" });
    guests.push(data.raidGuests.at(-1).id);
  }
  for (const [hour, seats] of [[1, [a.characterId]], [2, [...guests, b.characterId]], [3, [c.characterId]]]) {
    await ok("raid.save", {
      startsAt: time(hour), dungeonId, includeAll: true, slots: seats.concat(Array(8 - seats.length).fill(null)),
    });
  }
  const readRaids = async cookie => (await ok("state", {}, cookie)).raids.filter(r => r.dungeonId === dungeonId);
  const find = (raids, player) => raids.find(r => r.slots.some(s => s?.characterId === player.characterId));
  const target = find(await readRaids(b.cookie), b);
  const updated = await ok("raid.reschedule", { id: target.id, revision: target.revision, startsAt: time(4) }, b.cookie);
  const before = await readRaids(a.cookie);
  const { id, revision, startsAt } = find(before, b);
  assert.equal(startsAt, Date.parse(time(4)));
  assert.deepEqual(updated.raidPatches, [find(before, b)]);
  const candidates = [a, c];
  const results = await Promise.all(candidates.map(player => {
    const from = find(before, player);
    return call("raid.transfer", {
      id, revision, startsAt, dungeonId, characterId: player.characterId, fromId: from.id, fromRevision: from.revision,
    }, player.cookie);
  }));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  for (const [i, player] of candidates.entries()) {
    const saved = await readRaids(player.cookie);
    assert.equal(find(saved, b).slots.filter(Boolean).length, 8);
    const occupied = saved.filter(r => r.slots.some(s => s?.characterId === player.characterId));
    const source = find(before, player);
    if (results[i].status === 200) {
      assert.deepEqual(occupied.map(r => r.id), [id]);
      const patches = results[i].data.raidPatches;
      assert.deepEqual(patches.find(r => r.id === id), find(saved, b));
      assert.deepEqual(patches.find(r => r.id === source.id), saved.find(r => r.id === source.id));
    } else assert.deepEqual(occupied, [source]);
  }
});

test("a non-VIP outside the raid can edit, notify and settle without gaining roster or admin privileges", async () => {
  const admin = await call("login", { username:"MrAirWolf", password:"test-password" });
  const credentials = { username:"RaidHelper", password:"test" };
  assert.equal((await call("user.save", credentials, admin.cookie)).status, 200);
  const helper = await call("login", credentials);
  assert.equal(helper.data.raidOnly, true);
  assert.equal(helper.data.me.admin, false);
  async function ok(type, payload, cookie = helper.cookie) {
    const {status, data} = await call(type, payload, cookie);
    assert.equal(status, 200, type + ": " + data.error);
    return data;
  }
  const tank = await ok("character.save", {name:"HelperTank", professionId:"paladin"}, admin.cookie);
  const query = "raid.unplayed.state";
  assert.equal((await call(query, {})).status,401);
  const findTank = view => view.roster.find(c=>c.id===tank.savedRecordId);
  assert.ok(!findTank(await ok(query,{includeAll:true})));
  await ok("character.quickSave",{id:tank.savedRecordId,details:{raidOptIn:true,note:"Private note"}},admin.cookie);
  const rosterView = await ok(query,{});
  const exposed = findTank(rosterView);
  assert.equal(exposed.name,"HelperTank");
  assert.equal(exposed.note,undefined);
  assert.equal(exposed.raidOptIn,undefined);
  assert.ok(rosterView.raidUsers.some(u=>u.id===exposed.ownerId));
  assert.ok(rosterView.raidUsers.every(u=>!("discordId" in u) && !("playTimes" in u) && !("password" in u)));
  assert.ok(rosterView.owners.includes(exposed.ownerId));
  assert.equal((await call("character.quickSave",{id:exposed.id,details:{raidOptIn:false}},helper.cookie)).status,403);
  await ok("character.quickSave",{id:tank.savedRecordId,details:{raidOptIn:false}},admin.cookie);
  const slots = [tank.savedRecordId, ...Array(7).fill(null)];
  const [first, second] = admin.data.dungeons;
  const create = async (dungeonId, startsAt) => {
    const data = await ok("raid.save", {
      dungeonId, startsAt:new Date(startsAt).toISOString(), slots, includeAll:true,
    }, admin.cookie);
    return data.raids.find(r => r.startsAt === startsAt && r.slots[0]?.characterId === slots[0]);
  };
  const raid = await create(first.id, Date.now() + 3600000);
  const read = async id => (await ok("state", {})).raids.find(r => r.id === id);
  const edit = {id:raid.id, revision:raid.revision, dungeonId:first.id,
    startsAt:new Date(raid.startsAt + 3600000).toISOString()};
  await ok("raid.save", edit);
  const timed = await read(raid.id);
  assert.equal(timed.startsAt, Date.parse(edit.startsAt));
  assert.deepEqual(timed.slots.map(s => s?.characterId ?? null), slots);
  await ok("raid.save", {...edit, revision:timed.revision, slots, dungeonId:second.id});
  const changed = await read(raid.id);
  assert.equal(changed.dungeonId, second.id);
  assert.deepEqual(changed.slots.map(s => s?.characterId ?? null), slots);
  const ref = {id:raid.id, revision:changed.revision};
  for (const [type, payload] of [
    ["raid.delete", ref],
    ["raidTemplate.save", {raidId:raid.id, revision:ref.revision, name:"Forbidden"}],
    ["raid.seat", {...ref, index:0, characterId:null}],
  ]) assert.equal((await call(type, payload, helper.cookie)).status, 403, type);
  const ownerId = (await ok("user.save", {username:"OtherOwner", password:"test"}, admin.cookie)).savedRecordId;
  const other = await ok("character.save", {ownerId, name:"OffRoster", professionId:"hunter"}, admin.cookie);
  for (const forged of [Array(8).fill(null), [other.savedRecordId, ...slots.slice(1)], [slots[0], other.savedRecordId, ...slots.slice(2)]]) {
    const result = await call("raid.save", {...edit, ...ref, slots:forged, includeAll:true}, helper.cookie);
    assert.equal(result.status, 403);
    assert.deepEqual(await read(raid.id), changed);
  }
  assert.equal((await call("raid.settle", ref, helper.cookie)).status, 400);
  // The Discord fixture denies DMs and no webhook is configured. Verify both
  // delivery routes were reached without sending messages to real members.
  await ok("raid.notify", {...ref, joinNow:false});
  const preview = await read(raid.id);
  assert.equal(preview.notification, "failed");
  assert.deepEqual(preview.previewSummary, {delivered:0, total:1, revision:ref.revision});
  assert.equal(preview.previewReport, undefined);
  await ok("raid.notify", {...ref, joinNow:true});
  const notified = await read(raid.id);
  assert.equal(notified.joinNow, true);
  assert.equal(notified.notification, "unconfigured");

  const started = await create(first.id, Date.now());
  const settle = {id:started.id, revision:started.revision, drops:["Test drop"]};
  await ok("raid.settle", settle);
  assert.equal((await read(started.id)).settledBy, helper.data.me.id);
  assert.equal((await call("raid.settle", settle, helper.cookie)).status, 409);
  const owner = await ok("state", {}, admin.cookie);
  assert.equal(owner.characters.find(c => c.id === slots[0]).runs[first.id], 1);
  const {groups} = await ok("dividend.state", {}, admin.cookie);
  const group = groups.find(g => g.id === started.id);
  assert.deepEqual(group.members, ["HelperTank"]);
  assert.deepEqual(group.items.map(i => i.name), settle.drops);
  assert.ok(!(await ok("dividend.state", {})).groups.some(g => g.id === started.id));
});

test("account cleanup backs up full data, promotes existing successor and signs out removed administrator", async () => {
  const logged = await call("login", {
    username: "MrAirWolf",
    password: "test-password",
  });
  await call(
    "user.save",
    { ...logged.data.me, username: "Wolf" },
    logged.cookie,
  );
  const successor = await approved({
    username: "MrAirWolf",
    password: "successor-password",
  });
  assert.equal(successor.data.me.admin, false);
  assert.equal(
    (
      await call(
        "maintenance.cleanup",
        { confirm: "MrAirWolf" },
        successor.cookie,
      )
    ).status,
    403,
  );
  const cleaned = await call(
    "maintenance.cleanup",
    { confirm: "MrAirWolf" },
    logged.cookie,
  );
  assert.equal(cleaned.status, 200);
  assert.equal(cleaned.data, null);
  assert.match(cleaned.setCookie, /Max-Age=0/);
  const restored = await fetch(url, {
    headers: { cookie: successor.cookie },
  }).then((r) => r.json());
  assert.equal(restored.me.admin, true);
  assert.equal(
    restored.users.some((u) => u.username === "Wolf"),
    false,
  );
  assert.equal(
    (await fetch(url, { headers: { cookie: logged.cookie } })).status,
    401,
  );
  const backups = (await readdir(folder)).filter((name) =>
    name.startsWith("before-account-cleanup-"),
  );
  assert.equal(backups.length, 1);
  const backup = JSON.parse(await readFile(join(folder, backups[0]), "utf8"));
  assert.equal(
    backup.users.some((u) => u.username === "Wolf"),
    true,
  );
  assert.equal(
    backup.users.find((u) => u.username === "MrAirWolf").admin,
    false,
  );
});
