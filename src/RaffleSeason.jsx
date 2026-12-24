import { memo, useId, useLayoutEffect, useRef } from "react";
import { SeasonMark } from "./SeasonTheme.jsx";
import { SnowCorners, Wreath } from "./RaffleWinter.jsx";

export function raffleThemeProps(theme, extra = "") {
  const { id, primary, secondary, deep, motion, animateCenter } = theme;
  if (id === "none") return { className: "raffle" + extra };
  return {
    className: "raffle rf-themed" + extra,
    "data-rf-season": id,
    "data-rf-motion": motion,
    "data-rf-center": animateCenter && motion !== "off" ? "on" : "off",
    style: { "--rf-primary": primary, "--rf-secondary": secondary, "--rf-deep": deep },
  };
}

const gold = "#ffdc89";
const ivory = "#fff4cb";
const accent = "var(--rf-primary)";
const light = "var(--rf-light)";
const heart = "M0 33C-10 24-41 7-38-14C-36-34-12-39 0-23C12-39 36-34 38-14C41 7 10 24 0 33Z";
const star = "M0-41 12-14 40-11 19 9 25 38 0 24-25 38-19 9-40-11-12-14Z";
const maple =
  "M0-41 8-26 16-31 12-7 26-21 27-12 40-14 34-1 39 3 15 17 19 26 0 23-19 26-15 17-39 3-34-1-40-14-27-12-26-21-12-7-16-31-8-26Z";
const sparkle = "M0-10Q1-1 8 0Q1 1 0 10Q-1 1-8 0Q-1-1 0-10Z";

function radial(n, paint) {
  return Array.from({ length: n }, (_, i) => (
    <g key={i} transform={`rotate(${(360 * i) / n})`}>
      {paint(i)}
    </g>
  ));
}

function Blossom({ dark = "#f66a92" }) {
  return (
    <>
      {radial(5, () => (
        <>
          <path
            d="M0 6C-24-12-19-33-7-36L0-31 7-36C19-33 24-12 0 6Z"
            fill="#ffe1da"
            stroke={dark}
            strokeWidth="1.5"
          />
          <path d="M0 5Q-16-11-8-23L0-16 8-23Q16-11 0 5" fill={dark} opacity=".86" />
          <path d="M0 0V-18" stroke={ivory} strokeWidth="2" />
          <circle cy="-18" r="2.5" fill={ivory} />
        </>
      ))}
      <circle r="9" fill="#e99b3d" stroke={ivory} strokeWidth="3" />
    </>
  );
}

function Carnation() {
  return (
    <g stroke="#ffcad7" strokeWidth="2.6" strokeLinejoin="round">
      <path
        fill="#fb6995"
        d="M0 35Q-36 31-30 6L-39-1-30-6-36-17-25-17-24-28-13-24-9-34 0-28 10-35 13-23 22-28 24-18 36-18 30-8 39-1 31 6Q38 30 0 35Z"
      />
      <path fill="#eb325d" d="M0 26Q-21 16-27-5L-15-4-15-17-5-12 2-20 7-11 19-18 18-6 29-5Q22 14 0 26Z" />
      <path fill="#ff88a5" d="M-17 4-6 6-3-4 5 0 12-5 17 4Q-1 29-17 4Z" />
    </g>
  );
}

function Maple() {
  return (
    <>
      <path d={maple} fill="#f87332" stroke={gold} strokeWidth="1.5" />
      <path d="M0-40V23L19 26 15 17 39 3 34-1 40-14 27-12 26-21 12-7 16-31 8-26Z" fill="#ffa844" />
      <path
        d="M0 37V-26M-29-7 0 15 29-7M-10-16 0 0 10-16"
        fill="none"
        stroke={ivory}
        strokeLinecap="round"
        strokeWidth="2.5"
      />
    </>
  );
}

function Snowflake() {
  return (
    <>
      {radial(6, () => (
        <path
          d="M0-40V-5M-9-33 0-25 9-33M-12-23 0-13 12-23"
          stroke="#e9ffff"
          fill="none"
          strokeWidth="4"
          strokeLinecap="round"
        />
      ))}
      <path d="M0-14 12-7 12 7 0 14-12 7-12-7Z" fill="#5bcef7" stroke="white" strokeWidth="3" />
      <path d={sparkle} fill="white" />
    </>
  );
}

