import { useEffect, useState, useSyncExternalStore } from "react";
import { prefs, subscribe, setPrefs, renderMeter } from "./frameRate.js";
export function PerformanceSettings() {
  const { limit, show, christmas } = useSyncExternalStore(subscribe, prefs);
  return (
    <>
      <label className="settings-option">
        <span>
          <strong>場景流暢度</strong>
          <small>
            套用於公會宅邸、水族箱和觀星台，儲存在這台瀏覽器。高流暢模式會增加耗電量。
          </small>
        </span>
        <select
          value={limit}
          aria-label="場景流暢度"
          onChange={(e) => setPrefs({ limit: Number(e.target.value) })}
        >
          <option value="144">高流暢 · 最高 144 FPS</option>
          <option value="60">標準 · 60 FPS</option>
          <option value="30">省電 · 30 FPS</option>
        </select>
      </label>
      <label className="settings-option">
        <span>
          <strong>顯示即時 FPS</strong>
          <small>畫面左下角顯示瀏覽器更新頻率與動畫場景的繪製幀率。</small>
        </span>
        <input
          type="checkbox"
          style={{
            width: 20,
            height: 20,
            flexShrink: 0,
            accentColor: "var(--accent)",
          }}
          checked={show}
          onChange={(e) => setPrefs({ show: e.target.checked })}
        />
      </label>
      <label className="settings-option">
        <span>
          <strong>聖誕佈景</strong>
          <small>魚兒聖誕帽、雪景和聖誕樹，僅套用於這台瀏覽器</small>
        </span>
        <input
          type="checkbox"
          style={{
            width: 20,
            height: 20,
            flexShrink: 0,
            accentColor: "var(--accent)",
          }}
          checked={christmas}
          onChange={(e) => setPrefs({ christmas: e.target.checked })}
        />
      </label>
    </>
  );
}
export function FpsBadge() {
  const { show } = useSyncExternalStore(subscribe, prefs);
  const [text, setText] = useState("");
  useEffect(() => {
    if (!show) return;
    let start, frames, baseline, id;
    function loop(now) {
      frames++;
      const duration = now - start;
      if (duration >= 1000) {
        const fps = (n) => Math.round((n * 1000) / duration);
        const n = renderMeter.count - baseline;
        setText(
          "網頁 " +
            fps(frames) +
            (n ? " · " + renderMeter.name + " " + fps(n) : "") +
            " FPS",
        );
        frames = 0;
        start = now;
        baseline = renderMeter.count;
      }
      id = requestAnimationFrame(loop);
    }
    function sync() {
      cancelAnimationFrame(id);
      start = performance.now();
      frames = 0;
      baseline = renderMeter.count;
      if (!document.hidden) id = requestAnimationFrame(loop);
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      cancelAnimationFrame(id);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [show]);
  return show ? (
    <span
      style={{
        position: "fixed",
        bottom: 6,
        left: 8,
        zIndex: 9999,
        pointerEvents: "none",
        borderRadius: 6,
        padding: "4px 8px",
        color: "#b4ffdc",
        background: "#101722e6",
        font: "12px monospace",
      }}
    >
      {text || "FPS …"}
    </span>
  ) : null;
}
