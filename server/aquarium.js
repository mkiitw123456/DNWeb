import { dailyCheckInStars } from "../shared/check-in.js";
import { collectionTransaction } from "./activity-store.js";
import { fail } from "./domain.js";
import { randomInt } from "node:crypto";
import { drawFishSpecies, fishCatalog, fishById } from "../shared/fish-catalog.js";

const capacity = 24;
const currentTankKey = "aquarium_current";

export async function readAquarium(db, day, writing = false) {
  const current = await db.get(currentTankKey);
  if (current?.day === day) return current;
  if (writing && current?.day > day) fail("簽到日期已更新，請重新載入大廳",409);
  // Preserve the active tank on the first visit after upgrading the daily-key format.
  return current ? null : db.get(`aquarium_${day}`);
}

export function aquariumView(day, tank, today, member) {
  const totalCheckIns = tank?.totalCheckIns ?? 0;
  return {
    month: day.slice(0, 7),
    day,
    fishCount: Math.min(totalCheckIns, capacity),
    capacity,
    totalCheckIns,
    checkedInToday: today?.aquariumCheckedIn === true,
    todayFish: today?.fishSpecies ?? null,
    species: tank?.species ?? [],
    owners: tank?.owners ?? [],
    feeds: tank?.feeds ?? 0,
    collection: member?.fishCollection ?? {},
  };
}

export function checkInAquarium(user, day, dayKey, now, defaultMember, queue) {
  if (!user.active) fail("請重新登入", 401);
  return collectionTransaction(user,queue,
    async (db, notify) => {
      const memberKey = `member_${user.id}`;
      const [tank, today, savedMember] = await Promise.all([
        readAquarium(db,day,true),
        db.get(dayKey),
        db.get(memberKey),
      ]);
      const member = savedMember || defaultMember;
      if (today?.aquariumCheckedIn)
        return { ...aquariumView(day, tank, today, member), reward: 0, balance: member.total ?? 0, at: member.lastRecordAt ?? 0 };
      const id = drawFishSpecies(randomInt);
      const total = tank?.totalCheckIns ?? 0;
      const species = Array.from(
        { length: Math.min(capacity, total + 1) },
        (_, slot) => tank?.species?.[slot] ?? null,
      );
      const owners = Array.from({length:species.length}, (_,slot) => tank?.owners?.[slot] ?? null);
      owners[total % capacity] = user.nickname || member.nickname || user.username;
      const ownerIds = Array.from({length:species.length},(_,slot)=>tank?.ownerIds?.[slot] ?? null);
      ownerIds[total % capacity] = user.id;
      species[total % capacity] = id;
      const expiresAt = now + 35 * 86400000;
      const nextTank = {
        day,
        feeds: tank?.feeds ?? 0,
        totalCheckIns: total + 1,
        species,
        owners,
        ownerIds,
      };
      const nextDay = {
        counts: {},
        ...today,
        memberId: user.id,
        aquariumCheckedIn: true,
        checkInStars: dailyCheckInStars,
        engagementCounted: true,
        fishSpecies: id,
        expiresAt,
      };
      db.set(currentTankKey, nextTank);
      db.set(dayKey, nextDay);
      const nextMember = {
        ...member,
        total: (member.total ?? 0) + dailyCheckInStars,
        lastRecordAt: Math.max(now, (member.lastRecordAt ?? 0) + 1),
        checkIns: (member.checkIns || 0) + 1,
        fishCollection: {
          ...member.fishCollection,
          [id]: (member.fishCollection?.[id] ?? 0) + 1,
        },
      };
      db.set(memberKey, nextMember);
      notify({kind:"catch",ids:[id], complete:!member.fishCollection?.[id] &&
        fishCatalog.every(f => nextMember.fishCollection[f.id] > 0)});
      return { ...aquariumView(day, nextTank, nextDay, nextMember),
        reward: dailyCheckInStars, balance: nextMember.total, at: nextMember.lastRecordAt };
    },

  );
}

// The receipt, wallet and tank commit together, including on a serialization retry.
export function feedAquarium(user,day,id,now,roll = randomInt,queue) {
  return collectionTransaction(user,queue,async (db,notify) => {
    const receipt = "receipt_feed_"+id;
    const previous = await db.get(receipt);
    if (previous) return previous.result;
    const [tank,member] = await Promise.all([readAquarium(db,day,true), db.get("member_"+user.id)]);
    if (!tank?.totalCheckIns) fail("魚缸裡還沒有魚",409);
    if (!(member?.total >= 3)) fail("餵魚需要 3 顆星星",409);
    const before = Array.from({length:Math.min(capacity,tank.totalCheckIns)},(_,i)=>
      tank.species?.[i] ?? fishCatalog[(i + capacity*Math.floor((tank.totalCheckIns-1-i)/capacity))%4].id);
    const collection = {...member.fishCollection};
    const feedProgress = Math.min(15, (member.feedProgress || 0) + 1);
    const eligible = before.map((id, i) => i).filter(i => tank.ownerIds?.[i] === user.id &&
      fishCatalog.some(f => f.tier > fishById.get(before[i]).tier));
    const guaranteed = feedProgress === 15 && eligible.length ? eligible[roll(eligible.length)] : -1;
    const species = before.map((id,slot) => {
      if (tank.ownerIds?.[slot] !== user.id) return id;
      const current = fishById.get(id);
      const higher = fishCatalog.filter(f => f.tier > current.tier);
      if (!higher.length || (slot !== guaranteed && roll(100) >= 5)) return id;
      const evolved = higher[roll(higher.length)].id;
      collection[evolved] = (collection[evolved] ?? 0)+1;
      return evolved;
    });
    const pairs = species.flatMap((to,i) => to === before[i] ? [] : [before[i],to]);
    if (pairs.length) notify({kind:"evolve",ids:pairs,complete:
      fishCatalog.every(f => collection[f.id] > 0) && !fishCatalog.every(f => member.fishCollection?.[f.id] > 0)});
    const at = Math.max(now,(member.lastRecordAt || 0)+1);
    const feeds = (tank.feeds ?? 0)+1;
    const result = {id,day,at,before,species,feeds,owners:tank.owners ?? [],collection,totalCheckIns:tank.totalCheckIns,balance:member.total-3};
    db.set(currentTankKey,{...tank,day,species,feeds});
    db.set("member_"+user.id,{...member,feedCount:(member.feedCount || 0)+1,feedProgress:guaranteed >= 0 ? 0 : feedProgress,fishCollection:collection,total:result.balance,lastRecordAt:at});
    db.set(receipt,{engagementCounted:true,memberId:user.id,result,expiresAt:now+2*86400000});
    return result;
  });
}