function Lantern() {
  return (
    <>
      <path d="M0-39V40" stroke={gold} strokeWidth="4" />
      <path d="M-14-32H14V-24H-14ZM-12 18H12V25H-12ZM-4 30H4L7 42H-7Z" fill={gold} />
      <ellipse cy="-3" rx="33" ry="25" fill="#e43938" stroke={gold} strokeWidth="2" />
      <ellipse cy="-3" rx="22" ry="25" fill="#ff6231" stroke="#ffbd69" strokeWidth="2" />
      <ellipse cy="-3" rx="11" ry="25" fill="#ffab48" />
      <path d="M-26-18Q0-25 26-18M-26 12Q0 19 26 12" stroke={ivory} strokeWidth="2" fill="none" />
      <path d={sparkle} transform="translate(0 -3) scale(1.5)" fill={ivory} />
    </>
  );
}

function Lotus() {
  return (
    <>
      <path d="M0 7C-19 0-8-20 3-38Q4-25 10-18Q22 1 0 7" fill={gold} />
      <path d="M0 5Q-8-2 0-18Q12-3 0 5" fill={ivory} />
      {[-1, 1].map((k) => (
        <g key={k} transform={`scale(${k} 1)`} stroke="#ffd4bb" strokeWidth="1.5">
          <path d="M0 21Q18-9 42 0Q32 28 0 21" fill="#c8447e" />
          <path d="M0 26Q-6-2 24-17Q32 13 0 26" fill="#ff7e9a" />
        </g>
      ))}
      <path d="M0 27Q-22 13 0-10Q22 13 0 27" fill="#ffd3af" />
      <path d="M-31 28H31M-16 34H11" stroke="#adffef" strokeWidth="2.5" strokeLinecap="round" />
    </>
  );
}

function Moon({ rabbit }) {
  return (
    <>
      <circle cy="-2" r="34" fill={gold} stroke={ivory} strokeWidth="3" />
      <path d="M10-35A34 34 0 0 1 23 23Q-15 1 10-35" fill="#ffecaf" />
      <g fill="#e69b32" opacity=".45">
        <circle cx="-18" cy="-13" r="6" />
        <circle cx="-8" cy="-20" r="3" />
        <circle cx="-22" r="4" />
      </g>
      {rabbit ? (
        <g stroke="#92434e" strokeWidth="1.8" fill="#fffef3">
          <path d="M-9 32C-32 30-24 12-16 7Q-24-5-19-7Q-14-10-8 3L-2 2Q-2-17 5-19Q14-20 9 3Q24 4 24 19Q25 34-9 32Z" />
          <ellipse cx="4" cy="-6" rx="2.5" ry="9" fill="#ffaabc" stroke="none" />
          <circle cx="-11" cy="16" r="2.5" fill="#62273a" stroke="none" />
          <circle cx="5" cy="16" r="2.5" fill="#62273a" stroke="none" />
          <path d="M-6 20Q-3 24 0 20" fill="none" />
          <circle cx="22" cy="26" r="7" />
        </g>
      ) : (
        <path
          d="M-37 13H-5a7 7 0 1 0-7 7H8M4-12H28a4 4 0 1 0-4 4H39"
          stroke="#fff"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
      )}
    </>
  );
}

function Pumpkin() {
  return (
    <>
      <path d="M-6-14Q-1-34 12-36L16-30Q7-28 5-13" fill="#aee967" />
      {[-14, 14, 0].map((x) => (
        <ellipse
          key={x}
          cx={x}
          cy="5"
          rx="22"
          ry="26"
          fill={x ? "#eb6b22" : "#ffa939"}
          stroke="#ffc14b"
          strokeWidth="2"
        />
      ))}
      <path d="M-25 4-16-9-10 4ZM25 4 16-9 10 4ZM-23 10-8 14-7 19H-1V15L21 10Q0 39-23 10Z" fill="#34173e" />
    </>
  );
}

