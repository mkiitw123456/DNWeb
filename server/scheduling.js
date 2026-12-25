import { fullLegend } from "../shared/gear.js";
import { createHash } from "node:crypto";
import { splitGold } from "../shared/dividends.js";
import { fail, id, text, reviewStatus } from "./domain.js";
import { isRaidLeader, periods, raidAvailability, raidRoleChangeError, raidRosterError, remainingRaidRuns, sameRaidPeriod } from "../shared/scheduling.js";
export function isOwner(s, u) {
  return !!u.admin && s.adminOwnerId === u.id;
}
export function deliveryRetryable(event, now = Date.now()) {
  return (
    ["failed", "unconfigured"].includes(event.status) ||
    (["pending", "sending"].includes(event.status) &&
      now - (event.attemptAt || event.createdAt) > 60000)
  );
}
function guestSlot(state, characterId) {
  const guest = state.raidGuests?.find(g => g.id === characterId);
  return guest ? { guest: true, characterId, ownerId: characterId, name: guest.name, username: guest.name, professionId: guest.professionId } : null;
}
export function raidView(s, r, admin = false) {
  const { previewReport, ...raid } = r;
  const recipients = previewReport && previewReport.revision === r.revision ? previewReport.members : null;
  return {
    ...raid,
    ...(Array.isArray(recipients) && {previewSummary:{
      delivered:recipients.filter(m => !m.reason).length, total:recipients.length, revision:r.revision,
    }}),
    ...(admin && previewReport && previewReport.revision === r.revision ? {previewReport:{revision:previewReport.revision, members:previewReport.members}} : {}),
    slots: r.slots.map((slot) => {
      if (!slot || slot.guest) return slot;
      const c = s.characters.find((c) => c.id === slot.characterId);
      const owner = s.users.find((u) => u.id === slot.ownerId);
      return {
        ...slot,
        ...(admin && c?.note ? {note:c.note} : {}),
        gear: c?.gear || slot.gear || {},
        name: c?.name || slot.name,
        professionId: c?.professionId ?? slot.professionId,
        username: owner?.username || slot.username,
        unavailable: !c || c.ownerId !== slot.ownerId || !owner?.active,
      };
    }),
  };
}
export function resetRunPreview(s, dungeonId, now = Date.now()) {
  const dungeon = s.dungeons.find(d => d.id === dungeonId);
  if (!dungeon) fail("找不到副本", 404);
  const {week} = periods(now);
  const used = s.characters.filter(c => c.week === week && c.runs?.[dungeonId] > 0)
    .map(c => [c.id, c.runs[dungeonId]]).sort();
  return {
    name:dungeon.name, count:used.length,
    stamp:createHash("sha256").update(JSON.stringify([week, dungeonId, dungeon.name, used])).digest("hex"),
  };
}

export function dividendView(groups, viewer) {
  return (groups || []).filter(group => viewer.admin ||
    group.members.some(m => m.ownerId === viewer.id)).map(group => ({
    id: group.id, dungeonName: group.dungeonName, startsAt: group.startsAt,
    members: group.members.map(m => m.name),
    items: group.items.map(({id, name, sale, status, attemptAt, receipts}) => ({
      ...(sale && {legacy:!sale.trackReceipts, received:group.members.map((_,i) => receipts?.[i]?.at || null)}),
      id, name, sale, status,
      retry: !!viewer.admin && !!sale && deliveryRetryable({status, attemptAt}),
    })),
  }));
}

