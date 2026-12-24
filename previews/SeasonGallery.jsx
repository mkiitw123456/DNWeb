import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { ChevronRight, ChevronLeft, Play, Pause, SlidersHorizontal } from "lucide-react";
import { resolveSeason, seasonThemes, seasonOptions, seasonDefaults } from "../shared/season-themes.js";
import { SeasonMark, SeasonTrim, seasonStyle } from "../src/SeasonTheme.jsx";
import "../src/style.css";
import SeasonPreview from "../src/SeasonPreview.jsx";
import "./gallery.css";

const collection = seasonThemes.filter((t) => t.id !== "none");
const number = (n) => String(n).padStart(2, "0");
const start = Math.max(
  0,
  collection.findIndex((t) => t.id === location.hash.slice(1)),
);

function Gallery() {
  const [i, jump] = useState(start);
  const [play, tour] = useState(
    () => !location.hash && !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [panel, show] = useState(false);
  const [profiles, save] = useState({});
  const [visible, setVisible] = useState(true);
  const active = collection[i].id;
  const theme = resolveSeason({ active, profiles });
  const options = { ...seasonDefaults, ...profiles[active] };
  const select = (j) => {
    tour(false);
    jump((j + collection.length) % collection.length);
  };
  const change = (key, value) => {
    tour(false);
    save({ ...profiles, [active]: { ...options, [key]: value } });
  };
  useEffect(() => {
    const visibility = () => setVisible(!document.hidden);
    const keys = (e) => {
      if (e.target.tagName === "SELECT") return;
      if (e.key === "ArrowLeft") select(i - 1);
      if (e.key === "ArrowRight") select(i + 1);
      if (e.key === "Escape") show(false);
    };
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("keydown", keys);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("keydown", keys);
    };
  }, [i]);
  useEffect(() => {
    if (play && visible) {
      const timer = setTimeout(() => jump((i + 1) % collection.length), 8100);
      return () => clearTimeout(timer);
    }
  }, [play, visible, i]);
  return (
    <div className="gallery" style={seasonStyle(theme)} data-id={active}>
      <SeasonTrim theme={theme} />
      <main>
        <header>
          <img src={__PREVIEW_LOGO__} width="36" height="36" alt="" />
          <b>DDStar</b>
          <div className="gallery-sub">公會佈景預覽</div>
          <button
            aria-label="調整預覽動畫"
            aria-expanded={panel}
            onClick={() => {
              tour(false);
              show(!panel);
            }}
          >
            <SlidersHorizontal size={16} />
            動畫設定
          </button>
          <button
            className="gallery-tour"
            aria-pressed={play}
            onClick={() => {
              show(false);
              tour(!play);
            }}
          >
            {play ? <Pause size={15} /> : <Play size={15} />}
            {play ? "暫停輪播" : "自動輪播"}
          </button>
        </header>
        {panel && (
          <aside>
            {Object.entries(seasonOptions).map(([k, list], j) => (
              <label key={k}>
                {["動態強度", "中心圖案", "中心動作", "飄落特效"][j]}
                <select value={options[k]} onChange={(e) => change(k, e.target.value)}>
                  {Object.entries(list).map(([v, text]) => (
                    <option key={v} value={v}>
                      {text}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <label>
              <input
                type="checkbox"
                checked={options.animateCenter}
                onChange={(e) => change("animateCenter", e.target.checked)}
              />
              中心動畫
            </label>
            <label>
              <input
                type="checkbox"
                checked={options.particles}
                onChange={(e) => change("particles", e.target.checked)}
              />
              粒子特效
            </label>
            <button onClick={() => save({ ...profiles, [active]: {} })}>還原這款</button>
          </aside>
        )}
        <div className="gallery-title">
          <SeasonMark size={28} kind={theme.weather} />
          <strong>{theme.label}</strong>
          <h1>{theme.title}</h1>
          <div className="gallery-count">
            {number(i + 1)} <span>/ {number(collection.length)}</span>
          </div>
          <button aria-label="上一款" onClick={() => select(i - 1)}>
            <ChevronLeft size={18} />
          </button>
          <button aria-label="下一款" onClick={() => select(i + 1)}>
            <ChevronRight size={18} />
          </button>
        </div>
        <p className="gallery-reduce">
          瀏覽器目前偏好減少動態效果。完整轉盤動作可在同資料夾的 All-Themes.mp4 觀看。
        </p>
        <div className="gallery-preview" onClickCapture={() => tour(false)}>
          <SeasonPreview theme={theme} />
        </div>
        <div className="gallery-timeline">{play && visible && <div key={active} />}</div>
        <nav aria-label="挑選主題">
          {["四季", "節慶"].map((group) => (
            <div key={group}>
              <small>{group}</small>
              <div>
                {collection.map(
                  (t, j) =>
                    t.group === group && (
                      <button
                        key={t.id}
                        style={seasonStyle(t)}
                        data-theme={t.id}
                        aria-pressed={active === t.id}
                        onClick={() => select(j)}
                      >
                        <SeasonMark kind={t.weather} size={14} />
                        {t.label}
                      </button>
                    ),
                )}
              </div>
            </div>
          ))}
        </nav>
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")).render(<Gallery />);