function Wave() {
  return (
    <>
      <path
        d="M-41-1Q-30-9-17-2T10-2Q23-11 41-2Q30 20 0 19T-41-1"
        fill="#43d1db"
        stroke="#fffcda"
        strokeWidth="2"
      />
      <path
        d="M-34 10Q-23 6-11 12T14 11Q27 5 34 8Q1 42-34 10Z"
        fill="#2188cc"
        stroke="#9affff"
        strokeWidth="2"
      />
    </>
  );
}

function Swallow() {
  return (
    <>
      <path
        d="M-41 1Q-26-13-8-9Q-3-24 35-32Q20-24 12-3L37 2Q18 5 2 9L-8 34-9 13-31 25-17 3Z"
        fill="#b9e6de"
        stroke={ivory}
        strokeWidth="2"
      />
      <path d="M-33-2Q-17-11-6-4Q-1-20 30-30Q12-19 9-1L-8 4-24-2" fill="#1e4761" />
      <circle cx="-22" cy="-4" r="2" fill="white" />
      <path d="M-35 1Q-15 9 4 2Q-16 18-35 1" fill="#f27557" />
    </>
  );
}

function Ear() {
  return (
    <>
      <path d="M0 37V-33" stroke={gold} strokeWidth="3" />
      {[-12, 3, 18].map((y) => (
        <path
          key={y}
          transform={`translate(0 ${y})`}
          d="M0 7Q-14 3-12-10Q0-8 0 7Q0-8 12-10Q14 3 0 7"
          fill="#ffbc52"
        />
      ))}
      <path d="M0-17Q-13-30 0-40Q13-30 0-17" fill={ivory} />
    </>
  );
}

