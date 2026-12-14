import { useId } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

/**
 * "Glow gradient" chart kit used by every graph in the app:
 * smooth monotone curves with a soft coloured glow, gradient fills that fade to transparent,
 * rounded frosted tooltip cards, pill legend chips and circular progress rings.
 */

export const PALETTE = {
  boys: { main: '#7c3aed', soft: '#c4b5fd', deep: '#5b21b6' },
  girls: { main: '#db2777', soft: '#f9a8d4', deep: '#9d174d' },
  indigo: { main: '#9333ea', soft: '#d8b4fe', deep: '#6b21a8' },
  emerald: { main: '#10b981', soft: '#6ee7b7', deep: '#047857' },
  amber: { main: '#f59e0b', soft: '#fcd34d', deep: '#b45309' },
  rose: { main: '#f43f5e', soft: '#fda4af', deep: '#be123c' },
  slate: { main: '#64748b', soft: '#cbd5e1', deep: '#334155' },
};

const axisTick = { fill: '#94a3b8', fontSize: 11, fontWeight: 500 };

/** Frosted tooltip card with a coloured dot per series. */
function GlowTooltip({ active, payload, label, labelFor }) {
  if (!active || !payload?.length || payload[0]?.payload?.__anchor) return null;
  const title = labelFor ? labelFor(payload[0].payload) : label;
  return (
    <div className="rounded-2xl border border-white/60 bg-white/90 px-4 py-3 text-xs shadow-[0_12px_40px_-12px_rgba(15,23,42,0.35)] backdrop-blur-md">
      <p className="mb-1.5 font-semibold text-slate-800">{title}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-slate-600">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color, boxShadow: `0 0 8px ${p.color}` }} />
          <span className="flex-1">{p.name}</span>
          <span className="font-semibold tabular-nums text-slate-900">{p.value}</span>
        </p>
      ))}
    </div>
  );
}

/** Pill-shaped legend chips. */
export function LegendChips({ items }) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => (
        <span
          key={item.label}
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium"
          style={{ background: `${item.color}14`, color: item.color }}
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ background: item.color, boxShadow: `0 0 6px ${item.color}` }}
          />
          {item.label}
        </span>
      ))}
    </div>
  );
}

/** A glowing ring node with value label that sits on the curve. */
function GlowDot({ cx, cy, stroke, value, index, payload }) {
  if (cx === undefined || cy === undefined || payload?.__anchor) return null;
  // Area charts pass [baseline, value]; line charts pass the value itself.
  const shown = Array.isArray(value) ? value[1] : value;
  return (
    <g key={index}>
      <circle cx={cx} cy={cy} r={10} fill={stroke} opacity={0.15} />
      <circle cx={cx} cy={cy} r={5} fill="#fff" stroke={stroke} strokeWidth={2.5} />
      {shown !== undefined && (
        <text
          x={cx}
          y={cy - 13}
          textAnchor="middle"
          fill="#334155"
          fontSize={11}
          fontWeight={600}
          paintOrder="stroke"
          stroke="#ffffff"
          strokeWidth={3}
          strokeLinejoin="round"
        >
          {shown}
        </text>
      )}
    </g>
  );
}

/**
 * Smooth glowing curve graph matching GlowLineChart, with a rich gradient under-glow and value labels.
 */
