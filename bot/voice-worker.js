import dotenv from "dotenv";
import { setupReactionRole } from "./reaction-role.js";
import { Client, Events, GatewayIntentBits, Partials } from "discord.js";
import { createHmac, randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { mkdir, open, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { activityBuffer } from "./activity-buffer.js";
import { unlinkSync, existsSync } from "node:fs";
const root = fileURLToPath(new URL("../", import.meta.url));
dotenv.config({ path: path.join(root, ".env"), quiet: true });
const token = process.env.DISCORD_BOT_TOKEN,
  guildId = process.env.DISCORD_GUILD_ID;
const base = new URL(
  process.env.DDSTAR_SITE_URL || "https://dn-web-roan.vercel.app",
);
if (!token || !/^\d{17,20}$/.test(guildId || ""))
  throw new Error("請在 .env 設定 DISCORD_BOT_TOKEN 與 DISCORD_GUILD_ID");
if (
  base.protocol !== "https:" &&
  !["127.0.0.1", "localhost"].includes(base.hostname)
)
  throw new Error("網站網址必須使用 HTTPS");
await mkdir(path.join(root, ".local"), { recursive: true });
const lockPath = path.join(root, ".local", "voice-worker.pid");
async function acquireLock() {
  try {
    const f = await open(lockPath, "wx");
    await f.writeFile(String(process.pid));
    await f.close();
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    const pid = Number(await readFile(lockPath, "utf8"));
    let alive = false;
    if (Number.isSafeInteger(pid) && pid > 0) {
      try {
        process.kill(pid, 0);
        alive = true;
      } catch (err) {
        if (err.code !== "ESRCH") throw err;
      }
    }
    if (alive) throw new Error("語音 Bot 已在執行，請勿重複啟動");
    await unlink(lockPath);
    await acquireLock();
  }
}
await acquireLock();
const client = new Client({
  intents: [GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.GuildMessageReactions],
  partials: [Partials.Message, Partials.Channel, Partials.Reaction, Partials.User],
});
const buffer = activityBuffer(path.join(root,".local","discord-activity.json"));
const legacy = path.join(root,".local","voice-text-pending.json");
let eligible = [], since = Date.now(), connected = false, uploading = false, stopping = false;
let retryAfter = 0;
function checkpoint(now = Date.now()) {
  if (connected) buffer.voice(eligible,since,now);
  since = now;
}
const excludedChannels=new Set(["1555605863815975045","1561122009608359997"]);
function observe() {
  checkpoint();
  const guild = client.guilds.cache.get(guildId);
  const channels = new Map();
  for (const v of guild?.voiceStates.cache.values() ?? []) {
    if (!v.channelId || excludedChannels.has(v.channelId) || v.channelId === guild.afkChannelId || !v.member || v.member.user.bot) continue;
    if (!channels.has(v.channelId)) channels.set(v.channelId, []);
    channels.get(v.channelId).push(v.id);
  }
  eligible = [...channels.values()].filter(ids=>ids.length>=2).flat();
}
async function post(payload) {
  const body = JSON.stringify({guildId,...payload}), stamp = String(Date.now());
  const signature = createHmac("sha256",token).update(stamp+"."+body).digest("hex");
  const res = await fetch(new URL("/api/voice-ingest",base),{method:"POST",body,
    headers:{"Content-Type":"application/json","x-ddstar-timestamp":stamp,"x-ddstar-signature":signature},
    signal:AbortSignal.timeout(15000),redirect:"error"});
  if (!res.ok) throw Error("HTTP "+res.status);
  const receipt = await res.json();
  if (!receipt.ok) throw Error("缺少同步收據");
  return receipt;
}
async function sync() {
  if (uploading || Date.now()<retryAfter) return;
  uploading = true;
  try {
    if (existsSync(legacy)) {
      const old = JSON.parse(await readFile(legacy,"utf8"));
      await post({sessionId:randomUUID(),sequence:1,members:[],afkChannelId:null,textCounts:old.counts,textSession:old.session});
      unlinkSync(legacy);
    }
    for (let batch; (batch = buffer.next(Date.now()));) {
      const receipt = await post({batch});
      if (receipt.sequence!==batch.sequence || receipt.source!==batch.source) throw Error("批次收據不符");
      buffer.acknowledge(batch.sequence);
      console.log(new Date().toISOString(),"批次同步完成",batch.sequence);
    }
  } catch(e) { retryAfter=Date.now()+300000; console.error("統計上傳稍後重試",e.message); }
  finally {uploading=false;}
}
setupReactionRole(client,guildId);
client.on(Events.InteractionCreate, async interaction => {
  if (interaction.isButton() && interaction.customId.startsWith("raid:")) {
    if (interaction.inGuild()) return;
    try {
      await interaction.deferReply();
      const result = await post({kind:"raid.reply", customId:interaction.customId, discordId:interaction.user.id, interactionId:interaction.id});
      await interaction.editReply(result.message);
    } catch {
      if (interaction.deferred) await interaction.editReply("暫時無法確認回覆，請稍後再試。").catch(()=>{});
    }
    return;
  }
});
client.on(Events.MessageCreate,m=>{
  if (m.guildId===guildId && !m.author.bot && !m.webhookId && !m.system) buffer.message(m.author.id,m.createdTimestamp);
});
client.on(Events.VoiceStateUpdate,(_old,v)=>{if (connected && v.guild.id===guildId) observe();});
function resume() {
  if (!client.guilds.cache.has(guildId)) return void stop(1);
  connected=true;since=Date.now();observe();
  console.log(new Date().toISOString(),"Discord 已連線，可計時人數",eligible.length);
}
function disconnect() {checkpoint();connected=false;eligible=[];}
client.on(Events.ClientReady,resume);
client.on(Events.ShardResume,resume);
client.on(Events.ShardReady,()=>{if (client.isReady() && !connected) resume();});
client.on(Events.GuildAvailable,g=>{if (g.id===guildId && !connected && client.isReady()) resume();});
client.on(Events.GuildUnavailable,g=>{if(g.id===guildId) disconnect();});
client.on(Events.ShardDisconnect,disconnect);
client.on(Events.ShardReconnecting,disconnect);
client.on(Events.Error,e=>console.error("Discord 連線錯誤",e.name));
const timer=setInterval(()=>{checkpoint();void sync();},15000);
async function stop(code=0) {
  if(stopping)return;stopping=true;clearInterval(timer);disconnect();client.destroy();
  await unlink(lockPath).catch(()=>{});process.exit(code);
}
process.on("SIGINT",()=>void stop());
process.on("SIGTERM",()=>void stop());
try {await client.login(token);} catch(e) {console.error("Bot 登入失敗",e.name);await stop(1);}
