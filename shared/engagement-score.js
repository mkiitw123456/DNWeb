export const defaultVoiceWeight = 90;

export function engagementScore(row, voiceWeight = defaultVoiceWeight) {
  if (!row.days) return null;
  const voice = Math.min(1, (row.voiceMs || 0) / (4 * 3600000 * (row.voiceDays ?? row.days)));
  const activities = [row.checkIns, row.feedCount, row.drawCount / 10, row.fortunes, row.adventures];
  const web = activities.reduce((total, count) => total + Math.min(1, (count || 0) / row.days), 0) / activities.length;
  return voice * voiceWeight + web * (100 - voiceWeight);
}
