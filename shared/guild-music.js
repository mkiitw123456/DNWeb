export function httpsUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url;
  } catch {}
  return null;
}

export function guildMusic(track) {
  return {
    source: track?.source || "느린달팽이 @SlowSnails",
    sourceUrl: track?.sourceUrl || "https://www.youtube.com/watch?v=" + (track?.id || "kmK86I9dqnY"),
    audioUrl: track?.audioUrl || "",
  };
}
