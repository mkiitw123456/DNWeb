import { activityTransaction } from "./activity-store.js";
import { fail } from "./domain.js";
import { randomInt } from "node:crypto";
import { drawFishSpecies } from "../shared/fish-catalog.js";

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
    collection: member?.fishCollection ?? {},
  };
}

export function checkInAquarium(user, day, dayKey, now, defaultMember) {
  if (!user.active) fail("請重新登入", 401);
  return activityTransaction(
    async (db) => {
      const memberKey = `member_${user.id}`;
      const [tank, today, savedMember] = await Promise.all([
        readAquarium(db,day,true),
        db.get(dayKey),
        db.get(memberKey),
      ]);
      const member = savedMember || defaultMember;
      if (today?.aquariumCheckedIn)
        return aquariumView(day, tank, today, member);
      const id = drawFishSpecies(randomInt);
      const total = tank?.totalCheckIns ?? 0;
      const species = Array.from(
        { length: Math.min(capacity, total + 1) },
        (_, slot) => tank?.species?.[slot] ?? null,
      );
      const owners = Array.from({length:species.length}, (_,slot) => tank?.owners?.[slot] ?? null);
      owners[total % capacity] = user.nickname || member.nickname || user.username;
      species[total % capacity] = id;
      const expiresAt = now + 35 * 86400000;
      const nextTank = {
        day,
        totalCheckIns: total + 1,
        species,
        owners,
      };
      const nextDay = {
        counts: {},
        ...today,
        memberId: user.id,
        aquariumCheckedIn: true,
        fishSpecies: id,
        expiresAt,
      };
      db.set(currentTankKey, nextTank);
      db.set(dayKey, nextDay);
      const nextMember = {
        ...member,
        fishCollection: {
          ...member.fishCollection,
          [id]: (member.fishCollection?.[id] ?? 0) + 1,
        },
      };
      db.set(memberKey, nextMember);
      return aquariumView(day, nextTank, nextDay, nextMember);
    },
    { authenticatedUser: user },
  );
}
