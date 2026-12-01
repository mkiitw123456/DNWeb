import { useEffect, useRef, useState } from "react";
import { ExternalLink, Music2 } from "lucide-react";

export default function AquariumMusicPreview() {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState("");
  const [error, setError] = useState(false);
  const audio = useRef(null);

  useEffect(() => {
    if (!source) return;
    const player = audio.current;
    return () => {
      player?.pause();
      URL.revokeObjectURL(source);
    };
  }, [source]);

  return <>
    <div className="aquarium-title-row">
      <h2 id="aquarium-title">潮汐水族箱</h2>
      <button type="button" className="aquarium-music-toggle" aria-expanded={open}
        aria-controls="aquarium-listening" onClick={() => setOpen(!open)}>
        <Music2 size={14} aria-hidden="true" />音樂試聽
      </button>
    </div>
    <div id="aquarium-listening" className="aquarium-listening" hidden={!open}>
      <a className="aquarium-music-source" href="https://www.youtube.com/watch?v=8-uZ-l1Hdb4"
        target="_blank" rel="noopener noreferrer" title="在新分頁開啟 YouTube">
        楓之谷舊登入曲〈Title〉 · LedZeper <ExternalLink size={12} aria-hidden="true" />
      </a>
      <label>選擇本機音檔
        <input type="file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac" onChange={event => {
          const file = event.target.files?.[0];
          if (!file) return;
          setError(false);
          setSource(URL.createObjectURL(file));
        }} />
      </label>
      {source && <audio key={source} ref={audio} src={source} controls preload="metadata"
        aria-label="本機音樂播放器" onError={() => setError(true)} />}
      {error && <p role="status">無法播放這個音檔，請改選 MP3 或 WAV 檔。</p>}
    </div>
  </>;
}
