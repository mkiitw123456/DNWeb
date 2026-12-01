import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX, ExternalLink } from "lucide-react";
import { defaultGuildMusic } from "../shared/guild-music.js";
import { Button, Field } from "./ui.jsx";
import "./guild-music.css";

const sourceUrl = id => "https://www.youtube.com/watch?v=" + id;
const volumeKey = "ddstar-music-volume";
let api;
function loadPlayer() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!api) api = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    window.onYouTubeIframeAPIReady = () => resolve(window.YT);
    script.onerror = () => { script.remove(); api = null; reject(new Error()); };
    document.head.append(script);
  });
  return api;
}

function MusicPlayer({ track }) {
  const host = useRef(null);
  const player = useRef(null);
  const [error, setError] = useState(false);
  const [volume, setVolume] = useState(() => {
    try {
      const saved = localStorage.getItem(volumeKey);
      if (saved !== null && Number.isFinite(Number(saved))) return Math.max(0, Math.min(100, Number(saved)));
    } catch {}
    return 25;
  });
  const latestVolume = useRef(volume);
  useEffect(() => {
    let active = true;
    loadPlayer().then(YT => {
      if (!active) return;
      const mount = document.createElement("div");
      host.current.replaceChildren(mount);
      player.current = new YT.Player(mount, {
        width: "100%", height: "100%", videoId: track.id,
        playerVars: { playsinline: 1, origin: location.origin },
        events: {
          onReady: ({target}) => {
            if (!active) return;
            target.setVolume(latestVolume.current);
            target.playVideo();
          },
          onError: () => { if (active) setError(true); },
        },
      });
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; player.current?.destroy(); player.current = null; };
  }, [track.id]);
  return <section className="guild-music-panel" aria-label="公會音樂">
    <div className="guild-music-video" ref={host} />
    {error && <p role="status">這支影片目前無法在站內播放，可點來源前往 YouTube。</p>}
    <label>音量 <input aria-label="公會音樂音量" type="range" min="0" max="100" value={volume}
      onChange={event => {
        const next = Number(event.target.value);
        latestVolume.current = next;
        setVolume(next);
        player.current?.setVolume?.(next);
        try { localStorage.setItem(volumeKey, String(next)); } catch {}
      }} /> {volume}%</label>
    <a href={sourceUrl(track.id)} target="_blank" rel="noopener noreferrer">音樂來源 · {track.source} <ExternalLink size={14}/></a>
  </section>;
}

export default function GuildMusic({track}) {
  const [open, setOpen] = useState(false);
  const music = track || defaultGuildMusic;
  return <div className="guild-music" onKeyDown={e => {
    if (open && e.key === "Escape") { setOpen(false); e.currentTarget.querySelector("button").focus(); }
  }}>
    <button type="button" title={open ? "關閉公會音樂" : "開啟公會音樂"} aria-label={open ? "關閉公會音樂" : "開啟公會音樂"}
      aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <Volume2 size={19}/> : <VolumeX size={19}/>}</button>
    {open && <MusicPlayer key={music.id} track={music}/>}
  </div>;
}

export function MusicSettings({track, mutate, busy}) {
  const music = track || defaultGuildMusic;
  const [url, setUrl] = useState(sourceUrl(music.id));
  const [source, setSource] = useState(music.source);
  return <form className="panel guild-music-settings" onSubmit={e => {
    e.preventDefault();
    mutate("music.save", {url, source}, "公會音樂已儲存");
  }}>
    <Field label="YouTube 影片網址"><input type="url" required value={url} onChange={e => setUrl(e.target.value)}/></Field>
    <Field label="來源署名"><input required maxLength={100} value={source} onChange={e => setSource(e.target.value)}/></Field>
    <Button primary type="submit" disabled={busy}>儲存音樂設定</Button>
  </form>;
}