function Motif({ kind, metal }) {
  switch (kind) {
    case "spring":
      return <Blossom />;
    case "summer":
      return (
        <>
          <g transform="translate(0 -8)">
            {radial(12, () => (
              <path d="M0-33 4-23H-4Z" fill={gold} />
            ))}
            <circle r="19" fill="#ffb13b" stroke={ivory} strokeWidth="3" />
          </g>
          <g transform="translate(0 9)">
            <Wave />
          </g>
        </>
      );
    case "autumn":
      return <Maple />;
    case "winter":
      return <Snowflake />;
    case "newyear":
      return (
        <>
          <circle r="34" fill="#2e2258" stroke={metal} strokeWidth="5" />
          {radial(12, (i) => (
            <path d="M0-28V-23" stroke={gold} strokeWidth={i % 3 ? 2 : 5} />
          ))}
          <path d="M-13-14 0 0V-24" fill="none" stroke="white" strokeWidth="4.5" strokeLinecap="round" />
          <circle r="4.5" fill={gold} />
          <path transform="translate(27 -22)" fill={ivory} d={sparkle} />
        </>
      );
    case "lunar":
    case "fu":
      return (
        <>
          <path d="M0-43 43 0 0 43-43 0Z" fill="#c91c2e" stroke={metal} strokeWidth="2.5" />
          <text
            fill={metal}
            y="16"
            textAnchor="middle"
            fontSize="46"
            stroke={gold}
            strokeWidth=".5"
            fontWeight="bold"
            fontFamily="DFKai-SB, BiauKai, KaiTi, serif"
            letterSpacing="0"
          >
            福
          </text>
        </>
      );
    case "lantern":
      return <Lantern />;
    case "valentine":
    case "heart":
      return (
        <>
          <path d={heart} fill="#f03e70" stroke="#ffd4c6" strokeWidth="2.5" />
          <path d="M0-22 16-3-16-3ZM-36-16-16-3-33 0Z" fill="#ff91a6" />
          <path d="M16-3 34-19Q28-40 1-23ZM-16-3 0 31 16-3Z" fill="#ff6584" />
          <path d="M-16-3 0 31-32 2Z" fill="#c9235e" />
          <path transform="translate(-20 -16)" d={sparkle} fill="#fff" />
        </>
      );
    case "children":
      return (
        <>
          <path d="M0 0V41" stroke="#ffe9a9" strokeWidth="5" />
          {radial(4, (i) => (
            <g transform="rotate(24)">
              <path
                d="M0 0V-40L23-19Q27-2 0 0Z"
                fill={["#ff5a81", "#febe3f", "#4ee0be", "#71afff"][i]}
                stroke="#fff9"
                strokeWidth="1.5"
              />
              <path d="M0 0Q22 0 23-19L0 0" fill="#fff7" />
            </g>
          ))}
          <circle r="7" fill={ivory} stroke="#ff9947" strokeWidth="2" />
        </>
      );
    case "qingming":
      return <Swallow />;
    case "mothers":
      return (
        <>
          <path d="M0 39-19 6H19Z" fill="#ffbc97" />
          <path d="M0 19Q-31 17-35-9Q-6-8 0 19Q6-8 35-9Q31 17 0 19Z" fill="#64c689" />
          <g transform="translate(0 -11) scale(.78)">
            <Carnation />
          </g>
          <path
            d="M0 23Q-21 7-18 26Q-14 34 0 23Q21 7 18 26Q14 34 0 23"
            fill="#ff4267"
            stroke={ivory}
            strokeWidth="1.5"
          />
          <circle cy="23" r="4" fill={gold} />
        </>
      );
    case "fathers":
      return (
        <>
          <path d="M-18-32H18L37-11 0 36-37-11Z" fill="#a4d6ff" />
          <path d="M-18-32 0-18-19 1-31-18ZM18-32 0-18 19 1 31-18Z" fill="white" />
          <path d="M-10-23H10L6-10 13 22 0 38-13 22-6-10Z" stroke={ivory} strokeWidth="1.6" fill="#265dd2" />
          <path d="M-5-10H5M-9 7 7-3M-11 21 9 8" stroke={gold} strokeWidth="4" />
        </>
      );
    case "dragonboat":
      return (
        <>
          <path
            d="M-34 9Q-6-44 4-35Q18-28 34 13Q38 30 14 32H-20Q-41 29-34 9"
            fill="#358c60"
            stroke="#e7f39a"
            strokeWidth="2"
          />
          <path d="M-24-7Q-6-44 4-35Q18-28 26-4L3 14" fill="#a8db70" />
          <path d="M-34 8Q-15 14 26-5L34 13Q16 27-22 30" fill="#66bf61" />
          <path d="M-24-6Q-8 16 29 25M27-5Q15 6-30 25" stroke={gold} strokeWidth="4" fill="none" />
          <path
            d="M0 13Q-20-5-18 12Q-16 20 0 13Q20-4 18 12Q16 20 0 13"
            fill="#ef523c"
            stroke={ivory}
            strokeWidth="1.5"
          />
        </>
      );
    case "qixi":
      return (
        <>
          <path
            d={heart}
            transform="translate(0 -19) scale(.53)"
            fill="#ff88ad"
            stroke={ivory}
            strokeWidth="3"
          />
          {[-1, 1].map((k) => (
            <g key={k} transform={`translate(${k * 19} 14) scale(${k * 0.56} .56)`}>
              <Swallow />
            </g>
          ))}
        </>
      );
    case "ghost":
      return <Lotus />;
    case "moon":
    case "midautumn":
      return <Moon rabbit={kind === "midautumn"} />;
    case "national":
      return (
        <>
          {[-1, 1].map((k) => (
            <path
              key={k}
              transform={`translate(${k * 19} 0)`}
              d="M-6-28H6V-9H17V4H6V28H-6V4H-17V-9H-6Z"
              fill="#ea4247"
              stroke={ivory}
              strokeWidth="2.6"
            />
          ))}
          <path d={sparkle} fill={ivory} transform="translate(0 -29) scale(.72)" />
        </>
      );
    case "halloween":
      return <Pumpkin />;
    case "thanksgiving":
      return (
        <>
          {[-32, 32, 0].map((n) => (
            <g key={n} transform={`translate(0 30) rotate(${n}) translate(0 -29) scale(.9)`}>
              <Ear />
            </g>
          ))}
          <path d="M-12 19H12M-8 27H8" stroke="#f56842" strokeWidth="5" strokeLinecap="round" />
        </>
      );
    case "solstice":
      return (
        <>
          <path
            d="M-13-22Q-8-26-13-30M0-27Q5-33 0-37M13-22Q18-26 13-30"
            fill="none"
            stroke={ivory}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <ellipse cy="4" rx="36" ry="11" fill="#fbbe70" stroke="#fff" strokeWidth="2" />
          {[-21, 0, 21].map((x) => (
            <circle
              key={x}
              cx={x}
              cy={x ? 1 : -7}
              r="12"
              fill={x ? "#fff1db" : "#ff8daa"}
              stroke="#db9151"
              strokeWidth="1.2"
            />
          ))}
          <path d="M-36 4Q0 19 36 4Q29 32 0 32T-36 4" fill="#72cbef" stroke="#fff" strokeWidth="2" />
          <path d="M-28 15Q0 25 28 15M-13 34H13" stroke="white" strokeWidth="3" fill="none" />
        </>
      );
    default:
      return (
        <>
          <path d={star} fill={metal} stroke={ivory} strokeWidth="2" />
          <path d="M0-41V0L-40-11-12-14ZM0 0 40-11 19 9 25 38ZM0 0V24L-25 38Z" fill="#fff4be" />
        </>
      );
  }
}

