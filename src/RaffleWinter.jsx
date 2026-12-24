import { memo } from "react";

export const Wreath = memo(function Wreath() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className="rf-wreath">
      <circle
        cx="50"
        cy="50"
        r="39"
        stroke="#115347"
        strokeWidth="15"
        fill="none"
      />
      {Array.from({ length: 24 }, (_, i) => (
        <g key={i} transform={`rotate(${i * 15} 50 50)`}>
          <path
            d="M45 11Q52 2 61 5L54 10 61 11 51 14 55 19Q48 18 45 11"
            fill={i % 2 ? "#33946a" : "#17705e"}
          />
          <path d="M45 11 56 8" stroke="#afce83" strokeWidth=".85" />
          {i % 2 === 0 && (
            <circle
              cx="47"
              cy="11"
              r="3.1"
              fill={i % 4 ? "#ffcd62" : "#fa4850"}
            />
          )}
        </g>
      ))}
      <path
        fill="#ffce65"
        d="M50 23 57 40 76 42 62 55 66 74 50 64 34 74 38 55 24 42 43 40Z"
      />
      <path
        fill="#fff0ae"
        d="M50 23V50L24 42 43 40ZM50 50 76 42 62 55 66 74ZM50 50V64L34 74Z"
      />
      <path
        fill="#b22239"
        d="M50 84 35 99 34 93 27 93 42 82H58L73 93H66L65 99Z"
      />
      <path
        fill="#ea404c"
        stroke="#ff9175"
        d="M50 84Q29 69 33 87Q34 94 50 84Q66 94 67 87Q71 69 50 84Z"
      />
      <circle cx="50" cy="84" r="4" fill="#ffd06a" />
    </svg>
  );
});

function Pine({ x, y, scale, festive }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      <path fill="#123d3a" d="M-4 0H4V-24H-4Z" />
      {[0, 1, 2, 3].map((i) => (
        <g
          key={i}
          transform={`translate(0 ${-10 - i * 21}) scale(${1 - i * 0.17})`}
        >
          <path
            fill={i % 2 ? "#196355" : "#115048"}
            d="M0-56Q11-25 36-6Q0 6-36-6Q-11-25 0-56"
          />
          <path
            fill="#cde5e8"
            d="M0-56Q9-32 23-19L10-22 12-17 0-22-11-16-10-22-23-19Q-9-32 0-56"
          />
          {festive && (
            <>
              <path
                d="M-26-15Q-2-4 25-17"
                stroke="#ffdb86"
                fill="none"
                strokeWidth="1.6"
              />
              {[-19, 0, 19].map((v, j) => (
                <circle
                  key={j}
                  cx={v}
                  cy={j === 1 ? -10 : -13}
                  r="3"
                  fill={(i + j) % 2 ? "#ff595c" : "#ffe08b"}
                />
              ))}
            </>
          )}
        </g>
      ))}
      {festive && (
        <path
          d="M0-113 3-105 12-104 5-98 7-89 0-94-7-89-5-98-12-104-3-105Z"
          fill="#ffdf84"
        />
      )}
    </g>
  );
}

export const SnowCorners = memo(function SnowCorners({ festive = true }) {
  return (
    <div aria-hidden="true" className="rf-scenery">
      {[0, 1].map((side) => (
        <div key={side}>
          <svg className="rf-ornaments" viewBox="0 0 130 148">
            {[
              [20, 43, 8],
              [53, 89, 17],
              [91, 26, 12],
            ].map(([x, y, r], i) => (
              <g
                key={i}
                transform={`translate(${x} ${y + (side ? (i === 1 ? -26 : 22) : 0)})`}
              >
                <path d="M0-130V0" stroke="#d1af6b" />
                <g transform={`scale(${r / 16})`}>
                  <rect
                    x="-5"
                    y="-3"
                    width="10"
                    height="7"
                    rx="2"
                    fill="#e6be6d"
                  />
                  {festive ? <circle
                    cy="18"
                    r="16"
                    fill={i === 1 ? "#b32741" : "#cca05b"}
                    stroke="#ffe09c"
                  /> : <g transform="translate(0 18)" stroke="#dbfaff" strokeWidth="2.4" fill="none">
                    {[0, 60, 120, 180, 240, 300].map(a =>
                      <path key={a} transform={`rotate(${a})`} d="M0 0V-18M-5-14 0-8 5-14"/>
                    )}
                  </g>}
                  {festive && <><path
                    d="M-15 14Q0 21 15 14M-15 21Q0 28 15 21"
                    stroke="#ffebbb"
                    fill="none"
                  />
                  <path
                    d="M-10 11Q-8 7-5 7"
                    stroke="#fffc"
                    strokeWidth="3"
                    strokeLinecap="round"
                  /></>}
                </g>
              </g>
            ))}
            <path
              fill="#ffe8a5"
              d="M93 69 95 78 102 80 95 82 93 91 91 82 84 80 91 78ZM22 100 24 106 29 108 24 110 22 116 20 110 15 108 20 106Z"
            />
          </svg>
          <svg className="rf-pines" viewBox="0 0 180 180">
            <path d="M0 144Q48 109 136 178H0Z" fill="#83b7c6" />
            <Pine x={12} y={148} scale={side ? 1.45 : 1.15} />
            <Pine x={80} y={160} scale={0.8} />
            <Pine x={44} y={157} scale={side ? 1.06 : 1.4} festive={festive} />
            <path d="M0 151C70 133 91 169 180 180H0Z" fill="#def2f3" />
            <path d="M0 166Q43 145 128 180H0Z" fill="#fff" />
          </svg>
        </div>
      ))}
    </div>
  );
});
