export interface Slice {
  label: string;
  value: number;
  color: string;
}

export function Donut({
  data,
  size = 170,
  centerLabel,
  formatValue,
  selected,
  onSliceClick,
}: {
  data: Slice[];
  size?: number;
  centerLabel?: string;
  formatValue?: (v: number) => string;
  selected?: string | null;
  onSliceClick?: (label: string) => void;
}) {
  const total = data.reduce((a, d) => a + d.value, 0);
  const cxy = size / 2;
  const stroke = size * 0.16;
  const r = size / 2 - stroke / 2 - 2;
  const circ = 2 * Math.PI * r;
  let acc = 0;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="Spending breakdown"
    >
      <circle
        cx={cxy}
        cy={cxy}
        r={r}
        fill="none"
        style={{ stroke: 'var(--track)' }}
        strokeWidth={stroke}
      />
      {total > 0 &&
        data.map((d) => {
          const len = (d.value / total) * circ;
          const pct = Math.round((d.value / total) * 100);
          const val = formatValue ? formatValue(d.value) : String(d.value);
          const mid = (acc + len / 2) / circ;
          const ang = mid * 2 * Math.PI - Math.PI / 2;
          const lx = cxy + r * Math.cos(ang);
          const ly = cxy + r * Math.sin(ang);
          const el = (
            <g
              key={d.label}
              onClick={
                onSliceClick
                  ? () => onSliceClick(d.label)
                  : undefined
              }
              style={{
                cursor: onSliceClick ? 'pointer' : undefined,
                opacity:
                  selected && d.label !== selected ? 0.3 : 1,
                transition: 'opacity 0.2s',
              }}
            >
              <circle
                cx={cxy}
                cy={cxy}
                r={r}
                fill="none"
                stroke={d.color}
                strokeWidth={stroke}
                strokeDasharray={`${len} ${circ - len}`}
                strokeDashoffset={-acc}
                transform={`rotate(-90 ${cxy} ${cxy})`}
              >
                <title>{`${d.label}: ${val} (${pct}%)`}</title>
              </circle>
              {pct >= 12 && (
                <text
                  x={lx}
                  y={ly}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={size * 0.062}
                  fontWeight={600}
                  fill="#fff"
                >
                  {pct}%
                </text>
              )}
            </g>
          );
          acc += len;
          return el;
        })}
      {centerLabel && (
        <text
          x={cxy}
          y={cxy}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={size * 0.09}
          style={{ fill: 'var(--muted)' }}
        >
          {centerLabel}
        </text>
      )}
    </svg>
  );
}