export function GlowAreaChart({ data, xKey, series, height = 260, labelFor }) {
  const uid = useId().replace(/:/g, '');
  const chartData =
    data.length === 1
      ? [
          { [xKey]: '', __anchor: true, ...Object.fromEntries(series.map((s) => [s.key, 0])) },
          data[0],
          { [xKey]: ' ', __anchor: true, ...Object.fromEntries(series.map((s) => [s.key, 0])) },
        ]
      : data;

  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 26, right: 24, left: -14, bottom: 4 }}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`${uid}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={0.26} />
                <stop offset="55%" stopColor={s.color} stopOpacity={0.07} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0} />
              </linearGradient>
            ))}
            {series.map((s) => (
              <linearGradient key={`stroke-${s.key}`} id={`${uid}-stroke-${s.key}`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor={s.color} stopOpacity={0.65} />
                <stop offset="50%" stopColor={s.color} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0.65} />
              </linearGradient>
            ))}
            {series.map((s) => (
              <filter key={`glow-${s.key}`} id={`${uid}-glow-${s.key}`} x="-20%" y="-50%" width="140%" height="200%">
                <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor={s.color} floodOpacity="0.4" />
              </filter>
            ))}
          </defs>
          <CartesianGrid stroke="#eef2f6" strokeDasharray="3 5" vertical={false} />
          <XAxis
            dataKey={xKey}
            tick={axisTick}
            tickLine={false}
            axisLine={false}
            padding={{ left: 28, right: 28 }}
            dy={8}
          />
          <YAxis allowDecimals={false} tick={axisTick} tickLine={false} axisLine={false} />
          <Tooltip
            content={<GlowTooltip labelFor={labelFor} />}
            cursor={{ stroke: '#cbd5e1', strokeWidth: 1.5, strokeDasharray: '4 4' }}
          />
          {series.map((s) => (
            <Area
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={`url(#${uid}-stroke-${s.key})`}
              strokeWidth={3.5}
              fill={`url(#${uid}-${s.key})`}
              style={{ filter: `url(#${uid}-glow-${s.key})` }}
              dot={<GlowDot stroke={s.color} />}
              activeDot={({ cx, cy, payload }) =>
                payload?.__anchor || cx === undefined || cy === undefined ? null : (
                  <circle cx={cx} cy={cy} r={7} fill={s.color} stroke="#fff" strokeWidth={3} />
                )
              }
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Smooth glowing line; `pointColor(row)` colours each point individually. */
export function GlowLineChart({ data, xKey, dataKey, label, color, pointColor, height = 240 }) {
  const uid = useId().replace(/:/g, '');
  const Dot = ({ cx, cy, payload, value, index }) => {
    if (cx === undefined || cy === undefined) return null;
    const c = pointColor ? pointColor(payload) : color;
    return <GlowDot key={index} cx={cx} cy={cy} stroke={c} value={value} index={index} />;
  };
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 26, right: 24, left: -14, bottom: 4 }}>
          <defs>
            <linearGradient id={`${uid}-stroke`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={color} stopOpacity={0.65} />
              <stop offset="50%" stopColor={color} />
              <stop offset="100%" stopColor={color} stopOpacity={0.65} />
            </linearGradient>
            <filter id={`${uid}-glow`} x="-20%" y="-50%" width="140%" height="200%">
              <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor={color} floodOpacity="0.4" />
            </filter>
          </defs>
          <CartesianGrid stroke="#eef2f6" strokeDasharray="3 5" vertical={false} />
          <XAxis
            dataKey={xKey}
            tick={axisTick}
            tickLine={false}
            axisLine={false}
            padding={{ left: 28, right: 28 }}
            dy={8}
          />
          <YAxis allowDecimals={false} tick={axisTick} tickLine={false} axisLine={false} />
          <Tooltip
            content={<GlowTooltip />}
            cursor={{ stroke: '#cbd5e1', strokeWidth: 1.5, strokeDasharray: '4 4' }}
          />
          <Line
            type="monotone"
            dataKey={dataKey}
            name={label}
            stroke={`url(#${uid}-stroke)`}
            strokeWidth={3.5}
            style={{ filter: `url(#${uid}-glow)` }}
            dot={<Dot />}
            activeDot={{ r: 7, fill: color, stroke: '#fff', strokeWidth: 3 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Circular progress ring with a gradient stroke and glow; value / total. */
export function ProgressRing({ value, total, color, size = 112, stroke = 10, label, sublabel }) {
  const uid = useId().replace(/:/g, '');
  const pct = total ? Math.min(100, Math.round((value / total) * 100)) : 0;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - pct / 100);
  return (
    <div className="flex flex-col items-center text-center">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-ring`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={color.soft} />
              <stop offset="100%" stopColor={color.deep} />
            </linearGradient>
            <filter id={`${uid}-ring-glow`} x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="0" stdDeviation="3" floodColor={color.main} floodOpacity="0.5" />
            </filter>
          </defs>
          <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke={`${color.main}1f`} strokeWidth={stroke} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={`url(#${uid}-ring)`}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
            filter={`url(#${uid}-ring-glow)`}
            style={{ transition: 'stroke-dashoffset 700ms ease' }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-xl font-bold tabular-nums text-slate-900">{pct}%</span>
          <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">filled</span>
        </div>
      </div>
      {label && <p className="mt-2 text-sm font-semibold text-slate-800">{label}</p>}
      {sublabel && <p className="text-xs text-slate-500">{sublabel}</p>}
    </div>
  );
}
