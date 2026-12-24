const labels = [
  { topic: 'Light', position: '122 30', text: 'light' },
  { topic: 'Water', position: '118 206', text: 'water' },
  { topic: 'Carbon', position: '365 76', text: 'CO₂' },
] as const;
export type Topic = (typeof labels)[number]['topic'];
export function PlantDiagram({ active }: { active: Topic }) {
  return (
    <svg
      viewBox="0 0 440 270"
      role="img"
      aria-label="A flowering plant takes in light, water and carbon dioxide"
      xmlns="http://www.w3.org/2000/svg"
    >
      <g stroke="#283931" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M222 242Q186 139 237 62" fill="none" strokeWidth="8" />
        <path d="M222 242Q186 139 237 62" fill="none" stroke="#98b86b" strokeWidth="3" />
        <path
          d="M208 184Q131 196 100 102Q201 109 208 184M210 153Q220 83 332 107Q296 177 210 153"
          fill="#7faf68"
        />
        <path
          d="M120 119L208 184M146 139l-4 -18m27 35l-26 -1m45 16l-8 -28M210 153l96 -39m-73 29l20 -25m7 16l23 6"
          fill="none"
          strokeWidth="1.7"
        />
        <g transform="translate(239 57)">
          {Array.from({ length: 11 }, (_, index) => (
            <ellipse
              key={index}
              rx="12"
              ry="28"
              cy="-28"
              fill="#fffbec"
              transform={`rotate(${(index * 360) / 11})`}
            />
          ))}
          <circle r="23" fill="#ffb53f" />
          <path d="M-8 -6v5m15 -5v5M-6 7q6 6 12 -1" fill="none" />
        </g>
        <g transform="translate(66 53)" stroke="currentColor">
          {Array.from({ length: 12 }, (_, index) => (
            <path key={index} d="M0 -30v-10" transform={`rotate(${index * 30})`} />
          ))}
          <circle r="24" fill="#ffce50" />
        </g>
        <path
          d="M110 57q42 -23 77 5l-14 -1m14 1l-6 -12M391 91q-3 28 -45 34l9 -11m-9 11l15 4M122 214q-23 20 49 25l-13 -9m13 9l-14 6"
          stroke="currentColor"
          fill="none"
        />
        <path d="M195 256q-7 -18 13 -20q15 -18 27 1q21 -1 19 19Z" fill="#d68b55" />
        <path d="M87 227q-23 -1 0 -31q23 30 0 31Z" fill="#8cceea" />
      </g>
      {labels.map(({ topic, position, text }) => (
        <g key={topic} transform={`translate(${position})`}>
          {active === topic && (
            <rect
              className="highlight"
              x="-8"
              y="-21"
              width="66"
              height="28"
              rx="7"
              fill="var(--marker)"
            />
          )}
          <text fontSize="25" fill="currentColor">
            {text}
          </text>
        </g>
      ))}
    </svg>
  );
}
