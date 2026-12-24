import { validatePlayTimes } from "../shared/play-times.js";
import { normalizeSeasonSettings, validSeasonSettings } from "../shared/season-themes.js";
import { removeUser } from "./user-deletion.js";
import { emojiNamePattern } from "./emojis.js";
import {
  randomUUID,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { discordEnabled } from "./discord.js";
import { kaliProfessions, professionIcons } from "../shared/professions.js";
import { fullLegend, gearGrades, gearSlots } from "../shared/gear.js";
import { communityAction } from "./community.js";
import {
  deliveryRetryable,
  isOwner,
  raidView,
  schedulingAction,
} from "./scheduling.js";
import { cleanupAccounts } from "./account-cleanup.js";
export const id = () => randomUUID();
export function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}
export function hash(password) {
  const salt = randomBytes(16).toString("hex");
  return salt + ":" + scryptSync(password, salt, 64).toString("hex");
}
export function matches(password, value) {
  const [salt, digest] = value.split(":");
  return timingSafeEqual(
    scryptSync(password, salt, 64),
    Buffer.from(digest, "hex"),
  );
}
export function register(s, payload) {
  const username = text(payload.username, "帳號", 30);
  if (s.users.some((u) => u.username.toLowerCase() === username.toLowerCase()))
    fail("帳號已存在", 409);
  text(payload.password, "密碼", 128);
  if (payload.password.length > 128) fail("密碼最多 128 個字元");
  const user = {
    id: id(),
    createdAt: Date.now(),
    username,
    password: hash(payload.password),
    discordId: "",
    admin: false,
    active: true,
    version: 0,
  };
  s.users.push(user);
  return user;
}
export function text(value, label, max = 80) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max)
    fail(`${label}請填入 1–${max} 個字元`);
  return value.trim();
}
export function number(value, label, max = 1e12) {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > max
  )
    fail(`${label}必須是 0–${max} 的整數`);
  return value;
}
function costNote(value = "") {
  if (typeof value !== "string" || value.length > 300)
    fail("成本備註最多 300 個字元");
  return value.trim();
}
const emptyGear = Object.fromEntries(gearSlots.map(({ id }) => [id, null]));
function applyGear(current, changes) {
  const gear = { ...emptyGear, ...current };
  if (changes === undefined) return gear;
  if (!changes || typeof changes !== "object" || Array.isArray(changes))
    fail("裝備階級格式不正確");
  for (const [slot, grade] of Object.entries(changes)) {
    if (!Object.hasOwn(emptyGear, slot)) fail("裝備部位不正確");
    if (grade !== null && !gearGrades.includes(grade))
      fail("裝備階級須為 A、S 或 L");
    gear[slot] = grade;
  }
  return gear;
}
function raidCheckedGear(s,c,changes,now) {
  const gear = applyGear(c?.gear,changes);
  if (c && !fullLegend(c) && fullLegend({gear})) {
    const blocked = s.raids?.some(r => !r.settledAt && r.startsAt > now &&
      r.slots.some(slot => slot?.characterId === c.id) &&
      r.slots.filter(slot => slot && !slot.guest &&
        fullLegend(s.characters.find(x => x.id === slot.characterId))).length >= 3);
    if (blocked) fail("已報名的隊伍已有 3 位全身 L，請先調整排班",409);
  }
  return gear;
}
export { periods } from "../shared/scheduling.js";
import { periods, raidRoleChangeError } from "../shared/scheduling.js";
export function reset(state, now = Date.now()) {
  state.raids ??= [];
  state.raidTemplates ??= [];
  state.deliveries ??= [];
  state.deliveries = state.deliveries.filter(
    (e, i, a) =>
      i >= a.length - 30 ||
      (["pending", "sending"].includes(e.status) &&
        now - e.createdAt < 86400000),
  );
  state.discordWebhooks ??= {};
  state.professions ??= [];
  state.groups ??= [];
  state.invitations ??= [];
  state.bounties ??= [];
  state.quantityTypes ??= [];
  state.itemPosts ??= [];
  if (!state.professionIconsMigrated) {
    for (const preset of professionIcons) {
      const existing = state.professions.find(
        (p) =>
          p.name === preset.name ||
          p.name.toLowerCase() === preset.english.toLowerCase(),
      );
      if (existing)
        Object.assign(existing, { name: preset.name, icon: preset.icon });
      else state.professions.push({ ...preset });
    }
    state.professionIconsMigrated = true;
  }
  if (!state.kaliProfessionsAdded) {
    for (const preset of kaliProfessions) {
      const existing = state.professions.find(p => p.id === preset.id ||
        p.name === preset.name || p.name.toLowerCase() === preset.english.toLowerCase());
      if (existing) {
        existing.icon = preset.icon;
        existing.discordEmoji ??= preset.discordEmoji;
      } else state.professions.push({ ...preset });
    }
    state.kaliProfessionsAdded = true;
  }
  if (!state.iconlessProfessionsRemoved) {
    const removed = new Set(
      state.professions.filter((p) => !p.icon).map((p) => p.id),
    );
    state.professions = state.professions.filter((p) => p.icon);
    for (const c of state.characters)
      if (removed.has(c.professionId)) c.professionId = "";
    state.iconlessProfessionsRemoved = true;
  }
  const p = periods(now);
  for (const c of state.characters) {
    c.quantities ??= {};
    delete c.fatigue;
    delete c.day;
    if (c.week !== p.week) {
      c.runs = {};
      c.week = p.week;
    }
  }
}
export function initialState() {
  if (!process.env.INITIAL_ADMIN_PASSWORD)
    fail("請設定 INITIAL_ADMIN_PASSWORD", 503);
  const founderId = id();
  return {
    adminOwnerId: founderId,
    raids: [],
    deliveries: [],
    discordWebhooks: {},
    users: [
      {
        id: founderId,
        createdAt: Date.now(),
        username: "MrAirWolf",
        password: hash(process.env.INITIAL_ADMIN_PASSWORD),
        discordId: process.env.INITIAL_ADMIN_DISCORD_ID || "",
        admin: true,
        active: true,
        version: 0,
      },
    ],
    characters: [],
    professions: professionIcons.map((p) => ({ ...p })),
    professionIconsMigrated: true,
    kaliProfessionsAdded: true,
    groups: [],
    invitations: [],
    bounties: [],
    quantityTypes: [],
    itemPosts: [],
    iconlessProfessionsRemoved: true,
    dungeons: [
      { id: id(), name: "森林聖域", max: 7 },
      { id: id(), name: "黑龍巢穴", max: 3 },
      { id: id(), name: "冰封迴廊", max: 5 },
    ],
    listings: [],
    settlements: [],
    webhook: "",
  };
}
export function split(price, cost, taxed, ids) {
  number(price, "販賣金額");
  number(cost, "額外成本");
  if (typeof taxed !== "boolean") fail("稅額設定不正確");
  if (
    !Array.isArray(ids) ||
    ids.length === 0 ||
    new Set(ids).size !== ids.length
  )
    fail("至少選擇一位參與者，且不可重複");
  const tax = taxed ? Math.floor(price / 10) : 0,
    net = price - tax - cost;
  if (net < 0) fail("成本不得超過稅後金額");
  const share = Math.floor(net / ids.length),
    remainder = net % ids.length;
  return {
    tax,
    net,
    share,
    remainder,
    payouts: ids.map((userId) => ({
      userId,
      amount: share,
      claimedAt: null,
    })),
  };
}
// Active accounts created before manual review must be reviewed once.
export function reviewStatus(user) {
  return user?.review ?? (user?.admin ? "approved" : user?.active ? "pending" : "disabled");
}
export function publicState(s, u) {
  const safeUser = ({ password, version, ...rest }) => ({...rest, review:reviewStatus(rest)});
  const displayName = (id) => {
    const user = s.users.find((x) => x.id === id);
    return user?.nickname || user?.username || "已刪除帳號";
  };
  return {
    season: normalizeSeasonSettings(s.season),
    users: s.users.filter((x) => u.admin || x.id === u.id).map(safeUser),
    characters: s.characters
      .filter((c) => c.ownerId === u.id)
      .map(({ hp, attack, ...c }) => ({
        ...c,
        gear: { ...emptyGear, ...c.gear },
      })),
    raids: (s.raids || []).map((r) => raidView(s, r, u.admin)),
    raidGuests: u.admin ? s.raidGuests || [] : [],
    raidTemplates: u.admin ? s.raidTemplates || [] : [],
    otherRoster: u.admin ? s.characters.filter(c => !c.raidOptIn && s.users.some(x => x.id === c.ownerId && x.active))
      .map(({id,name,ownerId,professionId,week,runs,gear,note}) => ({id,name,ownerId,professionId,week,runs,gear,note})) : [],
    roster: u.admin
      ? s.characters
          .filter((c) => c.raidOptIn === true && s.users.some((x) => x.id === c.ownerId && x.active))
          .map(({ id, name, ownerId, professionId, week, runs, gear, note }) => ({
            week, runs, gear, note,
            id,
            name,
            ownerId,
            professionId,
          }))
      : [],
    canDelegate: isOwner(s, u),
    adminOwnerId: s.adminOwnerId,
    discordDirectoryConfigured: !!(
      process.env.DISCORD_BOT_TOKEN && process.env.DISCORD_GUILD_ID
    ),
    pendingUserDeletions: u.admin ? (s.pendingUserDeletions || []).length : 0,
    discordSettings: u.admin
      ? {
          importantConfigured: !!s.discordWebhooks?.important,
          logConfigured: !!s.discordWebhooks?.log,
          raidConfigured: !!s.discordWebhooks?.raid,
          casinoConfigured: !!s.discordWebhooks?.casino,
          collectionConfigured: !!s.discordWebhooks?.collection,
        }
      : null,
    deliveries: u.admin
      ? (s.deliveries || [])
          .slice(-30)
          .reverse()
          .map((event) => ({
            id: event.id,
            channel: event.channel,
            status: event.status,
            createdAt: event.createdAt,
            attemptAt: event.attemptAt || null,
            summary: event.message.content?.split("\n")[0] ?? event.message.embeds?.[0]?.title ?? "",
            retryable: deliveryRetryable(event),
          }))
      : [],
    groups: [],
    invitations: [],
    bounties: s.bounties.map((b) => ({
      ...b,
      ownerName: displayName(b.ownerId),
    })),
    professions: s.professions || [],
    dungeons: s.dungeons,
    quantityTypes: s.quantityTypes || [],
    itemPosts: (s.itemPosts || []).map((item) => ({
      ...item,
      ownerName: displayName(item.ownerId),
    })),
    listings: u.admin ? s.listings : [],
    settlements: u.admin ? s.settlements : [],
    me:
      s.users.find((x) => x.id === u.id) &&
      (({ password, version, ...rest }) => rest)(u),
    webhookConfigured: !!(s.webhook || process.env.DISCORD_WEBHOOK_URL),
    discordClaimsEnabled: discordEnabled(),
    storage: process.env.DDSTAR_DATABASE_URL ? "Supabase" : process.env.FIREBASE_SERVICE_ACCOUNT_JSON ? "Firebase" : "本機",
    accountCleanupCompleted: !!s.accountCleanupCompleted,
  };
}
function owned(item, user, field = "ownerId") {
  if (!item) fail("找不到資料", 404);
  if (!user.admin && item[field] !== user.id) fail("沒有修改權限", 403);
  return item;
}
function dungeonCount(state, id, count, complete) {
  const dungeon = state.dungeons.find((d) => d.id === id);
  if (!dungeon) fail("副本不存在");
  return complete ? dungeon.max : number(count, "已完成次數", dungeon.max);
}
function quantityCount(state, id, quantity) {
  if (!state.quantityTypes.some((t) => t.id === id))
    fail("數量項目不存在", 404);
  return number(quantity, "數量");
}
export function action(s, u, type, p, now = Date.now(), verified = {}) {
  reset(s, now);
  if (type.startsWith("group.")) fail("群組功能已停用", 410);
  if (type === "user.delete") return removeUser(s, u, p);
  if (type === "profile.playTimes") {
    const error = validatePlayTimes(p.days);
    if (error) fail(error);
    const targetId = p.ownerId ?? u.id;
    if (targetId !== u.id && !u.admin) fail("沒有修改權限",403);
    const target = s.users.find(member => member.id === targetId);
    if (!target) fail("找不到這位成員",404);
    target.playTimes = p.days;
    return;
  }
  if (type === "account.review") {
    if (!u.admin) fail("僅管理員可審核",403);
    const applicant = s.users.find(x => x.id === p.id);
    if (reviewStatus(applicant) !== "pending") fail("這筆申請已處理或不存在",409);
    if (!["approve","reject"].includes(p.decision)) fail("審核選項無效");
    if (p.decision === "approve" && p.discordId) {
      if (!/^\d{17,20}$/.test(p.discordId)) fail("Discord ID 無效");
      if (s.users.some(x=>x.id !== p.id && x.discordId === p.discordId)) fail("此 Discord 已綁定其他帳號",409);
      applicant.discordId = p.discordId;
      applicant.discordSetupDone = true;
    }
    applicant.active = p.decision === "approve";
    applicant.review = applicant.active ? "approved" : "rejected";
    applicant.reviewedBy = u.id;
    applicant.reviewedAt = now;
    applicant.version++;
    return;
  }
  if (type === "profile.nickname") {
    u.nickname = text(p.nickname, "暱稱", 30);
    return;
  }
  if (type === "onboarding.tourComplete") {
    u.tourCompleted = true;
    return;
  }
  if (type === "onboarding.discordSkip") {
    u.discordSetupDone = true;
    return;
  }
  if (type === "profile.discordRequest") {
    const discordId = text(p.discordId, "Discord ID", 20);
    if (!/^\d{17,20}$/.test(discordId)) fail("Discord ID 應為 17–20 位數字");
    if (s.users.some((x) => x.id !== u.id && x.discordId === discordId))
      fail("此 Discord ID 已綁定其他帳號");
    if (u.discordId && u.discordId !== discordId) fail("更換已綁定的 Discord 身分請聯絡管理員",403);
    if (verified.verifiedDiscordId !== discordId)
      fail("請重新確認 Discord 成員", 403);
    u.discordId = discordId;
    delete u.discordPendingId;
    u.discordSetupDone = true;
    return;
  }
  if (type === "user.discordApprove")
    fail("Discord 已改為由成員自行確認，請至設定重新綁定", 410);
  if (type === "onboarding.complete") {
    s.users.find((x) => x.id === u.id).onboardingCompleted = true;
    return;
  }
  if (schedulingAction(s, u, type, p, now)) return;
  if (communityAction(s, u, type, p, now)) return;
  const admin = () => {
    if (!u.admin) fail("僅管理員可操作", 403);
  };
  if (type === "season.save") {
    admin();
    if (!validSeasonSettings(p.settings)) fail("節慶設定格式不正確");
    s.season = normalizeSeasonSettings(p.settings);
    return;
  }
  if (type === "maintenance.promoteOwner") {
    if (!isOwner(s, u)) fail("只有主要管理員可以操作", 403);
    const owner = s.users.find(
      (x) => x.username.toLowerCase() === "mrairwolf" && x.active,
    );
    if (!owner) fail("找不到已啟用的 MrAirWolf 帳號", 404);
    owner.admin = true;
    return;
  }
  if (type === "quantityType.save") {
    admin();
    const old = p.id ? s.quantityTypes.find((x) => x.id === p.id) : null;
    if (p.id && !old) fail("數量項目不存在", 404);
    const name = text(p.name, "項目名稱", 40);
    if (
      s.quantityTypes.some(
        (x) => x.id !== p.id && x.name.toLowerCase() === name.toLowerCase(),
      )
    )
      fail("項目名稱已存在");
    if (old) {
      old.name = name;
      return;
    }
    const item = { id: id(), name };
    s.quantityTypes.push(item);
    return item.id;
  }
  if (type === "quantityType.delete") {
    admin();
    s.quantityTypes = s.quantityTypes.filter((x) => x.id !== p.id);
    for (const c of s.characters) delete c.quantities[p.id];
    return;
  }
  if (type === "character.quantity") {
    const c = owned(
      s.characters.find((x) => x.id === p.id),
      u,
    );
    c.quantities[p.typeId] = quantityCount(s, p.typeId, p.quantity);
    return;
  }
  if (type === "itemPost.save") {
    const old = p.id
      ? owned(
          s.itemPosts.find((x) => x.id === p.id),
          u,
        )
      : null;
    const name = text(p.name, "物品名稱", 80);
    const description = text(p.description, "文字說明", 2000);
    const imageUrl = text(p.imageUrl, "圖片網址", 2000);
    let url;
    try {
      url = new URL(imageUrl);
    } catch {
      fail("請輸入有效的 HTTPS 圖片網址");
    }
    if (url.protocol !== "https:" || url.username || url.password)
      fail("請使用 HTTPS 圖片網址");
    if (["drive.google.com", "docs.google.com"].includes(url.hostname))
      fail("Google 雲端硬碟分享頁不是圖片直連，請使用圖片的 HTTPS 直連網址");
    if (p.status !== "available" && p.status !== "closed")
      fail("物品狀態不正確");
    const item = {
      id: old?.id || id(),
      ownerId: old?.ownerId || u.id,
      name,
      description,
      imageUrl,
      status: p.status,
      createdAt: old?.createdAt || now,
      updatedAt: now,
    };
    if (old) Object.assign(old, item);
    else s.itemPosts.unshift(item);
    return;
  }
  if (type === "itemPost.delete") {
    owned(
      s.itemPosts.find((x) => x.id === p.id),
      u,
    );
    s.itemPosts = s.itemPosts.filter((x) => x.id !== p.id);
    return;
  }
  if (type === "maintenance.cleanup") {
    if (!isOwner(s, u)) fail("只有主要管理員可以操作", 403);
    if (p.confirm !== "MrAirWolf") fail("請輸入 MrAirWolf 確認帳號整理");
    cleanupAccounts(s);
    s.adminOwnerId =
      s.users.find(
        (x) => x.username.toLowerCase() === "mrairwolf" && x.admin && x.active,
      )?.id || s.adminOwnerId;
    return;
  }
  if (type === "profession.save") {
    admin();
    const old = p.id ? s.professions.find((x) => x.id === p.id) : null;
    if (p.id && !old) fail("找不到職業");
    const name = text(p.name, "職業名稱", 40);
    if (
      s.professions.some(
        (x) => x.id !== p.id && x.name.toLowerCase() === name.toLowerCase(),
      )
    )
      fail("職業名稱已存在");
    const icon = p.icon ?? old?.icon ?? "";
    if (!professionIcons.some((preset) => preset.icon === icon))
      fail("請選擇有效的職業圖示");
    const rawEmoji = p.discordEmoji ?? old?.discordEmoji ?? "";
    let discordEmoji =
      typeof rawEmoji === "string" ? rawEmoji.trim() : rawEmoji;
    const shortName =
      typeof discordEmoji === "string" &&
      discordEmoji.match(emojiNamePattern)?.[1];
    if (shortName) {
      const matches = (s.discordEmojis || []).filter(
        (e) => e.name === shortName,
      );
      if (matches.length !== 1)
        fail(
          matches.length
            ? "有多個同名貼圖，請使用完整代碼指定"
            : `找不到 :${shortName}:，請確認名稱與大小寫，並已將機器人加入貼圖所在伺服器`,
        );
      const emoji = matches[0];
      discordEmoji = `<${emoji.animated ? "a" : ""}:${emoji.name}:${emoji.id}>`;
    }
    if (
      typeof discordEmoji !== "string" ||
      (discordEmoji &&
        !/^<a?:[A-Za-z0-9_]{2,32}:\d{17,20}>$/.test(discordEmoji))
    )
      fail("請填入 :Swordsman: 這類表情名稱，或完整貼圖代碼；留白可清除");
    const item = { id: old?.id || id(), name, icon, discordEmoji };
    if (old) Object.assign(old, item);
    else s.professions.push(item);
    return old ? undefined : item.id;
  }
  if (type === "profession.delete") {
    admin();
    s.professions = s.professions.filter((x) => x.id !== p.id);
    for (const c of s.characters)
      if (c.professionId === p.id) c.professionId = "";
    return;
  }
  if (type === "user.save") {
    admin();
    const old = p.id ? s.users.find((x) => x.id === p.id) : null;
    if (p.id && !old) fail("找不到帳號");
    if (old && ["pending","rejected"].includes(reviewStatus(old))) fail("此帳號尚未通過審核",409);
    if (old?.admin && !isOwner(s, u))
      fail("只有主要管理員可以修改管理員帳號", 403);
    if (p.admin !== undefined && p.admin !== (old?.admin || false))
      fail("請透過管理員權限設定變更權限", 403);
    const username = text(p.username, "帳號", 30);
    if (
      s.users.some(
        (x) =>
          x.id !== p.id && x.username.toLowerCase() === username.toLowerCase(),
      )
    )
      fail("帳號已存在");
    const discordId = typeof p.discordId === "string" ? p.discordId.trim() : "";
    if (discordId && !/^\d{17,20}$/.test(discordId))
      fail("Discord ID 應為 17–20 位數字");
    if (
      discordId &&
      s.users.some((x) => x.id !== p.id && x.discordId === discordId)
    )
      fail("此 Discord ID 已綁定其他帳號");
    if (old?.admin && p.active === false) fail("不能停用管理員");
    const password = p.password
      ? hash(text(p.password, "密碼", 128))
      : old?.password;
    if (!password) fail("請輸入密碼");
    const item = {
      id: old?.id || id(),
      ...(!old && {createdAt:now}),
      ...(p.nickname !== undefined && {
        nickname: typeof p.nickname === "string" && !p.nickname.trim() ? "" : text(p.nickname, "暱稱", 30),
      }),
      username,
      discordId,
      password,
      admin: old?.admin || false,
      review: old?.review || "approved",
      active: p.active !== false,
      version: (old?.version || 0) + (p.password ? 1 : 0),
    };
    if (old) Object.assign(old, item);
    else s.users.push(item);
    return old ? undefined : item.id;
  }
  if (type === "dungeon.save") {
    admin();
    const item = {
      id: p.id || id(),
      name: text(p.name, "副本名稱"),
      max: number(p.max, "副本上限", 999),
    };
    const old = s.dungeons.find((x) => x.id === p.id);
    if (p.id && !old) fail("找不到副本");
    if (old) Object.assign(old, item);
    else s.dungeons.push(item);
    for (const c of s.characters)
      c.runs[item.id] = Math.min(c.runs[item.id] || 0, item.max);
    return old ? undefined : item.id;
  }
  if (type === "dungeon.delete") {
    admin();
    if (s.bounties.some((b) => b.dungeonId === p.id))
      fail("此關卡仍有懸賞，請先移動或刪除懸賞");
    s.dungeons = s.dungeons.filter((x) => x.id !== p.id);
    for (const c of s.characters) delete c.runs[p.id];
    return;
  }
  if (type === "character.save") {
    const old = p.id
      ? owned(
          s.characters.find((x) => x.id === p.id),
          u,
        )
      : null;
    const ownerId = u.admin ? p.ownerId || old?.ownerId || u.id : u.id;
    if (!s.users.some((x) => x.id === ownerId && x.active))
      fail("角色擁有者不存在或已停用");
    const professionId = p.professionId ?? old?.professionId ?? "";
    if (professionId && !s.professions.some((x) => x.id === professionId))
      fail("職業不存在，請重新選擇");
    if (old && professionId !== old.professionId) {
      for (const raid of s.raids) {
        if (raid.settledAt || raid.startsAt <= now) continue;
        const index = raid.slots.findIndex(seat => seat?.characterId === old.id);
        if (index < 0) continue;
        const reason = raidRoleChangeError(raidView(s, raid).slots, index, { professionId });
        if (reason) fail("已報名的隊伍" + reason + "，請先調整排班", 409);
      }
    }
    const item = {
      id: old?.id || id(),
      ownerId,
      professionId,
      name: text(p.name, "角色名稱"),
      gear: raidCheckedGear(s,old,p.gear,now),
      runs: old?.runs || {},
      quantities: old?.quantities || {},
      week: periods(now).week,
    };
    if (old) Object.assign(old, item);
    else s.characters.push(item);
    return old ? undefined : item.id;
  }
  if (type === "character.gear") {
    const c = owned(
      s.characters.find((x) => x.id === p.id),
      u,
    );
    if (Object.hasOwn(p, "gear")) {
      if (Object.hasOwn(p, "slot") || Object.hasOwn(p, "grade"))
        fail("請擇一使用單一部位或多部位更新");
      if (!p.gear || !Object.keys(p.gear).length)
        fail("請至少選擇一個要更新的裝備部位");
      c.gear = raidCheckedGear(s,c,p.gear,now);
      return { id: c.id, gear: c.gear };
    }
    if (typeof p.slot !== "string") fail("裝備部位不正確");
    c.gear = raidCheckedGear(s,c,{ [p.slot]: p.grade },now);
    return;
  }
  if (type === "character.quickSave") {
    const c = owned(
      s.characters.find((x) => x.id === p.id),
      u,
    );
    const changes = {};
    for (const [field, edits] of Object.entries(p)) {
      if (field === "id" || field === "runGuards") continue;
      if (field === "details") {
        if (!edits || typeof edits !== "object" || !Object.keys(edits).length) fail("角色更新內容無效");
        for (const [key, value] of Object.entries(edits)) {
          if (key === "note") {
            if (typeof value !== "string" || value.length > 500) fail("角色備註最多 500 字");
          } else if (key === "raidOptIn") {
            if (typeof value !== "boolean") fail("公會安排設定無效");
          } else fail("角色更新欄位不正確");
          changes[key] = value;
        }
        continue;
      }
      if (!["gear", "runs", "quantities"].includes(field))
        fail("角色更新欄位不正確");
      if (
        !edits ||
        typeof edits !== "object" ||
        Array.isArray(edits) ||
        !Object.keys(edits).length
      )
        fail("角色更新內容無效");
      if (field === "gear") {
        changes.gear = raidCheckedGear(s,c,edits,now);
        continue;
      }
      const counts = { ...c[field] };
      for (const [key, value] of Object.entries(edits)) {
        if (field === "runs" && p.runGuards !== undefined) {
          const actual = { week:c.week, used:c.runs?.[key] ?? 0,
            reset:s.dungeons.find(d=>d.id===key)?.runsResetAt ?? 0 };
          const guard = p.runGuards?.[key];
          const wanted = dungeonCount(s, key, value, value === "complete");
          if (guard?.week !== actual.week || guard.reset !== actual.reset ||
              (guard.used !== actual.used && actual.used !== wanted)) {
            throw Object.assign(new Error("場次已變更或重置，請核對後再重試"), {
              status:409, runConflict:{key,actual}
            });
          }
        }
        counts[key] =
          field === "runs"
            ? dungeonCount(s, key, value, value === "complete")
            : quantityCount(s, key, value);
      }
      changes[field] = counts;
    }
    if (!Object.keys(changes).length) fail("請至少選擇一個要更新的角色欄位");
    Object.assign(c, changes);
    return {
      id: c.id,
      gear: applyGear(c.gear),
      quantities: c.quantities,
      ...(Object.hasOwn(changes, "raidOptIn") ? {raidOptIn:c.raidOptIn} : {}),
      ...(Object.hasOwn(changes, "note") ? {note:c.note} : {}),
      runs: c.runs,
      week: c.week,
    };
  }
  if (type === "character.delete") {
    owned(
      s.characters.find((x) => x.id === p.id),
      u,
    );
    s.characters = s.characters.filter((x) => x.id !== p.id);
    return;
  }
  if (type === "character.run" || type === "character.complete") {
    const c = owned(
      s.characters.find((x) => x.id === p.id),
      u,
    );
    c.runs[p.dungeonId] = dungeonCount(
      s,
      p.dungeonId,
      p.count,
      type === "character.complete",
    );
    return;
  }
  if (type === "listing.save") {
    const old = p.id
      ? owned(
          s.listings.find((x) => x.id === p.id),
          u,
        )
      : null;
    if (old?.soldId) fail("已售出物品不可修改");
    split(p.price, p.cost, p.taxed, p.participants);
    if (
      p.participants.some(
        (uid) => !s.users.some((x) => x.id === uid && x.active),
      )
    )
      fail("參與者已停用或不存在");
    const item = {
      id: old?.id || id(),
      ownerId: old?.ownerId || u.id,
      name: text(p.name, "物品名稱"),
      price: p.price,
      cost: p.cost,
      costNote: costNote(p.costNote ?? old?.costNote),
      taxed: p.taxed,
      participants: p.participants,
      createdAt: old?.createdAt || now,
      soldId: null,
    };
    if (old) Object.assign(old, item);
    else s.listings.push(item);
    return;
  }
  if (type === "listing.delete") {
    const item = owned(
      s.listings.find((x) => x.id === p.id),
      u,
    );
    if (item.soldId) fail("已售出交易不可刪除");
    s.listings = s.listings.filter((x) => x.id !== p.id);
    return;
  }
  if (type === "listing.sell") {
    const item = owned(
      s.listings.find((x) => x.id === p.id),
      u,
    );
    if (item.soldId) return item.soldId;
    const result = split(item.price, item.cost, item.taxed, item.participants);
    const settlement = {
      id: id(),
      listingId: item.id,
      ownerId: item.ownerId,
      name: item.name,
      price: item.price,
      cost: item.cost,
      costNote: item.costNote || "",
      taxed: item.taxed,
      ...result,
      payouts: result.payouts.map((x) => ({
        ...x,
        claimedAt: x.userId === item.ownerId ? now : null,
        username: s.users.find((u) => u.id === x.userId).username,
      })),
      createdAt: now,
      completedAt: null,
      notification: "pending",
    };
    settlement.completedAt = settlement.payouts.every((x) => x.claimedAt)
      ? now
      : null;
    item.soldId = settlement.id;
    s.settlements.unshift(settlement);
    return settlement.id;
  }
  if (type === "settlement.claimAll") {
    if (!Array.isArray(p.claims) || p.claims.length === 0)
      fail("請選擇要一次結清的領取項目");
    const ids = new Set();
    const claims = p.claims.map((claim) => {
      if (!claim || typeof claim !== "object" || Array.isArray(claim))
        fail("領取項目格式不正確");
      const settlementId = text(claim.id, "結算編號");
      if (settlementId !== claim.id || ids.has(settlementId))
        fail("結算編號不可空白或重複");
      ids.add(settlementId);
      return {
        id: settlementId,
        amount: number(claim.amount, "確認領取金額", Number.MAX_SAFE_INTEGER),
      };
    });
    // Check the complete confirmation snapshot before changing any payout.
    const targets = claims.map((claim) => {
      const item = s.settlements.find((x) => x.id === claim.id);
      const payout = item?.payouts.find((x) => x.userId === u.id);
      if (!payout || (!payout.claimedAt && payout.amount !== claim.amount))
        fail("結算資料已變更，請重新整理後再次確認一次結清的金額", 409);
      return { item, payout };
    });
    for (const { item, payout } of targets) {
      if (payout.claimedAt) continue;
      payout.claimedAt = now;
      item.completedAt = item.payouts.every((x) => x.claimedAt)
        ? item.completedAt || now
        : null;
    }
    return;
  }
  if (type === "settlement.claim") {
    const item = s.settlements.find((x) => x.id === p.id);
    if (!item) fail("結算不存在");
    if (!u.admin && u.id !== p.userId) fail("只能確認自己的領取狀態", 403);
    const payout = item.payouts.find((x) => x.userId === p.userId);
    if (!payout) fail("參與者不存在");
    payout.claimedAt =
      p.claimed === false && u.admin ? null : payout.claimedAt || now;
    item.completedAt = item.payouts.every((x) => x.claimedAt)
      ? item.completedAt || now
      : null;
    return;
  }
  if (type === "settlement.edit") {
    admin();
    const item = s.settlements.find((x) => x.id === p.id);
    if (!item) fail("結算不存在");
    if (item.payouts.some((x) => x.claimedAt))
      fail("已有領取紀錄，請先撤銷領取再修改金額");
    const result = split(
      p.price,
      p.cost,
      p.taxed,
      item.payouts.map((x) => x.userId),
    );
    Object.assign(item, {
      name: text(p.name, "物品名稱"),
      price: p.price,
      cost: p.cost,
      costNote: costNote(p.costNote ?? item.costNote),
      taxed: p.taxed,
      ...result,
      payouts: result.payouts.map((x, i) => ({
        ...x,
        username: item.payouts[i].username,
      })),
      notification: "pending",
    });
    item.discordClaimKey = id();
    delete item.discordMessage;
    return;
  }
  if (type === "settlement.delete") {
    admin();
    s.settlements = s.settlements.filter((x) => x.id !== p.id);
    s.listings = s.listings.filter((x) => x.soldId !== p.id);
    return;
  }
  if (type === "webhook.save") {
    admin();
    if (
      p.url &&
      !/^https:\/\/(?:discord\.com|discordapp\.com)\/api\/webhooks\/\d+\/[\w-]+$/.test(
        p.url,
      )
    )
      fail("請填入有效的 Discord Webhook URL");
    s.webhook = p.url || "";
    return;
  }
  if (type === "notification.retry") {
    const item = s.settlements.find((x) => x.id === p.id);
    owned(item, u);
    return item.id;
  }
  fail("不支援的操作");
}
