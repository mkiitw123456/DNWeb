import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { transact } from "../server/store.js";
import { action, register, publicState } from "../server/domain.js";
import { recordRaidReply } from "../server/raid-attendance.js";
import { audit } from "../server/scheduling.js";
import { deliverEvents } from "../server/deliveries.js";
test("separate Discord channels persist success, failure, retry and missing configuration without real network", async () => {
  const folder = await mkdtemp(join(tmpdir(), "dnweb-delivery-"));
  process.env.LOCAL_DATA_DIR = folder;
  process.env.INITIAL_ADMIN_PASSWORD = "test";
  process.env.FIREBASE_SERVICE_ACCOUNT_JSON = "";
  delete process.env.VERCEL;
  const originalFetch = globalThis.fetch;
  let requests = [];
  try {
    const ids = await transact((s) => {
      const owner = s.users[0];
      const a = register(s, { username: "Member", password: "test" });
      action(s, a, "character.save", {
        name: "Test character",
        hp: 1,
        attack: 1,
      });
      audit(s, a, "register", { username: a.username });
      audit(s, a, "character.save", { name: "Test character" });
      action(s, owner, "discordSettings.save", {
        channel: "log",
        url: "https://discord.com/api/webhooks/123456789012345678/log-token",
      });
      action(s, owner, "discordSettings.save", {
        channel: "raid",
        url: "https://discord.com/api/webhooks/123456789012345678/raid-token",
      });
      action(s, a, "character.quickSave", {id:s.characters[0].id,details:{raidOptIn:true}});
      action(s, owner, "raid.save", {
        startsAt: new Date(Date.now() + 3600000).toISOString(),
        dungeonId: s.dungeons[0].id,
        slots: [s.characters[0].id, ...Array(7).fill(null)],
      });
      action(s, owner, "raid.notify", { id: s.raids[0].id, revision: 1, joinNow: true });
      return s.deliveries.map((e) => e.id);
    });
    globalThis.fetch = async (url, options) => {
      requests.push({ url, body: JSON.parse(options.body) });
      return { ok: !url.endsWith("raid-token") };
    };
    await deliverEvents(ids);
    assert.equal(requests.filter((r) => r.url.endsWith("log-token")).length, 2);
    assert.match(requests[0].body.content, /建立帳號/);
    assert.match(requests[1].body.content, /建立角色/);
    let view = await transact((s) => publicState(s, s.users[0]));
    assert.equal(view.raids[0].notification, "failed");
    globalThis.fetch = async (url, options) => {
      requests.push({ url, body: JSON.parse(options.body) });
      return { ok: true };
    };
    const retry = await transact((s) => {
      action(s, s.users[0], "raid.notify", { id: s.raids[0].id, revision: 1, joinNow: true });
      return s.deliveries.at(-1).id;
    });
    await Promise.all([deliverEvents([retry]), deliverEvents([retry])]);
    assert.equal(
      requests.filter((r) => r.url.endsWith("raid-token")).length,
      2,
    );
    view = await transact((s) => publicState(s, s.users[0]));
    assert.equal(view.raids[0].notification, "sent");
    const missing = await transact((s) => {
      s.discordWebhooks.raid = "";
      action(s, s.users[0], "raid.notify", { id: s.raids[0].id, revision: 1, joinNow: true });
      return s.deliveries.at(-1).id;
    });
    await deliverEvents([missing]);
    view = await transact((s) => publicState(s, s.users[0]));
    assert.equal(view.raids[0].notification, "unconfigured");
  } finally {
    globalThis.fetch = originalFetch;
    await rm(folder, { recursive: true, force: true });
  }
});

