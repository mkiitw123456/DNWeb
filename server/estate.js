import { randomUUID } from "node:crypto";
import { activityTransaction } from "./activity-store.js";
import { readState } from "./store.js";
import { fail, reviewStatus } from "./domain.js";
import { dailyActivityPeriods } from "./activities.js";
import {
  emptyHouse,
  product,
  wearable,
  itemFor,
  rooms,
  crops,
  fieldCap,
  editable,
  validSpot,
} from "../shared/estate.js";

const newMember = (memberId) => ({
  memberId,
  nickname: "",
  count: 0,
  total: 0,
  lastAt: null,
});
function credit(db, m, delta, title, user, nonce, now) {
  const before = m.total;
  if (!Number.isSafeInteger(before) || before + delta < 0)
    fail("星星不足，可以和大家一起募捐", 409);
  const createdAt = Math.max(now, (m.lastRecordAt || 0) + 1);
  m.total += delta;
  m.lastRecordAt = createdAt;
  db.set("member_" + m.memberId, m);
  const id = "estate_" + nonce + "_" + m.memberId;
  db.set("records/ledger/" + id, {
    id,
    memberId: m.memberId,
    operatorId: user.id,
    kind: "estate",
    activityId: "estate",
    title,
    summary: title,
    delta,
    before,
    after: m.total,
    createdAt,
    affectsRanking: false,
    ...dailyActivityPeriods(now),
    expiresAt: createdAt + 35 * 86400000,
  });
}
const approved = (users) =>
  users
    .filter((u) => u.active && reviewStatus(u) === "approved")
    .map((u) => u.id);