export const SeasonHub = memo(function SeasonHub({ theme, running, won }) {
  const key = useId();
  const face = useRef(null);
  const kind = theme.hub === "auto" ? theme.id : theme.hub;
  const motion =
    theme.centerMotion !== "auto"
      ? theme.centerMotion
      : ["spring", "winter", "children", "star"].includes(kind)
        ? "spin"
        : ["lunar", "fu", "heart", "valentine", "newyear", "national", "christmas"].includes(kind)
          ? "pulse"
          : "float";
  // A rate change preserves the motif's current angle even in a long-running draw.
  useLayoutEffect(() => {
    if (!theme.animateCenter || theme.motion === "off") return;
    const rate = theme.motion === "soft" ? 1 : running ? 2.8 : won ? 1.55 : 1;
    for (const animation of face.current.getAnimations?.({ subtree: true }) || []) {
      animation.updatePlaybackRate?.(rate);
    }
  }, [theme.animateCenter, theme.motion, motion, running, won]);
  return (
    <div className="rf-medallion" ref={face} data-rf-motif={kind} data-rf-move={motion} aria-hidden="true">
      <div className="rf-emblem">
        {kind === "christmas" ? (
          <Wreath />
        ) : (
          <svg viewBox="-50 -50 100 100">
            <defs>
              <linearGradient id={key} x2=".3" y2="1">
                <stop stopColor="#ffd589" />
                <stop offset=".38" stopColor="#fff6ca" />
                <stop offset=".65" stopColor="#f7a849" />
                <stop offset="1" stopColor="#fff485" />
              </linearGradient>
            </defs>
            <Motif kind={kind} metal={`url(#${key})`} />
          </svg>
        )}
      </div>
      <svg className="rf-glisten" viewBox="-50 -50 100 100">
        <path d={sparkle} transform="translate(31 -26) scale(.83)" fill="#fff" />
        <path d={sparkle} transform="translate(-31 26) scale(.52)" fill={ivory} />
      </svg>
    </div>
  );
});

function Firework() {
  return (
    <g className="rf-rosette">
      {radial(16, (i) => (
        <path
          d={i % 2 ? "M0-10V-31" : "M0-14V-43"}
          stroke={i % 2 ? light : accent}
          strokeWidth="2.7"
          strokeDasharray="3 4 8 5"
          strokeLinecap="round"
        />
      ))}
      <path d={sparkle} fill={ivory} />
    </g>
  );
}

function Bunting({ kind }) {
  const flags = kind === "children";
  const colors = ["#ff7195", "#ffcb4d", "#5ed7cb", "#c895ff"];
  return (
    <>
      <path d="M-4 69Q80 74 144-8" stroke={gold} strokeWidth="2" fill="none" />
      {[0, 1, 2, 3].map((i) => (
        <g key={i} transform={`translate(${18 + 33 * i} ${68 - 7 * i - 4 * i * i}) rotate(${-5 - 11 * i})`}>
          {flags ? (
            <path d="M-15 0H15L0 33Z" fill={colors[i]} />
          ) : (
            <path d="M-9 0H9L6 7 11 31 0 42-11 31-6 7Z" fill={i % 2 ? light : accent} stroke={ivory} />
          )}
        </g>
      ))}
    </>
  );
}