function dividendAction(s, u, type, p, now) {
  const group = s.dividends?.find(g => g.id === p.id);
  const item = group?.items.find(i => i.id === p.itemId);
  if (!item) fail("找不到分紅物品", 404);
  if (type === "dividend.receive") {
    const i = p.index;
    if (!item.sale || !Number.isInteger(i) || !group.members[i] || typeof p.received !== "boolean")
      fail("請選擇已售出物品及領取人");
    const receipt = item.receipts?.[i];
    if (!!receipt === p.received || (receipt?.at || null) !== p.previous)
      fail("領取紀錄已變更，請更新後再確認", 409);
    item.receipts ??= {};
    if (p.received) item.receipts[i] = {at:now, by:u.id};
    else delete item.receipts[i];
    const content = [
      "【分紅" + (p.received ? "已領取" : "更正為未領取") + "】" + escape(group.members[i].name),
      escape(group.dungeonName) + " · <t:" + Math.floor(group.startsAt/1000) + ":f>",
      escape(item.name) + " · " + item.sale.share.toLocaleString("zh-TW") + " 金幣",
      "登記人：" + escape(u.nickname || u.username),
    ].join("\n");
    queueDelivery(s, "important", {content, allowed_mentions:{parse:[]}}, {actorId:u.id, targetId:group.id}, now);
    return true;
  }
  if (type === "dividend.sell") {
    if (item.sale) fail("此物品已售出，請更新清單", 409);
    const split = splitGold(p.amount);
    if (!split) fail("請輸入 1 到 1 兆的整數金額");
    item.sale = {...split, soldAt:now, trackReceipts:true};
    item.soldBy = u.id;
  } else if (!item.sale || !deliveryRetryable(item, now)) {
    fail("目前無法重送通知", 409);
  }
  const mentions = new Set();
  function tag(id) {
    const discord = s.users.find(x => x.id === id && x.active)?.discordId;
    if (!/^\d{17,20}$/.test(discord)) return "";
    mentions.add(discord);
    return "<@" + discord + ">";
  }
  const contact = tag(s.adminOwnerId) || tag(item.soldBy);
  const names = group.members.map(m => [tag(m.ownerId), escape(m.name)].filter(Boolean).join(" "));
  const {amount, donation, share, remainder} = item.sale;
  const gold = n => n.toLocaleString("zh-TW");
  const content = [
    "【出團分紅】" + escape(group.dungeonName) + " · <t:" + Math.floor(group.startsAt / 1000) + ":f>",
    escape(item.name) + " 已售出，實收 " + gold(amount) + " 金幣",
    "公會捐款（5%）" + gold(donation) + " · 零頭 " + gold(remainder),
    "每人可領 **" + gold(share) + "** 金幣，請找管理員領取。" + contact,
    ...names,
    group.members.length < 8 && "另有 " + (8 - group.members.length) + " 份空位未分配",
  ].filter(Boolean).join("\n");
  item.status = "pending";
  item.attemptAt = now;
  item.eventId = queueDelivery(s, "raid", {
    content, allowed_mentions: {parse:[], users:[...mentions]},
  }, {dividendId:group.id, itemId:item.id}, now);
  return true;
}

// Stage both seat changes on copies inside the same transaction. A failed
// check on either roster leaves both originals and their RSVP keys intact.
function transferSeat(s, u, p, now) {
  const from = s.raids.find(r => r.id === p.fromId);
  const to = s.raids.find(r => r.id === p.id);
  if (!from || !to || from === to || !sameRaidPeriod(from, to))
    fail("只能換到同一週、同一副本的其他隊伍", 409);
  if (from.revision !== p.fromRevision || to.revision !== p.revision)
    fail("隊伍已更新，請重新確認兩團的時間和名單", 409);
  const index = from.slots.findIndex(slot => slot && !slot.guest &&
    slot.ownerId === u.id && slot.characterId === p.characterId);
  if (index < 0) fail("只能換自己已報名的角色", 403);

  const source = structuredClone(from), target = structuredClone(to);
  const staged = {...s, raids:s.raids.map(r => r === from ? source : r === to ? target : r)};
  schedulingAction(staged, u, "raid.seat", {
    selfService:true, id:from.id, revision:from.revision, startsAt:from.startsAt,
    dungeonId:from.dungeonId, index, characterId:null,
  }, now);
  schedulingAction(staged, u, "raid.seat", {
    selfService:true, id:to.id, revision:to.revision, startsAt:p.startsAt,
    dungeonId:p.dungeonId, characterId:p.characterId,
  }, now);
  Object.assign(from, source);
  Object.assign(to, target);
  return true;
}