// One snapshot per visitor, separate from furniture revisions.
export async function saveDeparture(user, player) {
  return activityTransaction(
    async (db) => {
      const key = "estate_departures",
        rows = (await db.get(key)) || [];
      const { id, name, room, x, y, wear, sid } = player;
      db.set(key, [
        { id, name, room, x, y, wear, sid, offline: true },
        ...rows.filter((u) => u.id !== id),
      ]);
    },
    { authenticatedUser: user },
  );
}
export function estateAction(user, p, now = Date.now()) {
  return activityTransaction((db) => estateTxn(db, user, p, now), {
    authenticatedUser: user,
  });
}
export async function estateTxn(db, user, p, now) {
  const { action, room, sku, nonce } = p;
  const recordId = randomUUID();
  const key = "estate_bag_" + user.id;
  const [stored, bag, m] = await Promise.all([
    db.get("estate_home"),
    db.get(key),
    db.estateBalance && !["buy", "donate"].includes(action)
      ? db.estateBalance(user.id)
      : db.get("member_" + user.id),
  ]);
  const house = stored || emptyHouse(),
    inventory = bag || { wear: {}, owned: [], version: 0 },
    member = m || newMember(user.id);
  if (inventory.wear.hat === "halo") {
    delete inventory.wear.hat;
    inventory.wear.accessory = "halo";
  }
  const view = () => ({
    house,
    inventory,
    total: member.total,
    lastRecordAt: member.lastRecordAt || 0,
    now,
  });
  if (action === "state")
    return {
      ...view(),
      departures: p.initial
        ? (await db.get("estate_departures")) || []
        : undefined,
    };
  if (
    typeof room !== "string" ||
    !Object.hasOwn(rooms, room) ||
    typeof nonce !== "string" ||
    !/^[a-f0-9-]{36}$/.test(nonce)
  )
    fail("無效操作");
  const personal =
    action === "body" ||
    (wearable(itemFor(sku)) && ["buy", "equip"].includes(action));
  const target = personal ? inventory : house;
  if (p.version !== target.version) fail("物品或進度剛更新，請再確認一次", 409);
  const item = product(house, room, sku);
  let note = "",
    reward = 0;
  if (action === "body") {
    if (!["female", "male"].includes(p.body)) fail("請選擇角色");
    inventory.wear.body = p.body;
    note = "已切換角色";
  } else if (action === "buy" || action === "donate") {
    if (!item?.price) fail("此項目無法購買");
    if (p.quotedPrice !== item.price)
      fail("售價已更新，請重新整理網頁後再確認", 409);
    const donate = action === "donate";
    if (donate && wearable(item)) fail("時裝只能自己購買");
    if (personal && inventory.owned.includes(sku)) fail("已擁有此造型");
    if (
      sku === "plot" &&
      house.items.filter((x) => x.sku === "plot").length >= fieldCap(house)
    )
      fail("農地已達上限，請先擴建後院");
    if (!personal && item.kind !== "expand" && house.items.length >= 300)
      fail("宅邸道具已達上限");
    const prior = house.funds[sku] || 0;
    if (!donate && sku === "plot" && prior)
      fail("農地募捐中，請改用募捐補足差額");
    if (!donate && item.kind === "expand" && prior)
      fail("擴建募捐中，請改用募捐補足差額");
    const amount = donate ? p.amount : item.price;
    if (
      !Number.isSafeInteger(amount) ||
      amount < 1 ||
      amount > item.price - (donate ? prior : 0)
    )
      fail("請輸入有效的星星數量");
    credit(
      db,
      member,
      -amount,
      (donate ? "募捐 · " : "購買 · ") + item.name,
      user,
      recordId,
      now,
    );
    if (personal) {
      inventory.owned.push(sku);
      inventory.wear[item.kind] = sku;
      note = "已購買並穿上" + item.name;
    } else if (donate && prior + amount < item.price) {
      house.funds[sku] = prior + amount;
      note = "已捐出 " + amount + " 星";
    } else {
      if (donate) delete house.funds[sku];
      if (item.kind === "expand") {
        house.levels[room]++;
        note = rooms[room] + "已擴建";
      } else {
        house.items.push({
          id: randomUUID(),
          sku,
          owner: donate ? null : user.id,
          room: null,
        });
        note = donate ? "募捐完成，已入公共倉庫" : "已購入，請選擇位置";
      }
    }
  } else if (action === "equip") {
    if (!personal || !inventory.owned.includes(sku)) fail("尚未取得這件造型");
    if (inventory.wear[item.kind] === sku) delete inventory.wear[item.kind];
    else inventory.wear[item.kind] = sku;
    note = "已更新造型";
  } else {
    const obj = house.items.find((o) => o.id === p.id);
    if (!obj) fail("找不到物件");
    if (action === "place" || action === "pack") {
      if (!editable(obj, user)) fail("只能更動自己的或公共的擺設", 403);
      if (obj.crop) fail("請先收成");
      if (action === "place") {
        if (obj.sku === "plot" && room !== "garden") fail("農地只能放在後院");
        if (!validSpot(house, room, obj.id, p.x, p.y))
          fail("位置被占用或為保留通道", 409);
        Object.assign(obj, { room, x: p.x, y: p.y, flip: !!p.flip });
        note = "已擺放";
      } else {
        obj.room = null;
        note = "已收回倉庫";
      }
    } else {
      if (obj.sku !== "plot" || obj.room !== "garden" || room !== "garden")
        fail("請選擇後院農地");
      if (action === "plant") {
        const crop = crops.find((c) => c.id === p.crop);
        if (!crop || obj.crop) fail("無法種植");
        obj.crop = {
          id: crop.id,
          start: now,
          end: now + crop.hours * 3600000,
          name: user.nickname || user.username,
          reward: crop.reward,
        };
        note = "種下了" + crop.name;
      } else if (action === "harvest") {
        if (!obj.crop || obj.crop.end > now) fail("作物仍在成長", 409);
        reward = obj.crop.reward;
        const title =
          "公會收成 · " + crops.find((c) => c.id === obj.crop.id).name;
        const ids = db.estateMembers
          ? await db.estateMembers()
          : await readState((s) => approved(s.users));
        if (!ids.includes(user.id)) fail("帳號狀態已變更", 403);
        if (db.estateGrant) {
          const result = await db.estateGrant(
            ids,
            reward,
            title,
            recordId,
            user.id,
            now,
            dailyActivityPeriods(now),
          );
          Object.assign(member, result);
        } else {
          const members = await Promise.all(
            ids.map(async (id) =>
              id === user.id
                ? member
                : (await db.get("member_" + id)) || newMember(id),
            ),
          );
          for (const m of members)
            credit(db, m, reward, title, user, recordId, now);
        }
        delete obj.crop;
        note = ids.length + " 位成員各收到 " + reward + " 星";
        house.harvest = {
          name: user.nickname || user.username,
          title,
          at: now,
          note,
        };
      } else fail("未知操作");
    }
  }
  target.version++;
  db.set(personal ? key : "estate_home", target);
  return { ...view(), personal, note, reward };
}
