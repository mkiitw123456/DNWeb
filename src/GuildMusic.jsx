import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX, ExternalLink, SlidersHorizontal } from "lucide-react";
import { guildMusic } from "../shared/guild-music.js";
import { Button, Field } from "./ui.jsx";
import "./guild-music.css";

const volumeKey = "ddstar-music-volume";
function savedVolume() {
  try {
    const value = localStorage.getItem(volumeKey);
    if (value !== null && Number.isFinite(Number(value))) return Math.max(0, Math.min(100, Number(value)));
  } catch {}
  return 25;
}

function AudioControls({music}) {
  const audio = useRef(null);
  const [volume, setVolume] = useState(savedVolume);
  const [enabled, setEnabled] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => {
    if (audio.current) {
      audio.current.onerror = null;
      audio.current.pause();
      audio.current.removeAttribute("src");
      audio.current.load();
      audio.current = null;
    }
  }, []);
  function toggle() {
    if (audio.current && !audio.current.paused) {
      audio.current.pause();
      audio.current.currentTime = 0;
      setEnabled(false);
      return;
    }
    setError("");
    const sound = audio.current ||= new Audio();
    const failed = () => {
      if (audio.current !== sound) return;
      setEnabled(false);
      setError("音檔無法播放，請確認網址和格式。");
    };
    sound.onerror = failed;
    sound.src = music.audioUrl;
    sound.loop = true;
    sound.volume = volume / 100;
    setEnabled(true);
    sound.play().catch(e => { if (e.name !== "AbortError") failed(); });
  }
  return <div className="guild-music">
    <a href={music.sourceUrl} target="_blank" rel="noopener noreferrer" title={music.source}>
      <span>{music.source}</span><ExternalLink size={13}/>
    </a>
    <div className="guild-music-controls" onPointerEnter={e => { if (e.pointerType === "mouse") setExpanded(true); }}
      onPointerLeave={e => { if (e.pointerType === "mouse") setExpanded(false); }}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setExpanded(false); }}
      onKeyDown={e => { if (e.key === "Escape") { e.currentTarget.querySelector(".music-volume-toggle").focus(); setExpanded(false); } }}>
      <button type="button" disabled={!music.audioUrl} title={music.audioUrl ? "播放／停止公會音樂" : "尚未設定播放音檔"}
        aria-label={enabled ? "停止公會音樂" : "播放公會音樂"} aria-pressed={enabled} onClick={toggle}>
        {enabled ? <Volume2 size={19}/> : <VolumeX size={19}/>}
      </button>
      <button type="button" className="music-volume-toggle" aria-label="調整音量" aria-expanded={expanded}
        onClick={() => setExpanded(value => !value)}><SlidersHorizontal size={15}/></button>
      {expanded && <div className="guild-volume"><label>音量 <input aria-label="公會音樂音量" type="range" min="0" max="100" value={volume}
        onChange={event => {
          const next = Number(event.target.value);
          setVolume(next);
          if (audio.current) audio.current.volume = next / 100;
          try { localStorage.setItem(volumeKey, String(next)); } catch {}
        }}/> {volume}%</label></div>}
    </div>
    {error && <small role="alert">{error}</small>}
  </div>;
}

export default function GuildMusic({track}) {
  const music = guildMusic(track);
  return <AudioControls key={music.audioUrl} music={music}/>;
}

export function MusicSettings({track, mutate, busy}) {
  const music = guildMusic(track);
  const [audioUrl, setAudioUrl] = useState(music.audioUrl);
  const [sourceUrl, setSourceUrl] = useState(music.sourceUrl);
  const [source, setSource] = useState(music.source);
  return <form className="panel guild-music-settings" onSubmit={e => {
    e.preventDefault();
    mutate("music.save", {audioUrl:audioUrl.trim(), sourceUrl:sourceUrl.trim(), source}, "公會音樂已儲存");
  }}>
    <Field label="已授權的音檔網址（留空停用播放）"><input type="url" placeholder="https://example.com/music.mp3" value={audioUrl} onChange={e => setAudioUrl(e.target.value)}/></Field>
    <Field label="來源連結"><input type="url" required value={sourceUrl} onChange={e => setSourceUrl(e.target.value)}/></Field>
    <Field label="來源署名"><input required maxLength={100} value={source} onChange={e => setSource(e.target.value)}/></Field>
    <Button primary type="submit" disabled={busy}>儲存音樂設定</Button>
  </form>;
}
