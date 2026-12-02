export function upgradedSoloTier(baseTier, roll) {
  const outcomes = {
    common: [[10, "rare"], [13, "legend"], [14, "ancient"]],
    rare: [[5, "legend"], [7, "ancient"]],
    legend: [[3, "ancient"]],
  };
  return outcomes[baseTier]?.find(([upper]) => roll < upper)?.[1] ?? baseTier;
}
