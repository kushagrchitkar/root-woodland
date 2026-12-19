/** Small woodcut motifs shared by the title page and the Autumn board.
 * Keep detail in the definitions so each tree on the board is a single SVG use.
 */
export function TreeDefs() {
  return (
    <defs>
      <g id="fir" strokeLinejoin="round" strokeLinecap="round">
        <ellipse cx="2" cy="15" rx="14" ry="4" fill="#193b2e" opacity=".44" />
        <path d="M-2 16 -1 3H2L3 16Z" fill="#9e663b" stroke="#37341f" strokeWidth="1.6" />
        <path
          d="M0-26 Q4-15 10-10 L6-10 Q9-4 14 0 L9 0 Q13 7 17 9 Q7 13-1 10 Q-6 12-16 9 Q-10 3-9 0 L-13 1 Q-7-6-6-10 L-10-9 Q-3-17 0-26Z"
          fill="currentColor"
          stroke="#1e4230"
          strokeWidth="1.6"
        />
        <path
          d="M0-24 1-14 7-10 2-10 4-5 11-1 4-2 8 5 14 9Q9 11-2 9 L1 5 0 0-5 2-1-5-5-7 0-9Z"
          fill="#123c33"
          opacity=".48"
        />
        <path
          d="M-7-11-1-21-2-14ZM-10-1-4-9-5-4 0-6Q-3-2-10-1M-12 8-7 1-6 4-2 2Q-4 7-12 8"
          fill="#e4e792"
          opacity=".48"
        />
        <path d="M0 4V10 M-3 6 0 8 4 5 M-4-3 0 0 3-2" fill="none" stroke="#193e2e" strokeWidth="1.3" />
      </g>
      <g id="oak" strokeLinejoin="round" strokeLinecap="round">
        <ellipse cx="3" cy="14" rx="16" ry="4.5" fill="#193822" opacity=".38" />
        <path
          d="M-9 9Q-19 9-18 0Q-18-6-14-8Q-15-16-8-17Q-4-24 5-21Q11-21 12-14Q19-13 17-5Q22 1 15 6Q12 11 5 8Q-2 14-9 9Z"
          fill="currentColor"
          stroke="#384122"
          strokeWidth="1.5"
        />
        <path
          d="M-16 1Q-12 7-8 3Q-3 9 1 3Q9 6 9 0Q15-1 13-9Q16-8 16-5Q21 1 14 5Q11 10 5 7Q-2 12-8 8Q-16 9-16 1Z"
          fill="#553814"
          opacity=".28"
        />
        <path
          d="M-15-4Q-15-9-10-10Q-12-17-5-16Q-3-21 3-19Q9-19 9-14Q4-16 2-12Q-2-14-5-10Q-12-10-10-5Z"
          fill="#fff2ae"
          opacity=".42"
        />
        <path
          d="M-12-1-9 0M-4-7-1-8M7-9 9-8M4-3 7-4"
          fill="none"
          stroke="#fff6b0"
          opacity=".65"
          strokeWidth="1.8"
        />
        <path d="M-2 15 0-6 2 15Z M0 8-7 0M0 5 6-1" fill="#85502e" stroke="#54371c" strokeWidth="1.7" />
      </g>
      <g id="aspen" strokeLinecap="round">
        <ellipse cx="3" cy="14" rx="12" ry="4" fill="#143527" opacity=".39" />
        <path
          d="M0-24C5-25 14-10 14-1Q14 10 0 10Q-15 10-14-2C-13-11-5-24 0-24Z"
          fill="currentColor"
          stroke="#384122"
          strokeWidth="1.5"
        />
        <path d="M-12 0Q-11-14 0-22Q4-21 6-14Q2-16-2-10L-3-13-7-6-8-8Z" fill="#fff0a1" opacity=".44" />
        <path d="M-11 4Q-5 6 0 3Q7 3 8-4L10-3 10-9Q18 6 4 9Q-5 10-11 4" fill="#47341e" opacity=".33" />
        <path d="M0 15V-12M0 6-8-1M0 0 6-6M0-5-4-9" fill="none" stroke="#55391f" strokeWidth="1.8" />
        <path d="M-6-4-8-6M5-11 4-9M7 2 9 0" stroke="#fff1a7" strokeWidth="1.7" opacity=".72" />
      </g>
    </defs>
  )
}

