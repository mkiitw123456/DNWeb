import { useSyncExternalStore } from "react";
import { prefs, subscribe } from "./frameRate.js";
import "./winter.css";
export function useWinter() {
  return useSyncExternalStore(subscribe, prefs).christmas;
}
export function WinterTrim() {
  const enabled = useWinter();
  if (!enabled) return null;
  return (
    <div className="winter-trim" aria-hidden="true">
      {[0, 1].map((side) => (
        <div className="winter-flurry" key={side}>
          {Array.from({ length: 7 }, (_, i) => (
            <i
              key={i}
              style={{
                left: ((i * 37 + side * 15) % 94) + "%",
                animationDelay: -(i * 3 + side * 5) + "s",
                animationDuration: 10 + i * 1.6 + "s",
              }}
            >
              {i % 3 ? "•" : "❄"}
            </i>
          ))}
        </div>
      ))}
    </div>
  );
}