test("preview privately delivers per member, reports failures to admins and only retries undelivered members on reconfirmation", async () => {
  const folder = await mkdtemp(join(tmpdir(), "dnweb-preview-"));
  const originalFetch = globalThis.fetch;
  const oldDir = process.env.LOCAL_DATA_DIR, oldToken = process.env.DISCORD_BOT_TOKEN;
  process.env.LOCAL_DATA_DIR = folder;
  process.env.DISCORD_BOT_TOKEN = "test";
  const ids = ["100000000000000001","100000000000000002",""];
  const tips=[];
  let blocked = true;
  const sends = [];
  globalThis.fetch = async (url, options) => {
    const body = JSON.parse(options.body);
    if (url==="https://example.test/tip") { tips.push(body); return {ok:true}; }
    if (url.endsWith("/users/@me/channels")) return {ok:true,json:async()=>({id:body.recipient_id})};
    assert.match(url,/discord.com\/api\/v10\/channels\/\d+\/messages$/);
    assert.deepEqual(body.components[0].components.map(b=>b.label),["可以出席","這場不能來"]);
    sends.push(url);
    if (blocked && url.includes(ids[1])) return {ok:false,status:403,json:async()=>({code:50007})};
    assert.deepEqual(body.allowed_mentions,{parse:[]});
    return {ok:true};
  };
  try {
    await transact(s => {
      const slots = Array(8).fill(null);
      for (const [i, discordId] of ids.entries()) {
        const member = register(s,{username:"Member"+i,password:"test"});
        member.discordId = discordId;
        slots[i] = action(s, member, "character.save",{name:"Hero"+i});
        action(s,member,"character.quickSave",{id:slots[i],details:{raidOptIn:true}});
      }
      action(s,s.users[0],"raid.save",{startsAt:new Date(Date.now()+3600000).toISOString(),dungeonId:s.dungeons[0].id,slots});
    });
    const send = async () => {
      const id = await transact(s => {
        action(s,s.users[0],"raid.notify",{id:s.raids[0].id,revision:1});
        return s.raids[0].notificationEventId;
      });
      await deliverEvents([id]);
      return transact(s => {
        assert.equal(publicState(s,s.users[1]).raids[0].previewReport,undefined);
        return publicState(s,s.users[0]).raids[0];
      });
    };
    const first = await send();
    assert.equal(first.notification,"partial");
    assert.deepEqual(first.previewReport.members.map(m=>m.reason),["","Discord 不允許 Bot 私訊此成員","尚未綁定 Discord"]);
    const key=first.slots[0].rsvp.key;
    const reply=(answer,discordId=ids[0])=>recordRaidReply({customId:"raid:"+answer+":"+key,discordId,interactionId:"100000000000000099"});
    assert.match((await reply("yes",ids[1])).message,/不符/);
    assert.match((await reply("yes")).message,/已確認/);
    blocked=false;
    const retry=await send();
    assert.deepEqual(retry.previewReport.members.map(m=>m.reason),["","","尚未綁定 Discord"]);
    assert.equal(sends.length,3);
    assert.deepEqual(ids.slice(0,2).map(id => sends.filter(url=>url.includes(id)).length),[1,2]);
    await transact(s => {
      const raid = s.raids[0];
      const notify = () => action(s,s.users[0],"raid.notify",{id:raid.id,revision:raid.revision});
      const replace = (index,characterId) => action(s,s.users[0],"raid.seat",{id:raid.id,revision:raid.revision,index,characterId});
      replace(2,null);
      notify();
      assert.equal(raid.notificationEventId,undefined);
      const next = register(s,{username:"Replacement",password:"test"});
      next.discordId="100000000000000004";
      const hero = action(s,next,"character.save",{name:"NextHero"});
      action(s,next,"character.quickSave",{id:hero,details:{raidOptIn:true}});
      replace(1,hero);
      notify();
      const event=s.deliveries.find(e=>e.id===raid.notificationEventId);
      assert.deepEqual(event.recipients.filter(m=>!m.alreadySent).map(m=>m.ownerId),[next.id]);
      assert.equal(raid.slots[0].rsvp.status,"yes");
    });
    await deliverEvents([await transact(s=>s.raids[0].notificationEventId)]);
    await transact(s=>{
      s.discordWebhooks.important="https://example.test/tip";
      s.users[0].discordId="100000000000000008";
    });
    assert.match((await reply("no")).message,/釋出/);
    assert.match((await reply("no")).message,/已釋出/);
    assert.equal(tips.length,1);
    assert.match(tips[0].content,/Hero0.*無法出席.*<@100000000000000008>/);
    assert.deepEqual(tips[0].allowed_mentions,{parse:[],users:["100000000000000008"]});
    await transact(s=>{
      assert.equal(s.raids[0].slots[0],null);
      assert.ok(s.raids[0].slots[1]);
      assert.equal(s.raids[0].declines.length,1);
      const raid=s.raids[0], returning=s.characters.find(c=>c.name==="Hero0");
      action(s,s.users[0],"raid.seat",{id:raid.id,index:0,revision:raid.revision,characterId:returning.id});
      assert.deepEqual(raid.declines,[]);
      assert.equal(raid.slots[0].characterId,returning.id);
    });
  } finally {
    globalThis.fetch = originalFetch;
    if (oldToken === undefined) delete process.env.DISCORD_BOT_TOKEN; else process.env.DISCORD_BOT_TOKEN=oldToken;
    if (oldDir === undefined) delete process.env.LOCAL_DATA_DIR; else process.env.LOCAL_DATA_DIR=oldDir;
    await rm(folder,{recursive:true,force:true});
  }
});