/** A seamless fringe of trees beyond the playable clearings. Repeat one
 * staggered grove, including crowns that straddle the edges of its tile. */
const GROVE_W = 382
const GROVE_H = 216
const GROVE = [
  [2, 25, 1.65, 'fir', '#327158'],
  [57, 11, 1.54, 'oak', '#739448'],
  [109, 14, 1.55, 'aspen', '#da882f'],
  [163, 25, 2.21, 'fir', '#2e7253'],
  [220, 16, 1.59, 'oak', '#68954a'],
  [268, 20, 1.46, 'aspen', '#bf5429'],
  [319, 14, 1.87, 'fir', '#418657'],
  [367, 39, 1.4, 'oak', '#719345'],
  [32, 63, 1.64, 'oak', '#c19433'],
  [84, 71, 1.91, 'fir', '#428354'],
  [132, 50, 1.45, 'oak', '#a7aa47'],
  [188, 74, 1.91, 'oak', '#4e823b'],
  [253, 64, 1.97, 'fir', '#226052'],
  [299, 57, 1.53, 'oak', '#c58231'],
  [343, 81, 2.26, 'fir', '#30705a'],
  [5, 109, 2.25, 'fir', '#3e8256'],
  [52, 112, 1.52, 'aspen', '#668f4b'],
  [114, 123, 1.98, 'oak', '#598a46'],
  [167, 104, 1.76, 'aspen', '#dd8d32'],
  [213, 125, 2.23, 'fir', '#35734b'],
  [276, 122, 1.99, 'oak', '#628a41'],
  [320, 128, 1.4, 'aspen', '#ba6037'],
  [362, 120, 1.66, 'oak', '#658c43'],
  [32, 163, 1.63, 'oak', '#477c4b'],
  [80, 172, 2.14, 'fir', '#306753'],
  [142, 166, 1.8, 'fir', '#377953'],
  [188, 162, 1.61, 'oak', '#a9a839'],
  [249, 182, 1.78, 'fir', '#428457'],
  [298, 170, 1.68, 'oak', '#597d40'],
  [356, 169, 1.9, 'fir', '#2b624f'],
  [17, 204, 1.6, 'aspen', '#819b45'],
  [101, 206, 1.74, 'oak', '#d0842e'],
  [216, 205, 1.5, 'oak', '#427a46'],
  [279, 217, 1.44, 'fir', '#39734b'],
] as const

export function GrovePattern() {
  return (
    <pattern id="grove" patternUnits="userSpaceOnUse" width={GROVE_W} height={GROVE_H}>
      {[-GROVE_H, 0, GROVE_H].map((dy) =>
        GROVE.map(([x, y, scale, shape, color], i) => {
          const cy = y + dy
          if (cy + scale * 20 < 0 || cy - scale * 27 > GROVE_H) return null
          const tree = (cx: number) => (
            <use
              key={cx}
              href={'#' + shape}
              color={color}
              transform={`translate(${cx} ${cy}) scale(${scale})`}
            />
          )
          return (
            <g key={`${dy}-${i}`}>
              {tree(x)}
              {x < scale * 21 && tree(x + GROVE_W)}
              {x + scale * 21 > GROVE_W && tree(x - GROVE_W)}
            </g>
          )
        }),
      )}
    </pattern>
  )
}

