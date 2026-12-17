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
}: {
  data: Slice[];
  size?: number;
  centerLabel?: string;
  formatValue?: (v: number) => string;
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
        stroke="#e5e7eb"
        strokeWidth={stroke}
      />
      {total > 0 &&
        data.map((d) => {
          const len = (d.value / total) * circ;
          const pct = Math.round((d.value / total) * 100);
          const val = formatValue ? formatValue(d.value) : String(d.value);
          const el = (
            <circle
              key={d.label}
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
          fill="#64748b"
        >
          {centerLabel}
        </text>
      )}
    </svg>
  );
}
