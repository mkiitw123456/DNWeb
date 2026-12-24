import { useState } from "react";
import { RotateCcw, Waves, CircleDot } from "lucide-react";
import { ThemeTankPreview } from "./Aquarium.jsx";
import { ThemeWheelPreview } from "./Raffle.jsx";
import { SeasonProvider, seasonStyle } from "./SeasonTheme.jsx";
import "./seasonPreview.css";

export default function SeasonPreview({ theme }) {
  const [run, restart] = useState(0);
  return (
    <SeasonProvider value={theme}>
      <div className="season-pair" style={seasonStyle(theme)} key={theme.id}>
        <section className="season-tank">
          <div className="season-caption">
            <Waves size={17} />
            水族箱
          </div>
          <ThemeTankPreview />
        </section>
        <section className="season-draw">
          <div className="season-caption">
            <CircleDot size={16} />
            抽獎轉盤
            <button type="button" onClick={() => restart(run + 1)} title="從頭播放本輪抽獎動畫">
              <RotateCcw size={13} />
              重播
            </button>
          </div>
          <ThemeWheelPreview key={run} />
        </section>
      </div>
    </SeasonProvider>
  );
}
