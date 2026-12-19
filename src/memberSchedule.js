// Match by character, but return every booking for the same account.
export function memberSchedules({users, roster, raids}, query) {
  const people = new Map();
  function person(id, username, nickname, guest = false) {
    if (!people.has(id)) people.set(id, {
      id, username, name: nickname || username, guest, characters: new Set(), bookings: [],
    });
    return people.get(id);
  }
  for (const u of users) {
    if (u.active) person(u.id, u.username, u.nickname);
  }
  for (const c of roster) {
    person(c.ownerId, c.username || c.name, null, c.guest).characters.add(c.name);
  }
  for (const raid of raids) {
    for (const seat of raid.slots) {
      if (!seat?.ownerId) continue;
      const entry = person(seat.ownerId, seat.username || seat.name, null, seat.guest);
      entry.characters.add(seat.name);
      entry.bookings.push({raid, character:seat.name});
    }
  }
  const q = query.trim().toLowerCase();
  return [...people.values()]
    .filter(p => [p.name, p.username, ...p.characters].some(v => v?.toLowerCase().includes(q)))
    .sort((a,b) => b.bookings.length - a.bookings.length || a.name.localeCompare(b.name,"zh-TW"));
}