function TopCorner({ id, side }) {
  switch (id) {
    case "spring":
    case "mothers":
    case "autumn":
    case "thanksgiving":
      return (
        <>
          <path
            d="M-4 9Q27 54 159 32M31 34Q33 60 74 108M74 40Q86 23 92 0"
            stroke="#b27a5b"
            strokeWidth="5"
            fill="none"
          />
          {[
            [30, 36, 1],
            [61, 82, 0.8],
            [86, 35, 0.67],
            [128, 35, 0.51],
          ].map(([x, y, s], i) => (
            <g key={i} transform={`translate(${x} ${y}) scale(${s}) rotate(${i * 65 + 20})`}>
              {id === "autumn" || id === "thanksgiving" ? (
                <Maple />
              ) : id === "mothers" ? (
                <Carnation />
              ) : (
                <Blossom dark="#ff89b2" />
              )}
            </g>
          ))}
        </>
      );
    case "summer":
    case "qingming":
      return (
        <>
          <path d="M0 8Q85 47 162-6" fill="none" stroke="#8ac465" strokeWidth="4" />
          {[0, 1, 2, 3].map((i) => (
            <g key={i} transform={`translate(${18 + i * 35} ${i === 3 ? 14 : 21}) scale(${1 - i * 0.15})`}>
              <path d="M0 0Q28 52-10 120" stroke="#92d392" fill="none" strokeWidth="2" />
              {[12, 40, 70].map((y) => (
                <path
                  key={y}
                  transform={`translate(${-y * y * 0.002} ${y})`}
                  d="M11 0Q41 12 34 43Q29 23 11 0Q-12 18-9 37Q-18 12 11 0"
                  fill={y === 12 ? "#5fc47f" : "#abdf7a"}
                />
              ))}
            </g>
          ))}
        </>
      );
    case "children":
    case "fathers":
      return <Bunting kind={id} />;
    case "halloween":
      return (
        <>
          <path
            d="M0 109Q63 79 114 0M0 76Q34 52 77 0M0 34Q26 21 36 0M7 0 35 86M4 4 82 48"
            fill="none"
            stroke="#d5b6ff"
            strokeWidth="1.5"
          />
          <path
            d="M42 58Q68 51 77 65L75 51 86 56 97 50 95 66Q114 47 139 59Q120 61 122 81Q103 74 87 95Q71 74 56 82Q61 69 42 58"
            fill="#171027"
            stroke={light}
            strokeWidth="2"
          />
          <path d="M81 68H84M90 68H93" stroke={gold} strokeWidth="3" />
        </>
      );
    case "midautumn":
      return (
        <>
          <g transform="translate(56 54)">
            <Moon />
          </g>
          <path
            d="M0 41H66M0 49H40M62 96H123a8 8 0 1 0-8 8H144M102 114H125"
            fill="none"
            stroke={ivory}
            strokeWidth="2"
          />
        </>
      );
    case "newyear":
    case "national":
      return (
        <>
          <g transform="translate(58 63) scale(1.33)">
            <Firework />
          </g>
          <g transform="translate(128 30) scale(.6)">
            <Firework />
          </g>
        </>
      );
    default:
      return (
        <>
          {[
            [29, 91, 0.67],
            [77, 51, 0.95],
            [129, 32, 0.48],
          ].map(([x, y, s], i) => (
            <g key={i} transform={`translate(${x} ${y + (side ? (i % 2 ? 25 : -16) : 0)}) scale(${s})`}>
              <path d="M0-170V-25" stroke={gold} strokeWidth="1.6" />
              {id === "valentine" ? (
                <path d={heart} fill={i % 2 ? accent : light} stroke={ivory} strokeWidth="2" />
              ) : id === "qixi" ? (
                <path d={star} fill={i % 2 ? gold : accent} stroke={ivory} strokeWidth="2" />
              ) : id === "winter" || id === "solstice" ? (
                <Snowflake />
              ) : (
                <Lantern />
              )}
            </g>
          ))}
        </>
      );
  }
}

