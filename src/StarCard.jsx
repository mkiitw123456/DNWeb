import { useRef, useState } from "react";
import { Modal } from "./ui.jsx";

export function StarCardBack({ entry }) {
  const points = entry.starMap.map(([x, y]) => [x * 100, y * 100]);
  return <span className={`star-card-back back-${entry.tier}`} aria-hidden="true">
    <svg viewBox="0 0 100 100" fill="currentColor">
      <polyline points={points.map(p => p.join(",")).join(" ")} fill="none" stroke="currentColor" strokeWidth="1.3" />
      {points.map(([cx, cy], i) => <circle key={i} cx={cx} cy={cy} r="2.8" />)}
    </svg>
  </span>;
}

export function StarCardViewer({ entry, onClose }) {
  const [angle, setAngle] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const start = useRef(null);
  const moved = useRef(false);
  function release() {
    start.current = null;
    setDragging(false);
  }
  function flip() {
    setAngle(a => ({ x: 0, y: (Math.round(a.y / 180) + 1) * 180 }));
  }
  return <Modal title={entry.name} className="star-viewer" onClose={onClose}>
    <div className="star-viewer-stage">
      <button type="button" className="star-viewer-grip" aria-label={`翻轉${entry.name}星卡`}
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = { left: e.clientX, top: e.clientY, ...angle };
          moved.current = false;
        }}
        onPointerMove={e => {
          if (!start.current || !e.isPrimary) return;
          const dx = e.clientX - start.current.left, dy = e.clientY - start.current.top;
          if (!moved.current && Math.hypot(dx, dy) < 5) return;
          moved.current = true;
          setDragging(true);
          setAngle({ y: start.current.y + dx * .95, x: Math.max(-55, Math.min(55, start.current.x - dy * .5)) });
        }}
        onLostPointerCapture={release}
        onClick={e => { if (e.detail === 0 || !moved.current) flip(); }}
      >
        <span className={`star-viewer-card${dragging ? " dragging" : ""}`}
          style={{transform:`rotateX(${angle.x}deg) rotateY(${angle.y}deg)`}}>
          <img draggable="false" src={`/constellations/${entry.id}.webp`} alt="" />
          <StarCardBack entry={entry} />
        </span>
      </button>
    </div>
    <p>拖曳旋轉，點一下翻面</p>
  </Modal>;
}
