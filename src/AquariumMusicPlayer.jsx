import { Disc3, ExternalLink, FileAudio, Music2, Pause, Play, Repeat1, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import titleOgg from "./assets/guitar/title.ogg?url";
import titleMp3 from "./assets/guitar/title.mp3?url";
import elliniaOgg from "./assets/guitar/ellinia.ogg?url";
import elliniaMp3 from "./assets/guitar/ellinia.mp3?url";
import henesysOgg from "./assets/guitar/henesys.ogg?url";
import henesysMp3 from "./assets/guitar/henesys.mp3?url";
import "./aquarium-music.css";

const tracks = [
  { id: "title", name: "舊登入曲", title: "Start the Adventure", ogg: titleOgg, mp3: titleMp3,
    original: "https://www.youtube.com/watch?v=8-uZ-l1Hdb4" },
  { id: "ellinia", name: "魔法森林", title: "When the Morning Comes", ogg: elliniaOgg, mp3: elliniaMp3,
    original: "https://www.youtube.com/watch?v=gfgBDs8z6WE" },
  { id: "henesys", name: "弓箭手村", title: "Floral Life", ogg: henesysOgg, mp3: henesysMp3,
    original: "https://www.youtube.com/watch?v=s2_MAplvHeQ" },
];
const volumeKey = "ddstar.music.volume";
function savedVolume() {
  try {
    const raw = localStorage.getItem(volumeKey);
    const value = Number(raw);
    if (raw !== null && Number.isFinite(value) && value >= 0 && value <= 1) return value;
  } catch { /* Storage can be disabled. */ }
  return 0.55;
}
function clock(time) {
  return Math.floor(time / 60) + ":" + String(Math.floor(time % 60)).padStart(2, "0");
}

export default function AquariumMusicPlayer() {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(tracks[0]);
  const [custom, setCustom] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState("");
  const [volume, setVolume] = useState(savedVolume);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const root = useRef(null), toggle = useRef(null), player = useRef(null), upload = useRef(null);
  const currentId = useRef(null), attempt = useRef(0);

  useEffect(() => {
    const audio = player.current;
    return () => {
      attempt.current++;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    };
  }, []);
  useEffect(() => {
    if (custom) return () => URL.revokeObjectURL(custom.url);
  }, [custom]);
  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!root.current?.contains(event.target)) setOpen(false); };
    const escape = event => {
      if (event.key === "Escape") { setOpen(false); toggle.current?.focus(); }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  function select(track) {
    const audio = player.current;
    const token = ++attempt.current;
    setError("");
    if (currentId.current === track.id && !audio.paused) {
      audio.pause();
      return;
    }
    if (currentId.current !== track.id || audio.error) {
      currentId.current = track.id;
      setSelected(track);
      setDuration(0);
      setPosition(0);
      audio.src = track.url ?? (audio.canPlayType('audio/ogg; codecs="vorbis"') ? track.ogg : track.mp3);
    }
    audio.volume = volume;
    audio.play().catch(err => {
      if (attempt.current === token && err.name !== "AbortError") {
        setPlaying(false);
        setError("播放失敗，可再按一次重試。");
      }
    });
  }
  function importFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const track = { id: url, url, name: file.name, title: "本機音檔" };
    setCustom(track);
    event.target.value = "";
    select(track);
  }
  function adjustVolume(event) {
    const next = Number(event.target.value);
    setVolume(next);
    player.current.volume = next;
    try { localStorage.setItem(volumeKey, String(next)); } catch { /* The live control still works. */ }
  }

  return <div className="guild-player" ref={root}>
    <button ref={toggle} type="button" className="guild-player-toggle" data-playing={playing}
      aria-expanded={open} aria-controls="guild-music-panel" aria-label="水族箱音樂" title="水族箱音樂"
      data-own-sound onClick={() => {
        setPosition(player.current.currentTime || 0);
        setOpen(!open);
      }}>
      <Music2 size={19} aria-hidden="true" />
      <span>音樂</span>
    </button>
    <audio ref={player} loop preload="none"
      onPlay={e => setPlaying(!e.currentTarget.paused)}
      onPause={e => setPlaying(!e.currentTarget.paused)}
      onLoadedMetadata={e => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
      onTimeUpdate={open ? e => setPosition(e.currentTarget.currentTime) : undefined}
      onError={e => {
        if (e.currentTarget.getAttribute("src") && e.currentTarget.error) {
          setPlaying(false);
          setError("無法讀取音檔，可再按一次重試。");
        }
      }} />
    {open && <section className="guild-player-panel" id="guild-music-panel" aria-label="木吉他曲單">
      <h2><Disc3 size={17} aria-hidden="true" />木吉他曲單
        <small className="guild-loop-mode"><Repeat1 size={13} aria-hidden="true" />單曲循環</small>
      </h2>
      <div className="guild-track-list">
        {(custom ? [...tracks, custom] : tracks).map(track => {
          const active = selected.id === track.id;
          const isPlaying = active && playing;
          const Icon = isPlaying ? Pause : Play;
          return <button key={track.id} type="button" className="guild-track" aria-current={active || undefined}
            aria-label={`${isPlaying ? "暫停" : "播放"}${track.name}`} onClick={() => select(track)} data-own-sound>
            <Icon size={15} aria-hidden="true" />
            <span><strong>{track.name}</strong><small>{track.title}</small></span>
          </button>;
        })}
      </div>
      {duration > 0 && <div className="guild-scrub">
        <span>{clock(position)}</span>
        <input type="range" aria-label="播放進度" min="0" max={duration} step="0.1" value={position}
          onChange={e => { const t = Number(e.target.value); player.current.currentTime = t; setPosition(t); }} />
        <span>{clock(duration)}</span>
      </div>}
      <label className="guild-volume"><Volume2 size={17} aria-hidden="true" />
        <input type="range" aria-label="背景音樂音量" min="0" max="1" step=".01" value={volume} onChange={adjustVolume} />
        <span>{Math.round(volume * 100)}%</span>
      </label>
      <div className="guild-player-links">
        {selected.original && <a href={selected.original} target="_blank" rel="noopener noreferrer">原曲試聽 <ExternalLink size={12} /></a>}
        <button type="button" data-own-sound onClick={() => upload.current.click()}><FileAudio size={13} />選本機音檔</button>
        <input ref={upload} type="file" accept="audio/*,.ogg,.mp3,.m4a,.wav,.flac" hidden onChange={importFile} />
      </div>
      {error && <p role="status" className="guild-music-error">{error}</p>}
    </section>}
  </div>;
}