/** A wide landscape cropped around the sun at phone widths. */
export function TitleGrove() {
  return (
    <svg
      className="title-grove"
      aria-hidden="true"
      focusable="false"
      viewBox="-1600 0 3680 230"
      preserveAspectRatio="xMidYMid slice"
    >
      <TreeDefs />
      <defs>
        <linearGradient id="dawn" x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="#f3a34d" />
          <stop offset=".62" stopColor="#ffd37c" />
          <stop offset="1" stopColor="#ffedac" />
        </linearGradient>
        <radialGradient id="sun">
          <stop stopColor="#fffbd0" />
          <stop offset=".37" stopColor="#fff5ae" stopOpacity=".8" />
          <stop offset="1" stopColor="#ffe18d" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="undergrowth" x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="#25523b" />
          <stop offset=".62" stopColor="#173e32" />
          <stop offset="1" stopColor="#14392e" />
        </linearGradient>
        <pattern id="ridge" y="47" width="149" height="93" patternUnits="userSpaceOnUse">
          <path
            fill="#35644b"
            d="M0 43 11 24 7 25 15 10 23 26 19 25 27 38 38 18 33 19 43 0 53 21 50 20 63 45 71 30 68 31 76 16 89 42 98 29 92 30 103 7 115 31 111 29 119 46 125 34 122 35 134 13 144 32 140 30 149 43V93H0Z"
          />
          <path
            d="M0 62 14 36 26 60 43 30 58 60 78 42 85 58 97 35 112 55 124 26 142 57 149 62V93H0Z"
            fill="#1b4739"
          />
        </pattern>
        <g id="frond">
          <path d="M0 0Q21-25 59-25" fill="none" stroke="#ca9c43" strokeWidth="1.5" />
          <path
            d="M10-8Q6-19 10-25Q20-17 10-8M18-14Q17-26 26-31Q28-18 18-14M32-20Q36-33 46-33Q44-22 32-20M43-23Q49-16 59-19Q54-25 43-23M28-18Q38-9 47-13Q39-20 28-18M13-9Q19 0 32-6Q26-13 13-9"
            fill="currentColor"
          />
          <path d="M49-25Q57-31 66-27Q60-22 49-25" fill="#f6bd46" />
          <circle cx="5" cy="-16" r="3" fill="#d9572b" />
          <circle cx="2" cy="-10" r="2.5" fill="#ff923b" />
        </g>
      </defs>
      <rect x="-1600" width="3680" height="230" fill="#14392e" />
      <rect x="-1600" width="3680" height="92" fill="url(#dawn)" />
      <circle cx="240" cy="63" r="130" fill="url(#sun)" />
      <circle cx="240" cy="57" r="43" fill="#fff4bc" />
      <path
        fill="#fff3b7"
        opacity=".74"
        d="M64 34Q75 25 92 28Q100 19 119 23Q134 13 149 24Q164 23 177 30ZM293 34Q300 31 308 32Q322 16 341 26Q352 20 364 30Q384 31 389 37ZM172 14Q186 10 204 14Z"
      />
      <path
        d="M144 50H188M309 44H330M81 21H103M257 23H275"
        stroke="#fff3b7"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M174 28Q179 27 182 32Q183 26 189 26M285 20Q290 18 294 24Q297 19 302 20M304 13Q307 12 310 15Q312 10 316 12"
        stroke="#784728"
        strokeWidth="2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M-1600 59H-87Q15 8 113 42L198 72 248 74 354 47Q442 21 515 63H2080V95H-1600Z"
        fill="#b79048"
      />
      <path d="M-1600 76H-73Q-6 38 118 62L238 85 423 43 532 72H2080V97H-1600Z" fill="#688044" />
      <rect x="-1600" y="47" width="3680" height="45" fill="url(#ridge)" opacity=".68" />
      <path d="M-1600 90H99Q240 73 381 90H2080V230H-1600Z" fill="url(#undergrowth)" />
      <path d="M98 91Q237 77 382 91Q281 87 239 92Q167 87 98 91Z" fill="#c4b74b" />
      {[false, true].map((mirror) => (
        <g key={String(mirror)} transform={mirror ? 'translate(480 0) scale(-1 1)' : undefined}>
          <use href="#fir" transform="translate(-235 74) scale(3.8)" color="#367356" />
          <use href="#oak" transform="translate(-164 61) scale(3.3)" color="#a0a047" />
          <use href="#fir" transform="translate(-116 67) scale(3.5)" color="#205940" />
          <use href="#aspen" transform="translate(-65 63) scale(3)" color="#e7a737" />
          <use href="#fir" transform="translate(-23 54) scale(4.3)" color="#307454" />
          <use href="#fir" transform="translate(85 76) scale(2.7)" color="#396b41" />
          <use href="#aspen" transform="translate(111 72) scale(1.55)" color="#db932d" />
          <use
            href="#oak"
            transform="translate(52 69) scale(2.4)"
            color={mirror ? '#94a836' : '#da7929'}
          />
          <use href="#fir" transform="translate(9 64) scale(3.65)" color="#2e6748" />
          <path
            d="M-355 129Q-308 74-261 96T-160 98T-86 81Q-53 88-30 65Q5 75 26 106Q57 96 70 118T123 169Q18 137-130 146T-355 129Z"
            fill="#173f33"
          />
          <path
            d="M-109 118Q-87 77-55 83Q-35 56 2 85Q25 82 44 103Q52 154 21 150T-102 149Z"
            fill="#14392e"
          />
          <use href="#frond" transform="translate(6 103) rotate(-5) scale(1.05)" color="#a6b748" />
          <use href="#frond" transform="translate(32 160) rotate(-96) scale(.95)" color="#638f43" />
          <use href="#frond" transform="translate(55 193) rotate(-35) scale(1.04)" color="#426e37" />
          <use href="#frond" transform="translate(90 85) rotate(28) scale(.68)" color="#e4b64a" />
          <use href="#frond" transform="translate(-20 127) rotate(-100) scale(1.84)" color="#719343" />
          <use href="#frond" transform="translate(-153 129) rotate(-33) scale(2)" color="#749647" />
          <use href="#frond" transform="translate(-167 109) rotate(-124) scale(1.4)" color="#577c40" />
          <path
            d="M61 146l2 6 5 1-5 2-2 6-2-6-5-2 5-1ZM128 35l1 4 4 1-4 1-1 4-1-4-4-1 4-1Z"
            fill="#ffda67"
          />
        </g>
      ))}
    </svg>
  )
}