export function schedulingAction(s, u, type, p, now) {
  if (
    !["dividend.sell", "dividend.retry", "dividend.receive", "dungeon.resetRuns"].includes(type) &&
    !type.startsWith("raid.") &&
    !type.startsWith("raidTemplate.") &&
    !["user.role", "discordSettings.save", "delivery.retry"].includes(type)
  )
    return false;
  if (type === "raid.transfer") return transferSeat(s, u, p, now);
  const rescheduling = type === "raid.reschedule";
  const selfSeat = type === "raid.seat" && p.selfService === true;
  const memberEdit = !u.admin && type === "raid.save" && !!p.id;
  const memberAction = type === "raid.notify" || type === "raid.settle" || memberEdit;
  if (!u.admin && !selfSeat && !rescheduling && !memberAction) {
    const leader = type === "raid.save" && !p.id && Array.isArray(p.slots) &&
      s.characters.find(c => c.id === p.slots[0] && c.ownerId === u.id);
    if (!leader || leader.professionId !== "paladin" || p.slots.slice(1).some(id => id !== null))
      fail("一般成員只能用自己的賢者開團，其他席位留給團員加入", 403);
  }
  if (type === "dungeon.resetRuns") {
    const preview = resetRunPreview(s, p.id, now);
    if (preview.stamp !== p.stamp) fail("場次已變動，請重新確認歸零範圍", 409);
    s.dungeons.find(d => d.id === p.id).runsResetAt = now;
    for (const c of s.characters) {
      if (c.runs?.[p.id]) c.runs[p.id] = 0;
    }
    for (const raid of s.raids) {
      if (raid.dungeonId !== p.id || raid.settledAt) continue;
      for (const seat of raid.slots) if (seat && !seat.guest) seat.usedAtBooking = 0;
    }
    return true;
  }
  if (type.startsWith("dividend.")) return dividendAction(s, u, type, p, now);
  if (type === "raid.guestAdd") {
    const name = text(p.name, "臨時人員名稱", 40);
    const professionId = p.professionId || "";
    if (professionId && !s.professions.some(job => job.id === professionId)) fail("職業不存在");
    s.raidGuests ??= [];
    if (s.raidGuests.some(g => g.name.toLowerCase() === name.toLowerCase())) fail("已有相同名稱的臨時人員");
    s.raidGuests.push({id: id(), name, professionId});
    return true;
  }
  if (type === "raidTemplate.save") {
    const raid = s.raids.find((r) => r.id === p.raidId);
    if (!raid) fail("找不到要儲存的出團名單", 404);
    if (p.revision !== raid.revision) fail("排班已更新，請重新儲存範本", 409);
    const name = text(p.name, "範本名稱", 60);
    if (
      s.raidTemplates.some((t) => t.name.toLowerCase() === name.toLowerCase())
    )
      fail("範本名稱已存在，請使用其他名稱");
    if (s.raidTemplates.length >= 100)
      fail("最多儲存 100 個常用名單，請先刪除不需要的範本");
    s.raidTemplates.push({
      id: id(),
      name,
      dungeonId: raid.dungeonId,
      dungeonName: raid.dungeonName,
      slots: raid.slots.map((x) => x?.characterId || null),
      createdAt: now,
    });
    return true;
  }
  if (type === "raidTemplate.delete") {
    s.raidTemplates = s.raidTemplates.filter((t) => t.id !== p.id);
    return true;
  }
  if (type === "user.role") {
    if (!isOwner(s, u)) fail("只有主要管理員可以授予或撤銷管理員權限", 403);
    const target = s.users.find((x) => x.id === p.id);
    if (!target || !target.active) fail("帳號不存在或已停用", 404);
    if (target.id === s.adminOwnerId) fail("不能變更主要管理員權限");
    if (typeof p.admin !== "boolean") fail("權限設定不正確");
    if (reviewStatus(target) !== "approved") fail("請先完成人工審核",409);
    target.review = "approved";
    target.admin = p.admin;
    return true;
  }
  if (type === "discordSettings.save") {
    if (!["log", "important", "raid", "casino", "collection"].includes(p.channel))
      fail("通知類型不正確");
    if (
      typeof p.url !== "string" ||
      (p.url &&
        !/^https:\/\/(?:discord\.com|discordapp\.com)\/api\/webhooks\/\d{17,20}\/[\w-]+$/.test(
          p.url,
        ))
    )
      fail("請填入有效的 Discord Webhook URL");
    s.discordWebhooks[p.channel] = p.url;
    return true;
  }
  if (type === "delivery.retry") {
    const event = s.deliveries.find((x) => x.id === p.id);
    if (!event || !["log", "important", "casino", "collection"].includes(event.channel))
      fail("找不到通知紀錄", 404);
    if (!deliveryRetryable(event, now)) fail("此通知不需要重試");
    event.status = "pending";
    return true;
  }
  const old = p.id ? s.raids.find((r) => r.id === p.id) : null;
  if (p.id && !old) fail("找不到出團排班", 404);
  if (type === "raid.note") {
    if (!old) fail("找不到出團排班", 404);
    if (typeof p.note !== "string" || p.note.length > 300) fail("備註最多 300 字");
    if (p.previous !== (old.note || "")) fail("備註已被其他管理員更新，請重新開啟確認", 409);
    old.note = p.note.trim();
    old.updatedAt = now;
    return true;
  }
  if (rescheduling) {
    if (!old || !isRaidLeader(raidView(s, old).slots, u.id))
      fail("只有本團帶隊的賢者可以修改時間", 403);
    if (old.startsAt <= now) fail("已開團，不能再修改時間", 409);
    // Only the timestamp comes from the leader. Revalidate the stored roster
    // against the new week's reservations exactly as for an admin edit.
    p = {id:old.id, revision:p.revision, startsAt:p.startsAt, dungeonId:old.dungeonId,
      slots:old.slots.map(slot => slot?.characterId ?? null)};
  }
  if (selfSeat) {
    if (!old || old.startsAt !== p.startsAt || old.dungeonId !== p.dungeonId || old.startsAt <= now)
      fail("出團時間或副本已變更，或已開團",409);
    if (p.characterId === null) {
      if (!Number.isInteger(p.index) || old.slots[p.index]?.ownerId !== u.id)
        fail("無法退出此席位，請聯絡管理員",403);
      if (isRaidLeader(raidView(s, old).slots, u.id))
        fail("帶隊賢者無法自行退出或換車，請聯絡管理員",403);
    } else {
      if (!s.characters.some(c => c.id === p.characterId && c.ownerId === u.id))
        fail("只能選擇自己的角色",403);
      if (old.slots.some(slot => slot?.ownerId === u.id)) fail("你已在這一團",409);
      // Allocate on the locked roster, never overwrite the client's old seat.
      p.index = old.slots.findIndex(slot => !slot);
      if (p.index === -1) fail("此團已滿，請選擇其他隊伍",409);
    }
  }
  if (old && !(selfSeat && p.characterId !== null) && p.revision !== old.revision)
    fail("排班已被更新，請重新開啟後再操作", 409);
  if (
    old &&
    s.deliveries.some(
      (e) =>
        e.raidId === old.id &&
        ["pending", "sending"].includes(e.status) &&
        now - (e.attemptAt || e.createdAt) < 60000,
    )
  )
    fail("通知傳送中，請稍後再修改", 409);
  if (old?.settledAt) fail("此團已結算", 409);
  if (memberEdit) {
    // Members edit the departure and dungeon only. Seat changes still go
    // through self-service or the administrator's roster editor.
    const slots = old.slots.map(slot => slot?.characterId ?? null);
    if (p.slots !== undefined && (!Array.isArray(p.slots) || p.slots.length !== slots.length ||
        slots.some((id,index) => p.slots[index] !== id)))
      fail("調整其他成員的座位需要管理員權限", 403);
    p = {...p, slots};
  }
  if (type === "raid.settle") {
    if (!old) fail("找不到出團排班", 404);
    if (now < old.startsAt) fail("尚未到出團時間");
    if (periods(now).week !== periods(old.startsAt).week) fail("此團屬於已重置的週次，無法扣除本週場次");
    const dungeon = s.dungeons.find(d => d.id === old.dungeonId);
    if (!dungeon) fail("副本已移除");
    const members = raidView(s, old).slots.filter(Boolean);
    if (!members.length) fail("請先加入出團成員");
    const drops = p.drops ?? [];
    if (!Array.isArray(drops) || drops.length > 20) fail("每團最多登記 20 件掉落物");
    const items = drops.map(name => ({id:id(), name:text(name, "物品名稱", 60)}));
    const charged = [];
    const review = [];
    for (const slot of members) {
      if (slot.guest) continue;
      if (slot.unavailable) fail(slot.name + " 已停用，請先調整名單", 409);
      const c = s.characters.find(c => c.id === slot.characterId);
      const used = dungeon.max - remainingRaidRuns(c, dungeon, old.startsAt);
      if (used >= dungeon.max || used > (slot.usedAtBooking ?? 0)) {
        review.push({id:c.id, name:c.name, used});
      } else {
        charged.push(c);
      }
    }
    const acknowledged = p.skipUsed ?? {};
    if (review.length !== Object.keys(acknowledged).length ||
        review.some(item => acknowledged[item.id] !== item.used)) {
      throw Object.assign(new Error("請確認已登記場次的角色"), {status:409, raidSettlementReview:review});
    }
    for (const c of charged) {
      c.runs[dungeon.id] = (c.runs[dungeon.id] || 0) + 1;
    }
    // Account for this completed run in every other booking for the same character.
    for (const {id:characterId} of [...charged, ...review]) {
      for (const raid of s.raids) {
        if (raid === old || raid.settledAt || raid.dungeonId !== dungeon.id ||
            periods(raid.startsAt).week !== periods(old.startsAt).week) continue;
        const seat = raid.slots.find(seat => seat?.characterId === characterId);
        if (seat) seat.usedAtBooking = (seat.usedAtBooking ?? 0) + 1;
      }
    }
    if (items.length) {
      s.dividends ??= [];
      s.dividends.unshift({
        id: old.id, dungeonName: old.dungeonName, startsAt: old.startsAt,
        members: members.map(m => ({name:m.name, ownerId:m.guest ? null : m.ownerId})),
        items,
      });
    }
    old.skippedCharges = review.map(item => item.id);
    old.settledAt = now;
    old.settledBy = u.id;
    old.revision++;
    return true;
  }
  if (type === "raid.seat") {
    if (!old || !Number.isInteger(p.index) || p.index < 0 || p.index >= 8) fail("位置無效");
    let slot = guestSlot(s, p.characterId);
    if (slot && old.slots.some((other,i) => i !== p.index && other?.characterId === slot.characterId))
      fail("同一臨時人員每團限選一次");
    if (!slot && p.characterId !== null) {
      const c = s.characters.find(c => c.id === p.characterId);
      const owner = c && s.users.find(u => u.id === c.ownerId && u.active);
      const dungeon = s.dungeons.find(d => d.id === old.dungeonId);
      if (!selfSeat && !p.includeAll && owner && c.raidOptIn !== true && old.slots[p.index]?.characterId !== c.id) fail("此角色尚未開啟公會安排", 409);
      if (!owner || !remainingRaidRuns(c, dungeon, old.startsAt)) fail("角色無法出團", 409);
      const availability = raidAvailability(c, dungeon, old.startsAt, s.raids, old.id);
      if (!availability.remaining) fail(c.name + " " + availability.reservedBy, 409);
      if (old.slots.some((s,i) => i !== p.index && s?.ownerId === owner.id)) fail("同一帳號每團限一位角色");
      if (fullLegend(c) && old.slots.filter((x,i) => i !== p.index && x && !x.guest &&
          fullLegend(s.characters.find(other => other.id === x.characterId))).length >= 3)
        fail("全身 L 名額已滿（每團最多 3 人）",409);
      slot = {usedAtBooking:dungeon.max - remainingRaidRuns(c,dungeon,old.startsAt),characterId:c.id, ownerId:owner.id, username:owner.username, name:c.name, professionId:c.professionId};
    }
    // Check the actual locked roster, including guests and any previous join
    // that took another seat since this member opened the picker.
    if (slot) {
      const reason = raidRoleChangeError(raidView(s, old).slots, p.index, slot);
      if (reason) fail(reason, 409);
    }
    if (slot && slot.characterId === old.slots[p.index]?.characterId && old.slots[p.index].rsvp)
      slot.rsvp = old.slots[p.index].rsvp;
    if (slot && old.declines) old.declines = old.declines.filter(d => d.ownerId !== slot.ownerId);
    old.slots[p.index] = slot;
    old.revision++;
    old.updatedAt = now;
    old.notification = "unsent";
    return true;
  }
  if (type === "raid.save" || rescheduling) {
    const startsAt = Date.parse(p.startsAt);
    if (rescheduling && (typeof p.startsAt !== "string" || startsAt <= now || startsAt === old.startsAt))
      fail("請選擇新的未來出團時間");
    if (
      !Number.isFinite(startsAt) ||
      startsAt < now - 60000 ||
      startsAt > now + 366 * 86400000
    )
      fail("請選擇未來一年內的出團時間");
    if (!old && p.submissionId !== undefined) {
      if (typeof p.submissionId !== "string" || !/^[a-f0-9-]{36}$/i.test(p.submissionId)) fail("排班表單已失效");
      const previous = s.raids.find(r => r.createdBy === u.id && r.submissionId === p.submissionId);
      if (previous) {
        const same = previous.dungeonId === p.dungeonId && previous.startsAt === startsAt &&
          JSON.stringify(previous.slots.map(slot => slot?.characterId ?? null)) === JSON.stringify(p.slots);
        if (!same) fail("此排班已建立，請從名單開啟編輯", 409);
        return true;
      }
    }
    const dungeon = s.dungeons.find((d) => d.id === p.dungeonId);
    if (!dungeon) fail("請選擇副本");
    if (!Array.isArray(p.slots) || p.slots.length !== 8)
      fail("排班必須包含八個位置");
    const owners = new Set();
    let legendCount = 0;
    const slots = p.slots.map((characterId, index) => {
      if (characterId === null) return null;
      const guest = guestSlot(s, characterId);
      if (guest) {
        if (owners.has(characterId)) fail("同一臨時人員每團限選一次");
        owners.add(characterId);
        return guest;
      }
      const c = s.characters.find((c) => c.id === characterId);
      const owner = c && s.users.find((x) => x.id === c.ownerId && x.active);
      if (!c || !owner) fail("角色已刪除或帳號已停用，請重新選擇");
      if (fullLegend(c) && ++legendCount > 3) fail("每團最多 3 位全身 L 角色",409);
      if (u.admin && !p.includeAll && c.raidOptIn !== true && old?.slots[index]?.characterId !== c.id) fail("此角色尚未開啟公會安排", 409);
      if (!remainingRaidRuns(c, dungeon, startsAt)) fail(`${c.name} 的「${dungeon.name}」場次已用完，請更換角色`, 409);
      const availability = raidAvailability(c, dungeon, startsAt, s.raids, old?.id);
      if (!availability.remaining) fail(c.name + " " + availability.reservedBy, 409);
      if (owners.has(owner.id)) fail("同一帳號每團只能安排一個角色");
      owners.add(owner.id);
      const previous = old?.startsAt === startsAt && old.dungeonId === dungeon.id
        ? old.slots.find(seat => seat?.characterId === characterId) : null;
      return {
        characterId: c.id,
        ...(previous?.rsvp && {rsvp:previous.rsvp}),
        usedAtBooking: old?.dungeonId === dungeon.id && periods(old.startsAt).week === periods(startsAt).week &&
          old.slots.some(seat => seat?.characterId === c.id)
          ? old.slots.find(seat => seat?.characterId === c.id).usedAtBooking ?? 0
          : dungeon.max - remainingRaidRuns(c, dungeon, startsAt),
        ownerId: owner.id,
        name: c.name,
        username: owner.username,
        professionId: c.professionId || "",
      };
    });
    const roleError = raidRosterError(slots, old?.slots);
    if (roleError) fail(roleError, 409);
    const raid = {
      id: old?.id || id(),
      ...(!old && p.submissionId ? { submissionId: p.submissionId } : {}),
      startsAt,
      dungeonId: dungeon.id,
      dungeonName: dungeon.name,
      slots,
      revision: (old?.revision || 0) + 1,
      createdBy: old?.createdBy || u.id,
      createdAt: old?.createdAt || now,
      updatedAt: now,
      notification: "unsent",
    };
    if (old && (old.startsAt !== startsAt || old.dungeonId !== dungeon.id)) {
      // Ignore historical DM receipts for the old time, including legacy
      // notifications without interactive RSVP keys.
      old.invitedOwners = [...owners];
      delete old.previewReport;
      delete old.notificationEventId;
      delete old.notifiedAt;
      delete old.notificationAt;
      delete old.joinNow;
    }
    if (old?.declines) old.declines = old.declines.filter(d => !owners.has(d.ownerId));
    if (old) Object.assign(old, raid);
    else s.raids.push(raid);
    return true;
  }
  if (!old) fail("找不到出團排班", 404);
  if (type === "raid.delete") {
    s.raids = s.raids.filter((r) => r.id !== old.id);
    return true;
  }
  if (type === "raid.notify") {
    const joinNow = p.joinNow === true;
    if (!joinNow && old.startsAt < now) fail("出團時間已過，可改用「通知直接進隊」");
    const view = raidView(s, old);
    if (!view.slots.some(Boolean)) fail("請先安排至少一位成員");
    if (view.slots.some((x) => x?.unavailable))
      fail("部分角色已刪除或停用，請先更新名單");
    const dungeon = s.dungeons.find(d => d.id === old.dungeonId);
    for (const slot of view.slots.filter(slot => slot && !slot.guest)) {
      if (!remainingRaidRuns(s.characters.find(c => c.id === slot.characterId), dungeon, old.startsAt))
        fail(`${slot.name} 已無可用副本場次，請更新排班`, 409);
    }
    const delivered = new Set(old.previewReport?.deliveredOwnerIds || []);
    for (const member of old.previewReport?.members || []) {
      if (member.reason === "") delivered.add(member.ownerId);
    }
    // Older raids may also have successful previews from an earlier lineup.
    for (const event of s.deliveries) {
      if (event.raidId === old.id && event.status === "sent")
        for (const member of event.recipients || []) delivered.add(member.ownerId);
    }
    const recipients = joinNow ? null : view.slots.flatMap((slot, index) => {
      if (!slot) return [];
      const owner = s.users.find(user => user.id === slot.ownerId) || {id:slot.ownerId, username:slot.name};
      const seat = old.slots[index];
      const sent = delivered.has(owner.id);
      // Existing previews had no buttons. Keep their original delivery receipts.
      const previouslyInvited = old.invitedOwners?.includes(owner.id);
      const alreadySent = !!seat.rsvp?.sent || (sent && !previouslyInvited);
      if (!seat.guest && !alreadySent) {
        seat.rsvp ||= {key:id(), status:"pending"};
        old.invitedOwners ||= [];
        if (!previouslyInvited) old.invitedOwners.push(owner.id);
      }
      return {
        rsvpKey: seat.rsvp?.key,
        ownerId: owner.id,
        alreadySent,
        name: owner.nickname || owner.username,
        character: slot.name,
        discordId: owner.discordId || "",
      };
    });
    if (recipients) {
      old.previewReport = {...old.previewReport, deliveredOwnerIds:[...delivered]};
      if (recipients.every(member => member.alreadySent)) {
        old.previewReport.revision = old.revision;
        old.previewReport.members = recipients.map(({ownerId, name, character}) => ({ownerId, name, character, reason:""}));
        old.notification = "sent";
        old.joinNow = false;
        delete old.notificationEventId;
        return true;
      }
    }
    old.notificationEventId = queueDelivery(
      s,
      "raid",
      raidMessage(s, view, joinNow),
      { raidId: old.id, revision: old.revision, ...(recipients ? {recipients} : {}) },
      now,
    );
    old.joinNow = joinNow;
    old.notification = "pending";
    old.notificationAt = now;
    return true;
  }
  fail("不支援的排班操作");
}
const escape = (value) =>
  String(value)
    .replace(/[\\*_~`>|@<#\[\]]/g, "\\$&")
    .replace(/[\r\n]/g, " ");
export function raidMessage(s, r, joinNow = false) {
  if (!joinNow) {
    const local = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Taipei",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(r.startsAt);
    const names = r.slots.filter(Boolean).map(slot => {
      const profession = s.professions.find(p => p.id === slot.professionId);
      return `${escape(slot.name)}（${escape(profession?.name || "未設定職業")}）`;
    });
    return {
      content: `時間：${local}（台灣時間）\n副本：${escape(r.dungeonName)}\n團員：${names.join("、")}`,
      allowed_mentions: { parse: [] },
    };
  }
  const mentions = [
    ...new Set(
      r.slots
        .filter(Boolean)
        .map((slot) => s.users.find((u) => u.id === slot.ownerId)?.discordId)
        .filter((x) => /^\d{17,20}$/.test(x)),
    ),
  ];
  const rows = r.slots.map((slot, i) => {
    if (!slot) return `${i + 1}. 待補`;
    const profession = s.professions.find((p) => p.id === slot.professionId);
    const owner = s.users.find(u => u.id === slot.ownerId);
    const member = mentions.includes(owner?.discordId) ? `<@${owner.discordId}>` : escape(owner?.nickname || owner?.username || slot.username);
    return `${i + 1}. ${member} · ${escape(slot.name)} · ${profession?.discordEmoji || ""}${escape(profession?.name || "未設定職業")}`;
  });
  return {
    content: `直接進隊\n**${escape(r.dungeonName)}**\n${rows.join("\n")}`,
    allowed_mentions: { parse: [], users: mentions },
  };
}
export function queueDelivery(
  s,
  channel,
  message,
  extra = {},
  now = Date.now(),
) {
  const event = {
    id: id(),
    channel,
    message,
    ...extra,
    status: "pending",
    createdAt: now,
  };
  s.deliveries.push(event);
  // Keep a bounded audit history without removing in-flight notifications.
  s.deliveries = s.deliveries.filter(
    (e, i, a) =>
      i >= a.length - 30 ||
      (["pending", "sending"].includes(e.status) &&
        now - e.createdAt < 86400000),
  );
  return event.id;
}
export function audit(s, u, type, p, now = Date.now()) {
  const labels = {
    register: "建立帳號",
    "account.review": "審核帳號",
    login: "登入網站",
    logout: "登出網站",
    "user.delete": "刪除帳號",
    "user.discordApprove": "確認 Discord 身分",
    "profile.discordRequest": "申請 Discord 綁定",
    "activity.submit": "參與活動",
    "activity.adjust": "調整活動積分",
    "activity.config": "修改活動設定",
    "activity.profile": "修改遊戲暱稱",
    "profile.nickname": "修改顯示暱稱",
    "onboarding.tourComplete": "完成新手導覽",
    "onboarding.discordSkip": "稍後設定 Discord",
    "user.save": p.id ? "修改帳號" : "建立帳號",
    "character.save": p.id ? "修改角色" : "建立角色",
    "character.gear": "更新角色裝備階級",
    "character.quickSave": "更新角色資訊",
    "character.delete": "刪除角色",
    "character.run": "更新副本次數",
    "character.complete": "完成副本",
    "character.quantity": "更新數量",
    "raid.guestAdd": "新增排班臨時人員",
    "raidTemplate.save": "儲存常用出團名單",
    "raidTemplate.delete": "刪除常用出團名單",
    "raid.note": "修改出團備註",
    "raid.save": p.id ? "修改出團排班" : "建立出團排班",
    "dividend.sell": "登記分紅物品售出",
    "dividend.retry": "重送分紅通知",
    "raid.settle": "結算出團場次",
    "raid.seat": "調整出團成員",
    "raid.reschedule": "修改出團時間",
    "raid.transfer": "出團換車",
    "raid.delete": "刪除出團排班",
    "raid.notify": "發送出團通知",
    "user.role": "調整管理員權限",
    "profession.save": "修改職業",
    "dungeon.resetRuns": "全員副本場次歸零",
    "dungeon.save": "修改副本",
    "discordSettings.save": "更新通知設定",
    "season.save": "更新公會節慶設定",
    "listing.sell": "物品售出",
    "settlement.claim": "確認領取",
    "settlement.claimAll": "一次領取",
  };
  if (
    [
      "state",
      "activity.state",
      "dividend.receive", // A single dedicated TIP message is queued by dividendAction.
      "activity.history",
      "activity.report",
      "discord.members",
    ].includes(type)
  )
    return null;
  const name =
    (type === "dungeon.resetRuns" && s.dungeons.find(d => d.id === p.id)?.name) ||
    p.name ||
    p.username ||
    s.characters.find((c) => c.id === p.id)?.name ||
    s.users.find((x) => x.id === p.id)?.username ||
    s.raids.find((r) => r.id === p.id)?.dungeonName ||
    "";
  const message = {
    content: `【${labels[type] || type}】${escape(u.username)}${name ? " · " + escape(name) : ""}\n<t:${Math.floor(now / 1000)}:F>`,
    allowed_mentions: { parse: [] },
  };
  const logId = queueDelivery(
    s,
    "log",
    message,
    { actorId: u.id, targetId: p.id || "" },
    now,
  );
  if (
    type === "register" ||
    (u.admin &&
      ![
        "login",
        "logout",
        "activity.submit",
        "activity.profile",
        "profile.discordRequest",
      ].includes(type))
  )
    queueDelivery(
      s,
      "important",
      type === "register" && u.review === "pending" ? reviewNotice(s,u) : message,
      { actorId: u.id, targetId: p.id || "" },
      now,
    );
  return logId;
}

function reviewNotice(s, applicant) {
  return adminNotice(s, `帳號審核申請 · ${escape(applicant.username)}（Discord：${escape(applicant.discordName)}）\n請至管理後台的「人工審核」處理。`);
}

export function adminNotice(s, content) {
  const ids = [...new Set(s.users.filter(u => u.active && u.admin && /^\d{17,20}$/.test(u.discordId)).map(u=>u.discordId))];
  return {content:`${content} ${ids.map(id=>"<@"+id+">").join(" ")}`,
    allowed_mentions:{parse:[],users:ids}};
}
