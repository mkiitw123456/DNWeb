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
  ...[
    ["A", "2:59", "983fcb8a-12f6-485d-b626-8e27c3074d11"],
    ["B", "2:45", "872cc303-cf28-4e95-9154-d81372908aa6"],
    ["C", "1:00 預覽", "4b558723-68d6-457f-b9e9-25d2f708a81e"],
    ["D", "1:00 預覽", "c4def420-8743-4e74-a453-3fc2ba1d838b"],
  ].map(([version, length, clip]) => ({
    id: "village-" + version, name: "日光漁村 " + version, title: "Suno · " + length,
    embed: "https://suno.com/embed/" + clip, original: "https://suno.com/song/" + clip,
  })),
];
// Browsers invalidate blob URLs when a page closes. Keep only the last imported file.
async function localTrackFile(file) {
  const db = await new Promise((resolve,reject) => {
    const request = indexedDB.open("ddstar.audio",1);
    request.onupgradeneeded = () => request.result.createObjectStore("files");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve,reject) => {
      const tx = db.transaction("files", file ? "readwrite" : "readonly");
      const store = tx.objectStore("files");
      const req = file ? store.put(file,"selected") : store.get("selected");
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}
const preferenceKey = "ddstar.music.playback";
function initialPreference() {
  try {
    const saved = JSON.parse(localStorage.getItem(preferenceKey));
    const track = saved?.track === "local" ? {id:"local", name:"本機音檔"} : tracks.find(t => t.id === saved?.track);
    if (track) return {track, enabled:saved.enabled === true};
  } catch { /* A fresh or restricted browser uses the default. */ }
  return {track:tracks[0], enabled:false};
}
function remember(track, enabled) {
  try {
    localStorage.setItem(preferenceKey, JSON.stringify({track:track.id, enabled}));
  } catch { /* Live playback remains available. */ }
}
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
  const [initial] = useState(initialPreference);
  const [open, setOpen] = useState(Boolean(initial.enabled && initial.track.embed));
  const [selected, setSelected] = useState(initial.track);
  const [enabled, setEnabled] = useState(initial.enabled);
  const retryGesture = useRef(null);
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
    let mounted = true;
    if (initial.track.id === "local") {
      const token = attempt.current;
      localTrackFile().then(file => {
        if (!mounted || attempt.current !== token) return;
        if (!file) throw new Error();
        const track = {id:"local",name:file.name,url:URL.createObjectURL(file),title:"本機音檔"};
        setCustom(track);
        setSelected(track);
        if (initial.enabled) start(track);
      }).catch(() => {
        if (!mounted || attempt.current !== token) return;
        setSelected(tracks[0]); setEnabled(false); remember(tracks[0],false);
        setError("請重新選取本機音檔。");
      });
    } else if (initial.enabled && !initial.track.embed) start(initial.track);
    const retry = event => {
      if (!event.isTrusted || event.target.closest?.(".guild-player")) return;
      retryGesture.current?.();
    };
    document.addEventListener("click", retry);
    document.addEventListener("keydown", retry);
    return () => {
      mounted = false;
      document.removeEventListener("click", retry);
      document.removeEventListener("keydown", retry);
      retryGesture.current = null;
      currentId.current = null;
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

  function stop() {
    ++attempt.current;
    retryGesture.current = null;
    setEnabled(false);
    player.current.pause();
    setError("");
    remember(selected,false);
  }
  function select(track) {
    if (selected.id === track.id && enabled && (playing || track.embed)) stop();
    else start(track);
  }
  function start(track) {
    const audio = player.current;
    const token = ++attempt.current;
    setError("");
    retryGesture.current = null;
    setSelected(track);
    setEnabled(true);
    remember(track,true);
    if (track.embed) {
      audio.pause();
      if (audio.hasAttribute("src")) { audio.removeAttribute("src"); audio.load(); }
      currentId.current = null;
      setDuration(0);
      return;
    }
    if (currentId.current !== track.id || (track.url && audio.src !== track.url) || audio.error) {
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
        if (err.name === "NotAllowedError") {
          retryGesture.current = () => start(track);
          setError("點一下頁面即可繼續播放。");
        } else setError("播放失敗，可再按一次重試。");
      }
    });
  }
  function importFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const track = { id: "local", url, name: file.name, title: "本機音檔" };
    setCustom(track);
    event.target.value = "";
    start(track);
    localTrackFile(file).catch(() => setError("瀏覽器未能保存這個檔案，下次請重新選取。"));
  }
  function adjustVolume(event) {
    const next = Number(event.target.value);
    setVolume(next);
    player.current.volume = next;
    try { localStorage.setItem(volumeKey, String(next)); } catch { /* The live control still works. */ }
  }

  return <div className="guild-player" ref={root}>
    <button ref={toggle} type="button" className="guild-player-toggle" data-playing={enabled}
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
    {(open || (selected.embed && enabled)) && <section hidden={!open} className="guild-player-panel" id="guild-music-panel" aria-label="木吉他曲單">
      <h2><Disc3 size={17} aria-hidden="true" />木吉他曲單
        <small className="guild-loop-mode"><Repeat1 size={13} aria-hidden="true" />{selected.embed ? "Suno 試聽" : "單曲循環"}</small>
      </h2>
      <button type="button" aria-pressed={enabled} data-own-sound onClick={() => enabled ? stop() : start(selected)}>
        {enabled ? "關閉音樂" : "開啟音樂"}
      </button>
      {selected.embed && enabled && <iframe key={selected.id} src={selected.embed} title={selected.name + " Suno 播放器"}
        allow="autoplay; encrypted-media" className="guild-suno-player" />}
      {selected.embed && enabled && <small>按 Suno 播放鍵試聽。若時間停在 0:00，可點下方「前往 Suno 試聽」。</small>}
      <div className="guild-track-list">
        {(custom ? [...tracks, custom] : tracks).map(track => {
          const active = selected.id === track.id;
          const isPlaying = active && (track.embed ? enabled : playing);
          const Icon = isPlaying ? Pause : Play;
          return <button key={track.id} type="button" className="guild-track" aria-current={active || undefined}
            aria-label={`${track.embed ? (isPlaying ? "關閉試聽" : "試聽") : (isPlaying ? "暫停" : "播放")}${track.name}`} onClick={() => select(track)} data-own-sound>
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
      {!selected.embed && <label className="guild-volume"><Volume2 size={17} aria-hidden="true" />
        <input type="range" aria-label="背景音樂音量" min="0" max="1" step=".01" value={volume} onChange={adjustVolume} />
        <span>{Math.round(volume * 100)}%</span>
      </label>}
      <div className="guild-player-links">
        {selected.original && <a href={selected.original} target="_blank" rel="noopener noreferrer">{selected.embed ? "前往 Suno 試聽" : "原曲試聽"} <ExternalLink size={12} /></a>}
        <button type="button" data-own-sound onClick={() => upload.current.click()}><FileAudio size={13} />選本機音檔</button>
        <input ref={upload} type="file" accept="audio/*,.ogg,.mp3,.m4a,.wav,.flac" hidden onChange={importFile} />
      </div>
      {error && <p role="status" className="guild-music-error">{error}</p>}
    </section>}
  </div>;
}