function Skyline({ side, haunted }) {
  return (
    <>
      <path d="M-2 112 35 97 56 105 92 66 183 157H-2Z" fill={accent} opacity=".23" />
      {[
        [26, 61, 1.1],
        [86, 89, 0.83],
        [127, 118, 0.5],
      ].map(([x, y, s], i) => (
        <g key={i} transform={`translate(${x} ${y + (side ? 10 : -6)}) scale(${s})`}>
          <path
            fill="var(--rf-ink)"
            stroke={light}
            strokeWidth="1.5"
            d={
              haunted
                ? "M-20 115V0H-29Q-5-18 0-42Q5-18 29 0H20V115"
                : "M-20 115V0H-9V-16H-1V-31H1V-16H9V0H20V115"
            }
          />
          <path
            d="M-10 7V90M0 7V90M10 7V90"
            stroke={gold}
            strokeWidth="4"
            strokeDasharray={i === 0 ? "5 6 11 8" : "8 4"}
          />
        </g>
      ))}
    </>
  );
}

function Pagoda({ side }) {
  return (
    <>
      <path d="M0 37 25 74 45 66 120 126 175 130 211 160H0" fill={accent} opacity=".35" />
      {[0, 1, 2, 3].slice(side ? 1 : 0).map((i) => (
        <g key={i} transform={`translate(46 ${42 + i * 28}) scale(${0.72 + i * 0.13} 1)`}>
          <path d="M-27-4H27V32H-27" fill="var(--rf-ink)" stroke={gold} />
          <path d="M-22 13H23" stroke="#ffb64f" strokeWidth="10" strokeDasharray="6 3" />
          <path
            d="M0-27V-15Q22 2 41-7Q33 4 25 4H-26Q-34 3-41-7Q-26 2 0-15"
            fill="#251129"
            stroke={gold}
            strokeWidth="1.6"
          />
        </g>
      ))}
      <path d="M10 138H138a9 9 0 1 0-9 9H174M94 119H155" stroke={gold} fill="none" strokeWidth="2" />
    </>
  );
}

function Shore({ id }) {
  return (
    <>
      <path d="M0 71Q48 64 79 103L96 99Q138 112 220 150H0" fill={accent} opacity=".25" />
      <path d="M0 99Q45 89 81 129Q114 124 182 164H0Z" fill="#39b2c5" opacity=".35" />
      <path d="M0 110H46M55 120H94M18 129H35M55 137H130" stroke={light} strokeWidth="2" opacity=".65" />
      {id === "ghost" ? (
        <>
          <g transform="translate(46 97) scale(1.17)">
            <Lotus />
          </g>
          <g transform="translate(120 136) scale(.61)">
            <Lotus />
          </g>
        </>
      ) : id === "dragonboat" ? (
        <>
          <path
            d="M0 104Q38 119 98 102L121 75 143 112 125 106Q104 136 30 136L0 115Z"
            fill="#41b293"
            stroke={gold}
            strokeWidth="3"
          />
          <path
            d="M120 89 108 70 126 78 128 70 151 91 147 103 130 99Z"
            fill="#ff7c3f"
            stroke={gold}
            strokeWidth="2"
          />
          <circle cx="132" cy="87" r="3" fill="#25193e" />
          <path d="M23 84 57 132M53 84 87 132" stroke="#f6bd59" strokeWidth="5" />
        </>
      ) : id === "lantern" ? (
        <g transform="translate(49 81)">
          <Lantern />
        </g>
      ) : (
        <path d="M42 19V104H4ZM48 43 90 104H48ZM5 111H108L81 133H18Z" fill={ivory} />
      )}
      <g transform="translate(32 141) scale(1.4)">
        <Wave />
      </g>
      <g transform="translate(130 151) scale(1.2)">
        <Wave />
      </g>
    </>
  );
}

