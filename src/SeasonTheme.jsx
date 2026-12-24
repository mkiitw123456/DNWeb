import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { normalizeSeasonSettings, resolveSeason } from "../shared/season-themes.js";
import { prefs, subscribe } from "./frameRate.js";
import "./season.css";

const SeasonContext = createContext(resolveSeason());
export const SeasonProvider = SeasonContext.Provider;
export const useSeasonTheme = () => useContext(SeasonContext);
const cacheKey = "ddstar-last-public-season";

// No extra bootstrap request. The login screen uses the last public theme seen here.
export function useGuildSeason(settings) {
  const enabled = useSyncExternalStore(subscribe, prefs).christmas;
  const [last, setLast] = useState(() => {
    try {
      return localStorage.getItem(cacheKey);
    } catch {
      return null;
    }
  });
  const serialized = settings ? JSON.stringify(settings) : last;
  const saved = useMemo(() => {
    if (!serialized) return { active: "none", profiles: {} };
    try {
      return normalizeSeasonSettings(JSON.parse(serialized));
    } catch {
      return { active: "none", profiles: {} };
    }
  }, [serialized]);
  useEffect(() => {
    if (!settings || serialized === last) return;
    const safe = JSON.stringify(saved);
    setLast(safe);
    try {
      localStorage.setItem(cacheKey, safe);
    } catch {
      /* Private mode */
    }
  }, [settings, saved, serialized, last]);
  return useMemo(() => resolveSeason(saved, enabled), [saved, enabled]);
}
export function seasonStyle(theme) {
  return {
    "--season-key": theme.primary,
    "--season-light": theme.secondary,
    "--season-deep": theme.deep,
  };
}

// Small, single-colour silhouettes also work on the light background setting.
const shapes = {
  petal: "M3 2Q5 1 9 5Q14 5 15 2C21 14 14 19 8 21Q1 15 3 2Z",
  bubble: "M12 2a10 10 0 1 0 .001 0M12 3.6a8.4 8.4 0 1 1 -.001 0M5 11Q6 5 12 5Q8 7 8 11Z",
  leaf: "M12 0L15 7L19 4L18 11L23 9L21 14L24 15L15 18L17 21L13 20V24H11V20L6 21L8 18L0 15L3 14L1 9L6 11L5 4L9 7Z",
  snow: "M11 0H13V4L16 1L17 3L13 7V10L16 8L17 3L19 4L18 7L22 5L23 7L19 9L23 10L22 12L16 11L14 12L16 13L22 12L23 14L19 15L23 17L22 19L18 17L19 20L17 21L16 16L13 14V17L17 21L16 23L13 20V24H11V20L8 23L7 21L11 17V14L8 16L7 21L5 20L6 17L2 19L1 17L5 15L1 14L2 12L8 13L10 12L8 11L2 12L1 10L5 9L1 7L2 5L6 7L5 4L7 3L8 8L11 10V7L7 3L8 1L11 4Z",
  spark: "M12 0L14 9L24 12L14 14L12 24L10 14L0 12L10 9Z",
  ember: "M12 22C2 20 5 12 9 8L10 14Q15 7 12 0Q26 17 12 22",
  lantern: "M4 4Q12 -1 20 4L17 18H7ZM7 19H17L15 21H9ZM11 21H13V24H11Z",
  heart: "M12 22C8 19 0 13 1 7C2 2 9 0 12 6C16 0 23 2 23 8Q22 15 12 22",
  rain: "M11 0H13V20Q12 24 11 20Z",
  star: "M12 1L15 8L23 9L17 15L19 23L12 19L5 23L7 15L1 9L9 8Z",
};
export function SeasonMark({ kind, size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path fillRule="evenodd" d={shapes[kind] || shapes.spark} />
    </svg>
  );
}
export function SeasonTrim({ theme }) {
  if (theme.id === "none" || !theme.particles) return null;
  const { ambient, motion } = theme;
  const lift = ["lantern", "bubble", "ember", "heart"].includes(ambient);
  const count = motion === "soft" ? 3 : 7;
  return (
    <div className="season-drift" data-air={ambient} aria-hidden="true">
      {["left", "right"].map((side, j) => (
        <div key={side}>
          {Array.from({ length: count }, (_, i) => {
            const n = i * 13 + j * 7;
            const period = (ambient === "rain" ? 3.5 : 9 + (n % 7)) * (motion === "soft" ? 1.65 : 1);
            return (
              <i
                key={i}
                style={{
                  left: ((n * 9 + 18) % 87) + "%",
                  animationDuration: period + "s",
                  animationDelay: (-period * ((n * 23 + 7) % 97)) / 97 + "s",
                  animationDirection: lift ? "reverse" : "normal",
                }}
              >
                <SeasonMark
                  kind={i % 3 === 2 && ambient !== "rain" ? "spark" : ambient}
                  size={8 + (n % 9)}
                />
              </i>
            );
          })}
        </div>
      ))}
    </div>
  );
}
export function SeasonBadge({ theme }) {
  if (theme.id === "none") return null;
  return (
    <i className="season-badge" title={theme.title} aria-label={theme.title} role="img">
      <SeasonMark kind={theme.weather} size={19} />
    </i>
  );
}