/** A pair of engraved bay branches around the cup on both end screens. */
export function Laurels() {
  return (
    <svg viewBox="0 0 240 88" className="laurels" aria-hidden="true" focusable="false">
      {[false, true].map((mirror) => (
        <g key={String(mirror)} transform={mirror ? 'translate(240 0) scale(-1 1)' : undefined}>
          <path
            d="M100 79Q53 74 50 17"
            fill="none"
            stroke="#99601f"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M51 34Q35 18 46 2Q56 17 51 34M56 47Q33 42 31 25Q48 28 56 47M66 62Q39 64 33 48Q53 45 66 62M82 74Q59 85 47 69Q63 60 82 74"
            fill="#d98b1c"
            stroke="#995715"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M54 40Q52 18 69 14Q70 31 54 40M62 57Q57 36 74 31Q78 46 62 57M76 69Q69 57 81 47Q89 61 76 69M94 78Q83 75 88 62Q100 68 94 78"
            fill="#f6bf37"
            stroke="#995715"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <path
            d="M48 12 51 30M38 32 53 45M40 52 61 60M54 71 76 74"
            stroke="#ffe392"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M19 41 22 50 29 53 22 56 19 64 16 56 9 53 16 50ZM80 4 82 10 88 12 82 14 80 20 78 14 72 12 78 10Z"
            fill="#f3b62e"
            stroke="#aa6013"
            strokeWidth="1"
          />
          <circle cx="23" cy="19" r="2" fill="#d7902b" />
          <circle cx="32" cy="74" r="2" fill="#d7902b" />
        </g>
      ))}
    </svg>
  )
}
