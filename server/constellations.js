import { upgradedSoloTier } from "../shared/solo-upgrade.js";
import { createHash, randomInt } from "node:crypto";
import {
  constellations,
  constellationById,
  constellationsByTier,
  constellationTiers,
  tierById,
  tierFromRate,
} from "../shared/constellation-catalog.js";
import { fail, text } from "./domain.js";

export const STAR_DRAW_COST = 3;
export const STAR_FRAGMENT_DUST = 10;
export const STAR_LIGHT_DUST = 40;
export const STAR_DUPLICATE_DUST = 2;
export const STAR_COMPLETE_BONUS = 5;
export const STAR_PITY_LIMIT = 20;

const keyOf = (...parts) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex");
const receiptKey = (memberId, submissionId) =>
  `receipt_${keyOf(memberId, submissionId)}`;

function drawState(member, day) {
  const saved = member.starDraws;
  if (saved?.day !== day)
    return { day, free: false, paid: 0, total: 0 };
  return {
    day,
    free: saved.free === true,
    paid: Number.isSafeInteger(saved.paid) ? saved.paid : 0,
    total: Number.isSafeInteger(saved.total) ? saved.total : 0,
  };
}

function fragmentsOf(member) {
  const source = member.constellations || {};
  return Object.fromEntries(
    constellations
      .filter((c) => Number.isSafeInteger(source[c.id]) && source[c.id] > 0)
      .map((c) => [c.id, Math.min(source[c.id], c.need)]),
  );
}

const isLit = (fragments, c) => (fragments[c.id] || 0) >= c.need;

export function constellationView(day, member, checkedInToday = false) {
  const state = drawState(member, day);
  const fragments = fragmentsOf(member);
  return {
    day,
    cost: STAR_DRAW_COST,
    freeAvailable: !state.free && checkedInToday,
    freeUsed: state.free,
    paidUsed: state.paid,
    drawsToday: state.total,
    dust: Number.isSafeInteger(member.starDust) ? member.starDust : 0,
    pity: Number.isSafeInteger(member.starPity) ? member.starPity : 0,
    pityLimit: STAR_PITY_LIMIT,
    fragmentDust: STAR_FRAGMENT_DUST,
    lightDust: STAR_LIGHT_DUST,
    duplicateDust: STAR_DUPLICATE_DUST,
    completeBonus: STAR_COMPLETE_BONUS,
    litCount: constellations.filter((c) => isLit(fragments, c)).length,
    total: constellations.length,
    tiers: constellationTiers.map(({ id, name, rate, need, color }) => ({
      id, name, rate, need, color,
    })),
    entries: constellations.map((c) => ({
      id: c.id,
      name: c.name,
      tier: c.tier,
      need: c.need,
      color: tierById.get(c.tier).color,
      starMap: c.starMap,
      lore: c.lore,
      fragments: fragments[c.id] || 0,
      lit: isLit(fragments, c),
    })),
  };
}

function validateSubmission(p) {
  const submissionId = text(p.submissionId, "提交識別碼", 80);
  if (!/^[a-zA-Z0-9-]{8,80}$/.test(submissionId))
    fail("提交識別碼格式錯誤");
  return submissionId;
}

function recordFor({
  memberId, submissionId, title, summary, details, delta, before, after,
  createdAt, day, week, constellationId, kind, extra,
}) {
  return {
    id: keyOf(memberId, submissionId),
    memberId,
    activityId: kind,
    title,
    summary,
    resultDetails: details,
    delta,
    before,
    after,
    createdAt,
    day,
    week,
    contentId: constellationId,
    kind,
    ...extra,
    operatorId: memberId,
    expiresAt: createdAt + 35 * 86400000,
  };
}

