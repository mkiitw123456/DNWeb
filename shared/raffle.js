export const phases = ["加速", "等速", "減速"];
export function timings(entries) {
  const ticks = [200, 300, 500];
  for (const { phase, value } of entries) ticks[phase] += value;
  return ticks.map((t) => t / 100);
}

// Integral of a continuous speed curve. Units are seconds at cruise speed.
export function travel(seconds, [a, b, c]) {
  const t = Math.max(0, seconds);
  if (t < a) return (t * t) / (2 * a);
  if (t < a + b) return a / 2 + t - a;
  const tail = Math.min(c, t - a - b);
  return a / 2 + b + tail - (tail * tail) / (2 * c);
}

// Inverse of travel(), used to schedule each boundary hit on the audio clock.
export function crossingTime(distance, [a, b, c]) {
  if (distance < a / 2) return Math.sqrt(2 * a * distance);
  if (distance <= a / 2 + b) return distance + a / 2;
  const remaining = Math.max(0, a / 2 + b + c / 2 - distance);
  return a + b + c - Math.sqrt(2 * c * remaining);
}

export function outcome(round, seedHash) {
  const times = timings(round.entries);
  const distance = travel(Infinity, times);
  const random = parseInt(seedHash.slice(0, 12), 16) / 2 ** 48;
  const turns = 1.27 * distance + random;
  const size = round.players.length;
  const position = ((round.startAngle ?? 0) + turns) % 1;
  const index = (size - (Math.round(position * size) % size)) % size;
  return {
    turns,
    speed: turns / distance,
    winner: round.players[index],
    seconds: times.reduce((a, b) => a + b, 0),
  };
}

export function drawInput(round) {
  return JSON.stringify([
    round.secret,
    round.id,
    round.prizes[0],
    ...(round.startAngle == null ? [] : [round.startAngle]),
    round.players.map((p) => p.id),
    round.entries.map((e) => [e.id, e.phase, e.value]),
  ]);
}