function BottomCorner({ id, side }) {
  if (["summer", "lantern", "dragonboat", "ghost"].includes(id)) return <Shore id={id} />;
  const skyline = ["newyear", "national", "halloween"].includes(id);
  const pagoda = ["lunar", "midautumn"].includes(id);
  return (
    <>
      {skyline ? (
        <Skyline side={side} haunted={id === "halloween"} />
      ) : pagoda ? (
        <Pagoda side={side} />
      ) : (
        <>
          <path d="M0 81Q48 70 76 104Q108 101 166 152H0Z" fill={light} opacity=".24" />
          <path
            d="M-10 83Q52 112 46 156Q17 124-10 83M15 61Q62 75 56 138Q27 122 15 61M88 72Q94 121 62 141Q59 95 88 72"
            fill={accent}
            opacity=".65"
          />
        </>
      )}
      <path
        d="M0 131Q48 118 91 141Q137 135 196 158H240V160H0"
        fill="var(--rf-deep)"
        stroke={light}
        strokeWidth="2.2"
      />
      <path d="M0 143Q32 141 91 152Q161 150 195 161H0Z" fill={accent} opacity=".57" />
      {id === "halloween" ? (
        <g transform="translate(58 122)">
          <Pumpkin />
        </g>
      ) : id === "solstice" ? (
        <g transform="translate(52 108) scale(1.25)">
          <Motif kind={id} />
        </g>
      ) : id === "qingming" ? (
        <g transform="translate(52 68)">
          <Swallow />
        </g>
      ) : id === "fathers" ? (
        <path
          d="M61 105Q0 36 8 102T61 105Q108 57 112 101T61 105"
          fill={accent}
          stroke={gold}
          strokeWidth="3"
        />
      ) : id === "qixi" ? (
        <path d="M0 138Q68 54 121 143H108Q58 81 0 155Z" fill={gold} />
      ) : ["children", "valentine"].includes(id) ? (
        [
          [29, 69],
          [72, 44],
          [91, 91],
        ].map(([x, y], i) => (
          <g key={i} transform={`translate(${x} ${y})`}>
            <path d={`M0 5L${50 - x} ${150 - y}`} stroke={gold} strokeWidth="1.3" />
            {id === "children" ? (
              <ellipse rx="21" ry="29" fill={[accent, light, gold][i]} />
            ) : (
              <path d={heart} fill={[accent, light, "#f45476"][i]} transform="scale(.7)" />
            )}
            <path d="M-13-6Q-13-13-7-15" fill="none" stroke={ivory} strokeWidth="4" strokeLinecap="round" />
          </g>
        ))
      ) : (
        !skyline &&
        !pagoda &&
        [
          [28, 120, 1],
          [77, 106, 0.87],
          [108, 136, 0.62],
        ].map(([x, y, s], i) => (
          <g key={i} transform={`translate(${x} ${y}) scale(${s}) rotate(${-26 + i * 24})`}>
            {id === "thanksgiving" ? (
              <Ear />
            ) : id === "autumn" ? (
              <Maple />
            ) : id === "mothers" ? (
              <Carnation />
            ) : (
              <Blossom />
            )}
          </g>
        ))
      )}
    </>
  );
}

function Drift({ theme }) {
  const rising = ["lantern", "bubble", "ember", "heart"].includes(theme.ambient);
  return (
    <div className="rf-drift" aria-hidden="true">
      {Array.from({ length: theme.motion === "soft" ? 4 : 12 }, (_, i) => (
        <span
          key={i}
          style={{
            left: (i % 2 ? 84 : 1) + ((i * 11) % 14) + "%",
            animationDelay: -(i * 1.89 + 0.4) + "s",
            animationDuration:
              ((theme.ambient === "rain" ? 3 : 6) + (i % 5)) * (theme.motion === "soft" ? 1.7 : 1) + "s",
            animationDirection: rising ? "reverse" : "normal",
          }}
        >
          <SeasonMark kind={theme.ambient} size={9 + (i % 7)} />
        </span>
      ))}
    </div>
  );
}

export const SeasonScenery = memo(function SeasonScenery({ theme }) {
  const { id, particles, motion } = theme;
  if (id === "none") return null;
  return (
    <>
      {id === "christmas" || id === "winter" ? (
        <SnowCorners festive={id === "christmas"} />
      ) : (
        <div className="rf-scenery" aria-hidden="true">
          {[0, 1].map((side) => (
            <div key={side}>
              <svg className="rf-ornaments" viewBox="0 0 160 155">
                <TopCorner id={id} side={side} />
              </svg>
              <svg className="rf-pines" viewBox="0 0 240 160">
                <BottomCorner id={id} side={side} />
              </svg>
            </div>
          ))}
        </div>
      )}
      {particles && motion !== "off" && <Drift theme={theme} />}
    </>
  );
});