function drawOutcome(member, guaranteeGold) {
  const pity = Number.isSafeInteger(member.starPity) ? member.starPity : 0;
  const turn = pity + 1;
  const milestone = turn % 5 === 0;
  const roll = randomInt(100) / 100;
  const forced = milestone || guaranteeGold;
  const baseTier = turn === STAR_PITY_LIMIT ? tierById.get("legend")
    : milestone ? tierById.get(roll < .9 ? "rare" : "legend")
    : guaranteeGold ? tierById.get("rare") : tierFromRate(roll);
  const tier = guaranteeGold ? baseTier : tierById.get(upgradedSoloTier(baseTier.id, randomInt(100)));
  const pool = constellationsByTier.get(tier.id);
  const fragments = fragmentsOf(member);
  const chosen = pool[randomInt(pool.length)];
  const current = fragments[chosen.id] || 0;
  const duplicate = current >= chosen.need;
  const dustDelta = duplicate ? STAR_DUPLICATE_DUST : 0;
  const bonus = !duplicate && current + 1 >= chosen.need ? STAR_COMPLETE_BONUS : 0;
  if (!duplicate) fragments[chosen.id] = current + 1;
  return {
    chosen,
    baseTier,
    tier,
    forced,
    duplicate,
    dustDelta,
    bonus,
    fragments,
    pity: turn % STAR_PITY_LIMIT,
    lit: !duplicate && current + 1 >= chosen.need,
  };
}

function exchangeOutcome(member, p) {
  const mode = p.mode === "light" ? "light" : "fragment";
  const constellationId = text(p.constellationId, "星座", 80);
  const chosen = constellationById.get(constellationId);
  if (!chosen) fail("找不到指定的星座", 404);
  if (chosen.tier === "ancient") fail("上古星卡只能透過抽卡蒐集", 409);
  const fragments = fragmentsOf(member);
  if (isLit(fragments, chosen)) fail("此星座已點亮", 409);
  const dust = Number.isSafeInteger(member.starDust) ? member.starDust : 0;
  const cost = mode === "light" ? STAR_LIGHT_DUST : STAR_FRAGMENT_DUST;
  if (dust < cost) fail("星塵不足，繼續觀星或抽到重複碎片吧", 409);
  const current = fragments[chosen.id] || 0;
  const next = mode === "light" ? chosen.need : current + 1;
  fragments[chosen.id] = next;
  return {
    mode,
    chosen,
    fragments,
    dustDelta: -cost,
    bonus: mode === "light" ? 0 : next >= chosen.need ? STAR_COMPLETE_BONUS : 0,
    lit: next >= chosen.need,
  };
}

