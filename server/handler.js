import { lobbyState } from "./lobby-state.js";
import { raidProjection } from "./raid-projection.js";
import {voiceWeek,weekSql} from "./voice-week.js";
import { raffleAction } from "./raffle.js";
import { activateLicense, manageLicenses } from "./licenses.js";
import { competitionRequest } from "./competition-store.js";
import { casinoAction, settleCasino } from "./casino.js";
import { gameAction } from "./guild-games.js";
import { duelAction, advanceDuels } from "./duels.js";
import { engagementReport, saveEngagementWeight } from "./engagement.js";
import { voiceView } from "./voice-tracking.js";
import { firebaseUsage } from "./firebase-usage.js";
import {
  cleanupDeploymentTest,
  drainUserDeletions,
  compactActivityHistory,
} from "./activity-maintenance.js";
import {
  searchDiscordMembers,
  hasMemberVip as hasVip,
  raidGuildOwners,
  verifyDiscordMember,
} from "./discord-members.js";
import { category, withMeter, enqueue, readTraffic } from "./traffic.js";
import { waitUntil } from "@vercel/functions";
import { activityAction, activityView } from "./activities.js";
import { emojiNamePattern, fetchGuildEmojis } from "./emojis.js";
import { audit, dividendView, raidView, resetRunPreview } from "./scheduling.js";
import { collectionDelivery } from "./collection-notices.js";
import { claimDeliveries, sendClaimedDeliveries, sendDiscordDM } from "./deliveries.js";
import { createHmac, timingSafeEqual } from "node:crypto";
import { pgTransaction, usePostgres, guildActor, guildDirectory, flushTraffic } from "./postgres.js";
import { saveCharacterFields } from "./postgres-character.js";
import { guildPanel, linkedGuildUsers, savePlayTimes, saveRaidSeat } from "./postgres-raids.js";
import { temporaryPartyAction } from "./temporary-parties.js";
import { readState, transact } from "./store.js";
import { findEditorCreate, rememberEditorCreate } from "./editor-creates.js";
import {
  action,
  fail,
  id,
  matches,
  text,
  publicState,
  reviewStatus,
  register,
  reset,
} from "./domain.js";
import { DISCORD_API, discordEnabled, saleMessage } from "./discord.js";
// Renew the browser cookie on activity; persistent sessions have no server expiry.
const SESSION_SECONDS = 400 * 24 * 60 * 60;
function signature(value) {
  if (!process.env.SESSION_SECRET) fail("請設定 SESSION_SECRET", 503);
  return createHmac("sha256", process.env.SESSION_SECRET)
    .update(value)
    .digest("base64url");
}
function session(req) {
  const raw = (req.headers.cookie || "")
    .split("; ")
    .find((x) => x.startsWith("dn_session="))
    ?.slice(11);
  if (!raw) return null;
  const [value, sig] = raw.split(".");
  const expected = signature(value);
  if (
    !sig ||
    sig.length !== expected.length ||
    !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  )
    return null;
  try {
    const data = JSON.parse(Buffer.from(value, "base64url"));
    return data.persistent === true || data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}
function cookie(res, user) {
  const value = Buffer.from(
    JSON.stringify({
      id: user.id,
      version: user.version,
      persistent: true,
    }),
  ).toString("base64url");
  res.setHeader(
    "Set-Cookie",
    `dn_session=${value}.${signature(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_SECONDS}${process.env.VERCEL ? "; Secure" : ""}`,
  );
}
export async function notify(settlementId) {
  const notification = await transact((s) => {
    const item = s.settlements.find((x) => x.id === settlementId);
    if (
      !item ||
      item.notification === "sent" ||
      (item.notification === "sending" &&
        Date.now() - (item.notificationAt || 0) < 60000)
    )
      return null;
    const interactive = discordEnabled();
    const url = interactive
      ? `${DISCORD_API}/channels/${process.env.DISCORD_CHANNEL_ID}/messages`
      : s.webhook || process.env.DISCORD_WEBHOOK_URL;
    if (!url) {
      item.notification = "unconfigured";
      return null;
    }
    item.notification = "sending";
    item.notificationAt = Date.now();
    if (interactive) item.discordClaimKey ||= id();
    return {
      url,
      interactive,
      item: structuredClone(item),
      users: s.users.map((x) => ({ id: x.id, discordId: x.discordId })),
    };
  });
  if (!notification) return;
  const { url, item, users, interactive } = notification;
  let status = "failed";
  let discordMessage = null;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(interactive
          ? { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}` }
          : {}),
      },
      body: JSON.stringify({
        ...saleMessage(item, users, interactive),
        ...(interactive
          ? {
              nonce: item.discordClaimKey.replaceAll("-", "").slice(0, 25),
              enforce_nonce: true,
            }
          : {}),
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) {
      if (interactive) {
        const message = await response.json();
        if (!/^\d{17,20}$/.test(message.id))
          throw new Error("Invalid Discord message");
        discordMessage = {
          id: message.id,
          channelId: process.env.DISCORD_CHANNEL_ID,
          guildId: process.env.DISCORD_GUILD_ID,
        };
      }
      status = "sent";
    }
  } catch {
    /* Persist failure for explicit retry. */
  }
  await transact((s) => {
    const current = s.settlements.find((x) => x.id === settlementId);
    if (current && current.discordClaimKey === item.discordClaimKey) {
      current.notification = status;
      current.notificationAt = Date.now();
      if (discordMessage) current.discordMessage = discordMessage;
    }
  });
}
function background(job) {
  const safe = job.catch((e) =>
    console.error("Background maintenance failed", e.message),
  );
  if (process.env.VERCEL) waitUntil(safe);
}
function auditJobs(s, user, type, payload) {
  s.deliveries ??= [];
  const previous = new Set(s.deliveries.map((e) => e.id));
  audit(s, user, type, payload);
  return claimDeliveries(
    s,
    s.deliveries.filter((e) => !previous.has(e.id)).map((e) => e.id),
  );
}
function discordLinkCode(userId, discordId, at) {
  return signature(JSON.stringify(["discord-link", userId, discordId, at])).slice(0,12);
}

const limitedMemberActions = new Set([
  "raid.save", "raid.seat", "raid.transfer", "raid.reschedule", "raid.notify", "raid.settle",
  "temporaryParty.schedule.state", "temporaryParty.schedule",
  "character.save", "character.delete", "character.quickSave", "character.gear",
  "character.quantity", "character.run", "character.complete", "profile.playTimes", "onboarding.complete",
  "discord.members", "profile.discordRequest", "profile.nickname", "onboarding.discordSkip",
]);

function limitedMemberShell(state) {
  const {id,username,nickname,playTimes,onboardingCompleted,discordId,discordSetupDone} = state.me;
  return {me:{id,username,nickname,playTimes,onboardingCompleted,discordId,discordSetupDone,admin:false}, raidOnly:true, raids:state.raids.map(({previewReport,...r})=>r),
    discordDirectoryConfigured:!!(process.env.DISCORD_BOT_TOKEN && process.env.DISCORD_GUILD_ID),
    professions:state.professions, dungeons:state.dungeons, storage:state.storage, season:state.season,
    roster:[], raidGuests:[], raidTemplates:[], users:[], characters:state.characters.filter(c => c.ownerId === id),
    quantityTypes:state.quantityTypes || [], ...(state.savedRecordId ? {savedRecordId:state.savedRecordId,savedCreateAttempt:state.savedCreateAttempt,savedCredentialInput:state.savedCredentialInput} : {})};
}

async function accessUser(token, raffleRevision = null, lobby = false) {
  const user = usePostgres() ? await pgTransaction(c => guildActor(c, token.id, raffleRevision, lobby))
    : await readState(s=>s.users.find(u=>u.id===token.id));
  if (!user?.active || user.version !== token.version || reviewStatus(user) !== "approved")
    fail("登入已過期，請重新登入",401);
  return user;
}
export async function authorizeRaidWatch(req) {
  const token = session(req);
  if (!token) fail("請登入", 401);
  await accessUser(token);
}
export async function plazaMember(req) {
  const token=session(req);
  if (!token) fail("請登入",401);
  const u=await accessUser(token);
  if (!await hasVip(u)) fail("需要 DDS VIP",403);
  return {id:u.id,name:u.nickname||u.username,username:u.username,nickname:u.nickname,admin:!!u.admin,version:u.version};
}
function pendingCasinoJobs(s) {
  return claimDeliveries(
    s,
    (s.deliveries || [])
      .filter((e) => e.channel === "casino" && e.status === "pending")
      .map((e) => e.id),
  );
}
export default async function handler(req, res) {
  if (!usePostgres()) return dispatch(req,res);
  const meter={bytes:0,transactions:0,feature:"其他操作"};
  try {
    return await withMeter(meter,()=>dispatch(req,res,meter));
  } finally {
    if (meter.transactions) background(enqueue(meter,flushTraffic));
  }
}
async function dispatch(req,res,meter) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  try {
    if (!["GET", "POST"].includes(req.method)) fail("Method not allowed", 405);
    if (req.method === "POST" && req.headers.origin) {
      const host = req.headers["x-forwarded-host"] || req.headers.host;
      if (new URL(req.headers.origin).host !== host)
        fail("不允許跨站操作", 403);
    }
    const body =
      typeof req.body === "string" ? JSON.parse(req.body) : req.body || {};
    const type = req.method === "GET" ? "state" : body.type;
    const payload = body.payload || {};
    if (meter) meter.feature=category(type,payload,req.url?.includes("bootstrap=1"));
    if (process.env.VERCEL && ["state", "activity.state", "activity.summary", "competition.room", "competition.state"].includes(type))
      console.info("db_usage request", type, req.url?.includes("bootstrap=1") ? "bootstrap" : "");
    if (type === "license.activate") return res.status(200).json(await transact(s => activateLicense(s, payload)));
    await cleanupDeploymentTest();
    if (type === "logout") {
      const token = session(req);
      if (token) {
        const jobs = await transact((s) => {
          const u = s.users.find(
            (x) => x.id === token.id && x.active && x.version === token.version,
          );
          if (!u) return [];
          return auditJobs(s, u, "logout", {});
        });
        background(sendClaimedDeliveries(jobs));
      }

      res.setHeader(
        "Set-Cookie",
        "dn_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
      );
      return res.status(200).json({ ok: true });
    }
    if (type === "register") {
      if (!process.env.SESSION_SECRET) fail("請設定 SESSION_SECRET", 503);
      const result = await transact((s) => {
        const discordName = text(payload.discordName, "Discord 名稱", 80);
        const user = register(s, payload);
        Object.assign(user, {discordName, review:"pending", active:false, requestedAt:Date.now()});
        reset(s);
        return auditJobs(s, user, "register", {username:user.username});
      });
      background(sendClaimedDeliveries(result));
      return res.status(202).json({review:"pending"});
    }
    if (type === "login") {
      if (
        typeof payload.username !== "string" ||
        typeof payload.password !== "string" ||
        payload.password.length > 128
      )
        fail("帳號或密碼錯誤", 401);
      const result = await transact((s) => {
        const u = s.users.find(
          (x) =>
            x.username.toLowerCase() ===
              payload.username.trim().toLowerCase(),
        );
        if (!u || !matches(payload.password, u.password)) return null;
        if (reviewStatus(u) === "pending") fail("帳號等待管理員審核，通過後即可登入",403);
        if (u.review === "rejected") fail("帳號申請未通過，請聯絡公會管理員",403);
        if (!u.active) return null;
        reset(s);
        return {
          jobs: auditJobs(s, u, "login", {}),
          user: u,
          state: publicState(s, u),
          members: s.users.map(({ id, username, nickname, active }) => ({
            id,
            username,
            nickname,
            active,
          })),
        };
      });
      if (!result) fail("帳號或密碼錯誤", 401);
      background(sendClaimedDeliveries(result.jobs));
      if (await hasVip(result.user)) result.state.activity = await activityView(result.user, result.members, Date.now(), payload.separateRank === true || req.url?.includes("separateRank=1"));
      else result.state = limitedMemberShell(result.state);
      cookie(res, result.user);
      return res.status(200).json(result.state);
    }
    const token = session(req);
    if (!token) fail("請先登入", 401);
    const fastPoll = type==="raffle.state" && usePostgres() && typeof payload.revision==="string";
    const light = type === "state" && usePostgres() &&
      (payload.lobby === true || req.url?.includes("lobby=1"));
    const viewer = await accessUser(token, fastPoll ? payload.revision : null,light);
    const restricted = !(await hasVip(viewer));
    if (light && !restricted && viewer.lobbyReady) {
      if (Date.now() - (viewer.maintenanceAt || 0) >= 3600000) background(compactActivityHistory());
      const shell = lobbyState(viewer);
      if (req.url?.includes("bootstrap=1"))
        shell.activity = await activityView(viewer, [viewer], Date.now(), true, false);
      cookie(res,viewer);
      return res.status(200).json(shell);
    }
    if (usePostgres() && type === "guildPanel.state" && payload.page === "raids" && payload.raidId) {
      const result = await pgTransaction(c=>raidProjection(c,token,payload.raidId,restricted));
      if (result) return res.status(200).json(result);
    }
    if (type === "dungeon.resetPreview.state") {
      if (restricted || !viewer.admin) fail("僅管理員可操作",403);
      if (typeof payload.id !== "string") fail("請指定副本");
      const preview = usePostgres() ? await pgTransaction(async c => {
        const {rows:[row]} = await c.query(`
          select body->'dungeons' as dungeons,
            (select coalesce(jsonb_agg(jsonb_build_object('id',ch->'id','week',ch->'week',
              'runs',jsonb_build_object($1::text,ch->'runs'->$1::text))), '[]'::jsonb)
             from jsonb_array_elements(body->'characters') ch
             where ch->'runs' ? $1::text) as characters
          from documents where path='dnweb/state'`,[payload.id]);
        return resetRunPreview(row,payload.id);
      }) : await readState(s=>resetRunPreview(s,payload.id));
      return res.status(200).json(preview);
    }
    if (type === "raid.unplayed.state") {
      // Load the public scheduling roster only while the read-only picker is open.
      const rows = usePostgres() ? await pgTransaction(async c => (await c.query(`
        select ch->>'id' as id, ch->>'name' as name, ch->>'professionId' as "professionId",
          ch->'gear' as gear, ch->'week' as week, ch->'runs' as runs,
          u->>'id' as "ownerId", coalesce(nullif(u->>'nickname',''),u->>'username') as nickname,
          u->>'discordId' as "discordId"
        from documents d cross join lateral jsonb_array_elements(d.body->'characters') ch
        join lateral jsonb_array_elements(d.body->'users') u on u->>'id'=ch->>'ownerId'
        where d.path='dnweb/state' and ch->'raidOptIn'='true'::jsonb and u->'active'='true'::jsonb
          and coalesce(u->>'review',case when u->'admin'='true'::jsonb then 'approved' end)='approved'
      `)).rows) : await readState(s => {
        const users = new Map(s.users.filter(u=>u.active && reviewStatus(u)==="approved").map(u=>[u.id,u]));
        return s.characters.filter(c=>c.raidOptIn === true && users.has(c.ownerId)).map(c=>{
          const u = users.get(c.ownerId);
          return {...c, nickname:u.nickname || u.username, discordId:u.discordId};
        });
      });
      const users = new Map();
      const roster = rows.map(({id,ownerId,name,professionId,gear,week,runs,nickname,discordId}) => {
        users.set(ownerId,{id:ownerId,nickname,active:true,discordId});
        // Only the zero vs. nonzero distinction is needed for this view.
        const used = Object.fromEntries(Object.entries(runs || {}).filter(([,n])=>n>0).map(([key])=>[key,1]));
        return {id,ownerId,name,professionId,gear,week,runs:used};
      });
      const members = [...users.values()];
      const owners = await raidGuildOwners(members).catch(()=>null);
      return res.status(200).json({roster, owners,
        raidUsers:members.map(({id,nickname,active})=>({id,nickname,active}))});
    }
    if (type === "dividend.state") {
      const groups = usePostgres()
        ? await pgTransaction(async c => (await c.query("select body->'dividends' as groups from documents where path='dnweb/state'")).rows[0]?.groups)
        : await readState(s => s.dividends);
      return res.status(200).json({groups:dividendView(groups, restricted ? {...viewer,admin:false} : viewer)});
    }
    if (restricted) {
      if (type === "raid.guildMembers.state") {
        const owners = usePostgres() ? await pgTransaction(c => linkedGuildUsers(c,token,true)) : await readState(s => {
          const seated = new Set(s.raids.flatMap(r => r.slots.filter(Boolean).map(slot => slot.ownerId)));
          return s.users.filter(u => seated.has(u.id));
        });
        return res.status(200).json({owners:await raidGuildOwners(owners)});
      }
      if (type === "guildPanel.state" && payload.page === "raids" && usePostgres())
        return res.status(200).json({...await pgTransaction(c => guildPanel(c,token,"raids",true)),limited:true});
      if (type === "state" || (type === "guildPanel.state" && ["raids","characters"].includes(payload.page))) {
        cookie(res,viewer);
        if (usePostgres()) {
          const state = await pgTransaction(async c => {
            const raids = await guildPanel(c,token,"raids",true);
            const characters = await guildPanel(c,token,"characters",true);
            return limitedMemberShell({...raids.panel,...characters.panel,me:{...viewer,...characters.profilePatch},storage:"Supabase"});
          });
          return res.status(200).json(state);
        }
        return res.status(200).json(await readState(s=>limitedMemberShell(publicState(s,{...viewer,admin:false}))));
      }
      if (type === "profile.discordCode") {
        const id = await verifyDiscordMember(payload.discordId);
        const at = await transact(s => {
          const u = s.users.find(x => x.id === viewer.id && x.active && x.version === token.version);
          if (!u || reviewStatus(u) !== "approved") fail("請重新登入",401);
          if (u.discordId || s.users.some(x => x.discordId === id)) fail("這個帳號已綁定 Discord",409);
          const now = Date.now();
          if (now - (u.discordCodeAt || 0) < 60000) fail("請稍候一分鐘再索取驗證碼",429);
          u.discordCodeAt = now;
          return now;
        });
        const code = discordLinkCode(viewer.id,id,at);
        const error = await sendDiscordDM({discordId:id},{content:
          `DDStar 帳號 ${viewer.username} 正在綁定此 Discord 身分。若為本人操作，請在網站輸入驗證碼 ${code}（10 分鐘內有效）。`},String(at)+id.slice(-6));
        if (error) fail(error,503);
        return res.status(200).json({ok:true});
      }
      if (!limitedMemberActions.has(type)) fail("此功能限 DDS VIP 使用",403);
      if (payload.ownerId && payload.ownerId !== viewer.id) fail("沒有修改權限",403);
    }
    if (fastPoll && viewer.raffleUnchanged) return res.status(200).json({unchanged:true,now:Date.now()});
    if (type.startsWith("raffle.")) return res.status(200).json(await raffleAction(type,payload,viewer));
    if (type.startsWith("temporaryParty.")) return res.status(200).json(await temporaryPartyAction(type,payload,viewer));
    if (type === "traffic.state") {
      if (!viewer.admin) fail("僅管理員可查看流量分析",403);
      if (!usePostgres()) fail("目前未使用 Supabase",503);
      return res.status(200).json(await pgTransaction(c=>readTraffic(c)));
    }
    if (type === "engagement.weeklyVoice.state") {
      if (!viewer.admin) fail("僅管理員可查看語音名單",403);
      const {week}=voiceWeek(Date.now());
      const report=await pgTransaction(async c=>{
        const {rows:[r]}=await c.query(`${weekSql} select v.body->'lastSeen' as synced,
          (select jsonb_agg(jsonb_build_object('name',coalesce(nullif(u->>'nickname',''),u->>'username',e.key),'ms',e.ms) order by e.ms desc)
           from voice_week e
           left join lateral (select u from jsonb_array_elements(g.body->'users') u where u->>'discordId'=e.key limit 1) matched on true
           where e.ms>72000000) as members
          from documents v cross join documents g where v.path='guild_activity/voice_tracking' and g.path='dnweb/state'`,[week]);
        return {week,members:r?.members || [],synced:r?.synced};
      });
      return res.status(200).json(report);
    }
    if (type === "engagement.weight") return res.status(200).json(await saveEngagementWeight(viewer,payload.voiceWeight));
    if (type === "engagement.state") {
      if (!viewer.admin) fail("僅管理員可查看活躍度",403);
      return res.status(200).json(await engagementReport(viewer));
    }
    if (type === "accountReviews.state") {
      if (!viewer.admin) fail("僅管理員可查看待審核帳號",403);
      const pending = usePostgres() ? await pgTransaction(async c => (await c.query(`
        select u->>'id' as id, u->>'username' as username, u->>'nickname' as nickname,
          u->>'discordName' as "discordName", u->>'discordId' as "discordId", u->'requestedAt' as "requestedAt"
        from documents cross join lateral jsonb_array_elements(body->'users') u
        where path='dnweb/state' and (u->>'review'='pending' or
          (u->>'review' is null and u->'active'='true'::jsonb and u->'admin' is distinct from 'true'::jsonb))
      `)).rows) : await readState(s => s.users.filter(u => reviewStatus(u) === "pending").map(
        ({id,username,nickname,discordName,discordId,requestedAt}) => ({id,username,nickname,discordName,discordId,requestedAt})));
      return res.status(200).json({pending});
    }
    if (type === "memberCharacters.state") {
      if (!viewer.admin) fail("僅管理員可查看其他成員",403);
      const ownerId = text(payload.ownerId,"成員",80);
      if (usePostgres()) {
        const view = await pgTransaction(c => guildPanel(c,token,"characters",false,ownerId));
        return res.status(200).json({characters:view.panel.characters,playTimes:view.profilePatch.playTimes});
      }
      const view = await readState(s => {
        const owner = s.users.find(u=>u.id===ownerId);
        if (!owner) fail("找不到這位成員",404);
        reset(s);
        return {characters:s.characters.filter(c=>c.ownerId===ownerId),playTimes:owner.playTimes};
      });
      return res.status(200).json(view);
    }
    if (type === "account.review" && payload.decision === "approve" && payload.discordId) {
      if (!viewer.admin) fail("僅管理員可操作",403);
      await verifyDiscordMember(payload.discordId);
    }
    if (type.startsWith("license.")) {
      const store = type === "license.list" ? readState : transact;
      return res.status(200).json(await store(s => manageLicenses(s, token, type, payload)));
    }
    if (usePostgres() && type === "raid.guildMembers.state") {
      const users = await pgTransaction(c => linkedGuildUsers(c, token));
      return res.status(200).json({owners:await raidGuildOwners(users)});
    }
    if (usePostgres() && type === "profile.playTimes")
      return res.status(200).json(await pgTransaction(c => savePlayTimes(c, token, payload.days, payload.ownerId)));
    if (usePostgres() && type === "guildPanel.state")
      return res.status(200).json(await pgTransaction(c => guildPanel(c, token, payload.page)));
    if (usePostgres() && (type === "character.quickSave" ||
        (type === "character.save" && payload.id && payload.partial === true) ||
        (type === "raid.seat" && payload.partial === true) ||
        (type === "character.gear" && Object.hasOwn(payload, "gear")))) {
      const saved = await pgTransaction(c => type === "raid.seat" ? saveRaidSeat(c, token, payload, Date.now(), restricted)
        : saveCharacterFields(c, token, type, payload, {selfOnly:restricted}));
      if (saved) {
        background(sendClaimedDeliveries(saved.jobs));
        cookie(res, saved.user);
        return res.status(200).json(saved.state);
      }
    }
    if (type.startsWith("competition.")) {
      const { view, jobs } = await competitionRequest(token, type, payload, viewer);
      if (jobs.length) background(sendClaimedDeliveries(jobs));
      return res.status(200).json(view);
    }
    if (
      type.startsWith("casino.") ||
      type.startsWith("game.") ||
      type.startsWith("duel.")
    ) {
      const result = await transact((s) => {
        const user = s.users.find(
          (x) => x.id === token.id && x.active && x.version === token.version,
        );
        if (!user) fail("登入已過期，請重新登入", 401);
        const state = type.startsWith("duel.")
          ? duelAction(s, user, type, payload)
          : type.startsWith("game.")
            ? gameAction(s, user, type, payload)
            : casinoAction(s, user, type, payload);
        return { state, jobs: pendingCasinoJobs(s), user };
      });
      background(sendClaimedDeliveries(result.jobs));
      if (type === "duel.accept") {
        const endsAt = result.state.rooms.find(
          (r) => r.id === payload.id,
        )?.endsAt;
        if (endsAt)
          background(
            (async () => {
              await new Promise((resolve) =>
                setTimeout(resolve, Math.max(0, endsAt - Date.now()) + 100),
              );
              const jobs = await transact((s) => {
                advanceDuels(s);
                return pendingCasinoJobs(s);
              });
              await sendClaimedDeliveries(jobs);
            })(),
          );
      }
      cookie(res, result.user);
      return res.status(200).json(result.state);
    }
    if (
      type.startsWith("activity.") ||
      type.startsWith("star.") ||
      type === "aquarium.checkIn" || type === "aquarium.feed" ||
      type === "voice.state" ||
      type === "firebase.usage" ||
      type === "discord.members" ||
      type === "raid.guildMembers.state" ||
      type === "maintenance.retryDeletions"
    ) {
      const needsDirectory = (["activity.summary","activity.state"].includes(type) && !payload.separateRank) || ["activity.leaderboard.state","activity.quizScores","activity.report","voice.state"].includes(type);
      const needsTarget = type === "activity.adjust" || type === "activity.balance.state";
      const auth = usePostgres() ? {
        user: viewer,
        users: needsDirectory || needsTarget
          ? await pgTransaction(c => guildDirectory(c, needsTarget ? [payload.memberId] : null))
          : [viewer],
      } : await readState((s) => {
        const user = s.users.find(
          (x) => x.id === token.id && x.active && x.version === token.version,
        );
        if (!user) fail("登入已過期，請重新登入", 401);
        return {
          user,
          users: s.users.filter(member => type !== "raid.guildMembers.state" ||
            (user.admin && s.characters.some(c => c.ownerId === member.id && c.raidOptIn === true)) ||
            s.raids.some(raid => raid.slots.some(slot => slot?.ownerId === member.id))).map(
            ({ id, username, nickname, active, discordId }) => ({
              id,
              username,
              nickname,
              active,
              discordId: discordId || "",
            }),
          ),
        };
      });
      if (type === "voice.state")
        return res.status(200).json(await voiceView(auth.user, auth.users));
      if (type === "firebase.usage")
        return res.status(200).json(await firebaseUsage(auth.user));
      if (type === "maintenance.retryDeletions") {
        if (!auth.user.admin) fail("僅管理員可操作", 403);
        await drainUserDeletions();
        return res.status(200).json({ ok: true });
      }
      if (type === "discord.members")
        return res.status(200).json(await searchDiscordMembers(payload.query));
      if (type === "raid.guildMembers.state")
        return res.status(200).json({ owners: await raidGuildOwners(auth.users) });
      const audited = [
        "activity.submit",
        "activity.adjust",
        "activity.config",
        "activity.profile",
      ].includes(type);
      const collection = ["aquarium.feed","aquarium.checkIn","star.draw","star.exchange"].includes(type);
      const queueAudit = collection
        ? (s,notice) => claimDeliveries(s,[collectionDelivery(s,auth.user,notice)])
        : (s) => auditJobs(s, auth.user, type, payload);
      const response = await activityAction(
        auth.user,
        auth.users,
        type,
        payload,
        Date.now(),
        audited || collection ? queueAudit : undefined,
      );
      if (audited || collection) background(sendClaimedDeliveries(response.jobs));
      cookie(res, auth.user);
      return res.status(200).json(audited || collection ? response.result : response);
    }
    let verifiedDiscordId = null;
    if (type === "profile.discordRequest") {
      await readState((s) => {
        if (
          !s.users.some(
            (x) => x.id === token.id && x.active && x.version === token.version,
          )
        )
          fail("請先登入", 401);
      });
      verifiedDiscordId = await verifyDiscordMember(payload.discordId);
    }
    let emojiCatalog = null;
    if (
      type === "profession.save" &&
      typeof payload.discordEmoji === "string" &&
      emojiNamePattern.test(payload.discordEmoji.trim())
    ) {
      const guildId = await readState((s) => {
        const user = s.users.find(
          (x) => x.id === token.id && x.active && x.version === token.version,
        );
        if (!user) fail("登入已過期，請重新登入", 401);
        if (!user.admin) fail("僅管理員可操作", 403);
        if (findEditorCreate(s, user, type, payload)) return null;
        return s.discordEmojiGuildId || process.env.DISCORD_GUILD_ID;
      });
      if (guildId !== null) emojiCatalog = await fetchGuildEmojis(guildId);
    }
    const result = await transact(
      (s) => {
        const u = s.users.find(
          (x) => x.id === token.id && x.active && x.version === token.version,
        );
        if (!u) fail("登入已過期，請重新登入", 401);
        reset(s);
        if (type === "state") {
          settleCasino(s);
          advanceDuels(s);
          const casinoJobs = pendingCasinoJobs(s);
          return {
            state: publicState(s, u),
            user: { ...u },
            pendingDeletions: !!s.pendingUserDeletions?.length,
            jobs: casinoJobs,
            members: s.users.map(({ id, username, nickname, active }) => ({
              id,
              username,
              nickname,
              active,
            })),
          };
        }
        const actor = restricted && (type.startsWith("character.") || type.startsWith("raid.")) ? {...u,admin:false} : u;
        const replay = findEditorCreate(s, actor, type, payload);
        if (replay) return { state: replay, user: { ...u }, jobs: [] };
        const previousEvents = new Set(s.deliveries.map((e) => e.id));
        if (emojiCatalog) s.discordEmojis = emojiCatalog;
        if (restricted && type === "profile.discordRequest") {
          const code = discordLinkCode(u.id,payload.discordId,u.discordCodeAt);
          if (!u.discordCodeAt || Date.now()-u.discordCodeAt > 600000 || code !== payload.code)
            fail("請輸入 Bot 私訊的有效驗證碼",403);
          delete u.discordCodeAt;
        }
        const result = action(s, actor, type, payload, Date.now(), {
          verifiedDiscordId,
        });
        audit(s, u, type, payload);
        const eventIds = s.deliveries
          .filter((e) => !previousEvents.has(e.id))
          .map((e) => e.id);
        if (type === "delivery.retry") eventIds.push(payload.id);
        const jobs = claimDeliveries(s, eventIds);
        if (type === "raid.transfer" || type === "raid.reschedule" || type === "raid.note") {
          const changed = type === "raid.transfer" ? [payload.fromId, payload.id] : [payload.id];
          const raidPatches = changed.map(id => raidView(s, s.raids.find(r => r.id === id), actor.admin));
          return { state: {raidPatches}, user: {...u}, jobs };
        }
        if (!s.users.some((x) => x.id === u.id))
          return { state: null, user: null, jobs };
        // Full transactions (including profession changes) must acknowledge
        // the same row as the narrow path when an admin edits another member.
        if (type === "character.save" && payload.partial === true && payload.id) {
          const {hp,attack,...characterPatch} = s.characters.find(c => c.id === payload.id);
          return {state:{characterPatch}, user:{...u}, jobs};
        }
        const state =
          type === "character.quickSave" ||
          (type === "character.gear" && result)
            ? result
            : publicState(s, actor);
        if (
          !payload.id &&
          type.endsWith(".save") &&
          typeof result === "string"
        ) {
          state.savedRecordId = result;
          rememberEditorCreate(s, u, type, payload, result);
        }
        return {
          state,
          user: { ...u },
          jobs,
          requestedDelivery:
            type === "dividend.sell" || type === "dividend.retry"
              ? s.dividends.find(g => g.id === payload.id).items.find(i => i.id === payload.itemId).eventId
              : type === "delivery.retry"
              ? payload.id
              : type === "raid.notify"
                ? s.raids.find((r) => r.id === payload.id)?.notificationEventId
                : null,
          notificationId: ["listing.sell", "notification.retry"].includes(type)
            ? result
            : null,
        };
      },
      { backup: type === "maintenance.cleanup" },
    );
    if (type === "state") {
      if (result.pendingDeletions) background(drainUserDeletions());
      background(compactActivityHistory());
    }
    // The outbox and its claims are committed with the edit. Network delivery
    // happens afterwards; only explicit notification commands await its result.
    const jobs = result.jobs || [];
    const requestedJob = jobs.find(
      (job) => job.id === result.requestedDelivery,
    );
    background(
      sendClaimedDeliveries(jobs.filter((job) => job !== requestedJob)),
    );
    if (type === "user.delete") await drainUserDeletions();
    if (requestedJob || result.notificationId || type === "user.delete") {
      if (requestedJob) await sendClaimedDeliveries([requestedJob]);
      if (result.notificationId) await notify(result.notificationId);
      result.state = await readState((s) => {
        const user = s.users.find(
          (u) => u.id === token.id && u.active && u.version === token.version,
        );
        if (!user) fail("登入已過期，請重新登入", 401);
        return publicState(s, user);
      });
    }
    if (type === "state" && req.url?.includes("bootstrap=1"))
      if (!restricted) result.state.activity = await activityView(result.user, result.members, Date.now(), payload.separateRank === true || req.url?.includes("separateRank=1"), !light);
      else result.state = limitedMemberShell(result.state);
    if (restricted && result.state?.me &&
        !(type === "profile.discordRequest" && await hasVip(result.user)))
      result.state = limitedMemberShell(result.state);
    if (result.user) cookie(res, result.user);
    else
      res.setHeader(
        "Set-Cookie",
        "dn_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
      );
    return res.status(200).json(result.state);
  } catch (e) {
    if (!e.status) console.error(e);
    return res
      .status(e.status || 500)
      .json({ ...(e.runConflict ? {runConflict:e.runConflict} : {}), ...(e.raidSettlementReview ? {raidSettlementReview:e.raidSettlementReview} : {}), error: e.status ? e.message : "伺服器發生錯誤，請稍後再試" });
  }
}
