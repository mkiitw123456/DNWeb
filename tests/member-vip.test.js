import { test } from "node:test";
import assert from "node:assert/strict";
import { hasMemberVip, searchDiscordMembers } from "../server/discord-members.js";

const role = "1559201656636309604";
const alice = {active:true,discordId:"810000000000000001"};
const bob = {active:true,discordId:"810000000000000002"};
const member = (u, vip = true) => ({
  user: {id:u.discordId,username:"member"},
  roles: vip ? [role] : [],
});
const start = 1800000000000;
test("single-member checks coalesce, expire and never share results between users or guilds", async () => {
  process.env.DISCORD_GUILD_ID = "810000000000000010";
  process.env.DISCORD_BOT_TOKEN = "test";
  let calls = 0;
  const mock = async url => {
    calls++;
    assert.match(url, /\/guilds\/\d+\/members\/\d+$/);
    const who = url.endsWith(alice.discordId) ? alice : bob;
    return Response.json(member(who,who === alice && calls === 1));
  };
  const asks = Array.from({length:12},() => hasMemberVip(alice,mock,start));
  assert.ok((await Promise.all(asks)).every(Boolean));
  assert.equal(await hasMemberVip(alice,mock,start+299999),true);
  assert.equal(calls,1);
  assert.equal(await hasMemberVip(bob,mock,start+299999),false);
  assert.equal(await hasMemberVip(alice,mock,start+300000),false);
  assert.equal(calls,3);
  process.env.DISCORD_GUILD_ID = "810000000000000011";
  assert.equal(await hasMemberVip(alice,mock,start+300001),false);
  assert.equal(calls,4);
});

test("nonmembers get no VIP privileges, but service failures are retryable and not cached", async () => {
  process.env.DISCORD_GUILD_ID = "810000000000000020";
  process.env.DISCORD_BOT_TOKEN = "test";
  const failIfCalled=async()=>assert.fail("unlinked or inactive members cannot trigger a request");
  assert.equal(await hasMemberVip({active:true},failIfCalled,start),false);
  assert.equal(await hasMemberVip({...alice,active:false},failIfCalled,start),false);
  assert.equal(await hasMemberVip(bob,async()=>new Response(null,{status:404}),start),false);
  for (const mock of [
    async () => new Response(null,{status:403}),
    async () => new Response(null,{status:429}),
    async () => new Response(null,{status:500}),
    async () => { throw new Error("network offline"); },
    async () => Response.json(member(bob)),
    async () => Response.json({user:member(alice).user}),
  ]) await assert.rejects(hasMemberVip(alice,mock,start),{status:503});
  assert.equal(await hasMemberVip(alice,async()=>Response.json(member(alice)),start),true);
});

test("an up-to-date guild search is reused for both positive and negative role checks", async () => {
  process.env.DISCORD_GUILD_ID = "810000000000000030";
  process.env.DISCORD_BOT_TOKEN = "test";
  let calls=0;
  const mock=async()=>{calls++;return Response.json([member(alice),member(bob,false)]);};
  await searchDiscordMembers("me",mock,start);
  assert.equal(await hasMemberVip(alice,mock,start+1),true);
  assert.equal(await hasMemberVip(bob,mock,start+2),false);
  assert.equal(await hasMemberVip({...bob,discordId:"810000000000000003"},mock,start+3),false);
  assert.equal(calls,1);
});
