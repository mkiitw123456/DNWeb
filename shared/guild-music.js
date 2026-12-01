export const defaultGuildMusic = { id: "kmK86I9dqnY", source: "느린달팽이 @SlowSnails" };

export function youtubeId(input) {
  try {
    const url = new URL(input);
    if (url.protocol !== "https:") return null;
    let id;
    if (url.hostname === "youtu.be") id = url.pathname.slice(1);
    else if (["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)) {
      id = url.pathname === "/watch" ? url.searchParams.get("v") : url.pathname.match(/^\/embed\/([^/]+)$/)?.[1];
    }
    return /^[\w-]{11}$/.test(id || "") ? id : null;
  } catch { return null; }
}