export async function starAction(db, { type, user, member, day, week, p, now, checkedInToday = false }, notify = () => {}) {
  if (!user.active) fail("請重新登入", 401);
  const submissionId = validateSubmission(p);
  if (p.day !== day) fail("觀星日期已更新，請重新載入大廳", 409);
  const key = receiptKey(user.id, submissionId);
  const fingerprint = keyOf(type, p);
  const existing = await db.get(key);
  if (existing) {
    if (existing.fingerprint !== fingerprint)
      fail("同一提交識別碼不可用於不同操作", 409);
    return existing.result;
  }

  const state = drawState(member, day);
  const previous = member.total;
  const createdAt = Math.max(now, (member.lastRecordAt || 0) + 1);
  let outcome, delta, title, summary, details, kind, free = false;
  const cards = [];
  if (type === "star.draw") {
    const count = p.count === undefined ? 1 : p.count;
    if (![1, 10].includes(count) || (count === 10 && p.paid !== true)) fail("抽卡次數無效");
    if (p.paid === true) free = false;
    else {
      if (state.free) fail("今日免費觀星已用完，請使用星星觀星", 409);
      free = true;
    }
    if (free && !checkedInToday)
      fail("先完成今日公會簽到，即可免費觀星一次", 409);
    if (!free && previous < STAR_DRAW_COST * count) fail("星星不足，先去完成今日冒險吧", 409);
    if (free) state.free = true;
    else state.paid += count;
    let gold = 0, bonus = 0, dust = 0;
    for (let i = 0; i < count; i++) {
      const turn = (member.starPity || 0) + 1;
      const remaining = count - i;
      const milestones = Math.floor((turn + remaining - 1) / 5) - Math.floor((turn - 1) / 5);
      const guaranteeGold = count === 10 && turn % 5 !== 0 && remaining - milestones <= 2 - gold;
      state.total++;
      outcome = drawOutcome(member, guaranteeGold);
      member.constellations = outcome.fragments;
      member.starPity = outcome.pity;
      if (outcome.tier.id === "rare") gold++;
      bonus += outcome.bonus;
      dust += outcome.dustDelta;
      cards.push({ constellationId: outcome.chosen.id, constellationName: outcome.chosen.name,
        ...(outcome.baseTier.id !== outcome.tier.id ? {baseTier: outcome.baseTier.id} : {}),
        tier: outcome.tier.id, tierName: outcome.tier.name, fragments: outcome.fragments[outcome.chosen.id],
        need: outcome.chosen.need, duplicate: outcome.duplicate, forced: outcome.forced });
    }
    outcome = { ...outcome, bonus, dustDelta: dust };
    delta = (free ? 0 : -STAR_DRAW_COST * count) + bonus;
    kind = "starDraw";
    title = free ? "免費觀星" : "星星觀星";
    summary = outcome.duplicate
      ? `「${outcome.chosen.name}」碎片已滿，轉為星塵`
      : `抽到「${outcome.chosen.name}」碎片`;
    details = outcome.lit
      ? `${outcome.tier.name}星座「${outcome.chosen.name}」已點亮，回饋 ${outcome.bonus} 顆星星。`
      : `${outcome.chosen.lore}（${outcome.fragments[outcome.chosen.id] || 0} / ${outcome.chosen.need}）`;
    if (count === 10) {
      title = "星卡十連抽";
      summary = `十連抽 · ${gold} 張金卡、${cards.filter(c => c.tier === "legend").length} 張紅卡、${cards.filter(c => c.tier === "ancient").length} 張上古卡`;
      details = cards.map(c => c.constellationName).join("、");
    }
    member.drawCount = (member.drawCount || 0) + count;
    member.starDraws = state;
    member.starPity = outcome.pity;
  } else {
    outcome = exchangeOutcome(member, p);
    delta = outcome.bonus;
    kind = "starExchange";
    title = outcome.mode === "light" ? "星塵點亮星座" : "星塵兌換碎片";
    summary = `${outcome.mode === "light" ? "點亮" : "兌換碎片"}「${outcome.chosen.name}」`;
    details = outcome.mode === "light"
      ? `耗費 ${STAR_LIGHT_DUST} 星塵，直接點亮「${outcome.chosen.name}」。`
      : `耗費 ${STAR_FRAGMENT_DUST} 星塵，獲得「${outcome.chosen.name}」碎片。`;
  }

  member.constellations = outcome.fragments;
  member.starDust = (Number.isSafeInteger(member.starDust) ? member.starDust : 0) + outcome.dustDelta;
  member.total = previous + delta;
  member.lastRecordAt = createdAt;

  const result = {
    id: keyOf(user.id, submissionId),
    memberId: user.id,
    action: type === "star.draw" ? "draw" : "exchange",
    ...(cards.length === 10 ? { cards } : {}),
    kind,
    day,
    constellationId: outcome.chosen.id,
    constellationName: outcome.chosen.name,
    tier: outcome.tier?.id ?? tierById.get(outcome.chosen.tier).id,
    ...(outcome.baseTier && outcome.baseTier.id !== outcome.tier.id ? { baseTier: outcome.baseTier.id } : {}),
    tierName: outcome.tier?.name ?? tierById.get(outcome.chosen.tier).name,
    need: outcome.chosen.need,
    fragments: outcome.fragments[outcome.chosen.id] || 0,
    duplicate: !!outcome.duplicate,
    lit: !!outcome.lit,
    forced: !!outcome.forced,
    dustDelta: outcome.dustDelta,
    dust: member.starDust,
    bonusStars: outcome.bonus,
    delta,
    before: previous,
    after: member.total,
    free,
    pity: member.starPity || 0,
    summary,
    details,
  };
  const record = recordFor({
    memberId: user.id,
    submissionId,
    title,
    summary,
    details,
    delta,
    before: previous,
    after: member.total,
    createdAt,
    day,
    week,
    constellationId: outcome.chosen.id,
    kind,
    extra: {
      engagementCounted: true,
      dustDelta: outcome.dustDelta,
      bonusStars: outcome.bonus,
      duplicate: !!outcome.duplicate,
      lit: !!outcome.lit,
    },
  });
  db.set(`member_${user.id}`, member);
  db.set(`records/ledger/${record.id}`, record);
  db.set(key, {
    fingerprint,
    result,
    memberId: user.id,
    expiresAt: createdAt + 35 * 86400000,
  });
  const completed = type === "star.draw"
    ? cards.filter(c => !c.duplicate && c.fragments === c.need).map(c => c.constellationId)
    : outcome.lit ? [outcome.chosen.id] : [];
  if (cards.length || completed.length) notify({
    kind:cards.length ? "draw" : "exchange",
    ids:cards.length ? cards.map(c => c.constellationId) : completed,
    completed,
    complete:completed.length > 0 && constellations.every(c => isLit(outcome.fragments,c)),
  });
  return result;
}
