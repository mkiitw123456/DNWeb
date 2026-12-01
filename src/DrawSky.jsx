import { memo } from "react";
import "./star-reveal.css";

const marks = Array.from({ length: 72 }, (_, i) => {
  const major = i % 6 === 0;
  return <line key={i} x1="0" y1="-156" x2="0" y2={major ? "-145" : "-152"} transform={`rotate(${i * 5})`} opacity={major ? .9 : .45} />;
});

const field = Array.from({ length: 54 }, (_, i) => {
  const x = (i * 137 + 17) % 690, y = (i * i * 13 + 41 * i + 29) % 300;
  return <circle key={i} cx={x} cy={y} r={i % 7 ? .7 : 1.4} opacity={.28 + i % 5 * .13} />;
});

export const SkyDial = memo(function SkyDial() {
  return <div className="draw-atlas" aria-hidden="true">
    <svg className="atlas-field" viewBox="0 0 700 310" preserveAspectRatio="xMidYMid slice">{field}</svg>
    <svg className="atlas-dial" viewBox="-166 -166 332 332" fill="none" stroke="currentColor">
      <g className="atlas-engraving">
        <circle r="160" strokeWidth=".7"/><circle r="143" strokeWidth=".55"/>{marks}
        <path d="M0-163l3 5-3 5-3-5z M163 0l-5 3-5-3 5-3z M0 163l-3-5 3-5 3 5z M-163 0l5-3 5 3-5 3z" fill="currentColor"/>
      </g>
      <ellipse rx="135" ry="108" transform="rotate(-27)" strokeDasharray="2 6" opacity=".48"/>
    </svg>
  </div>;
});

export function DrawConstellation({ entry }) {
  if (!entry) return null;
  const coords = entry.starMap.map(([x,y]) => [8 + x * 84, 8 + y * 84]);
  return <svg className="draw-sky-sign" viewBox="0 0 100 100" aria-hidden="true">
    <polyline points={coords.map(p=>p.join(",")).join(" ")} fill="none" stroke="currentColor" strokeWidth=".9" pathLength="1" />
    {coords.map(([cx,cy],i)=><g key={i} transform={`translate(${cx} ${cy})`}>
      <path d="M0 -3.5 L.8 -.8 3.5 0 .8 .8 0 3.5 -.8 .8 -3.5 0 -.8 -.8Z" fill="currentColor"/>
    </g>)}
  </svg>;
}
