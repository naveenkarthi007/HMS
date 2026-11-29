import { useId } from 'react';
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

/**
 * "Glow gradient" chart kit used by every graph in the app:
 * smooth monotone curves with a soft coloured glow, gradient fills that fade to transparent,
 * rounded frosted tooltip cards, pill legend chips and circular progress rings.
 */

export const PALETTE = {
  boys: { main: '#3b82f6', soft: '#93c5fd', deep: '#1d4ed8' },
  girls: { main: '#ec4899', soft: '#f9a8d4', deep: '#be185d' },
  indigo: { main: '#6366f1', soft: '#a5b4fc', deep: '#4338ca' },
  emerald: { main: '#10b981', soft: '#6ee7b7', deep: '#047857' },
  amber: { main: '#f59e0b', soft: '#fcd34d', deep: '#b45309' },
  rose: { main: '#f43f5e', soft: '#fda4af', deep: '#be123c' },
  slate: { main: '#64748b', soft: '#cbd5e1', deep: '#334155' },
};

const axisTick = { fill: '#94a3b8', fontSize: 11, fontWeight: 500 };

/** Frosted tooltip card with a coloured dot per series. */
function GlowTooltip({ active, payload, label, labelFor }) {
  if (!active || !payload?.length) return null;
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

/** A glowing dot that sits on the curve. */
function GlowDot({ cx, cy, stroke, index }) {
  if (cx === undefined || cy === undefined) return null;
  return (
    <g key={index}>
      <circle cx={cx} cy={cy} r={7} fill={stroke} opacity={0.15} />
      <circle cx={cx} cy={cy} r={3.5} fill="#fff" stroke={stroke} strokeWidth={2} />
    </g>
  );
}

/**
 * Smooth area graph. series: [{ key, label, color }]. Each series gets a gradient fill and glow.
 */
export function GlowAreaChart({ data, xKey, series, height = 260, labelFor }) {
  const uid = useId().replace(/:/g, '');
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 16, right: 12, left: -18, bottom: 0 }}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`${uid}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={0.45} />
                <stop offset="60%" stopColor={s.color} stopOpacity={0.12} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0} />
              </linearGradient>
            ))}
            {series.map((s) => (
              <filter key={`glow-${s.key}`} id={`${uid}-glow-${s.key}`} x="-20%" y="-50%" width="140%" height="200%">
                <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor={s.color} floodOpacity="0.45" />
              </filter>
            ))}
          </defs>
          <CartesianGrid stroke="#e2e8f0" strokeDasharray="2 6" vertical={false} />
          <XAxis dataKey={xKey} tick={axisTick} tickLine={false} axisLine={false} dy={6} />
          <YAxis allowDecimals={false} tick={axisTick} tickLine={false} axisLine={false} />
          <Tooltip
            content={<GlowTooltip labelFor={labelFor} />}
            cursor={{ stroke: '#cbd5e1', strokeWidth: 1, strokeDasharray: '4 4' }}
          />
          {series.map((s) => (
            <Area
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={s.color}
              strokeWidth={3}
              fill={`url(#${uid}-${s.key})`}
              style={{ filter: `url(#${uid}-glow-${s.key})` }}
              dot={<GlowDot stroke={s.color} />}
              activeDot={{ r: 6, fill: s.color, stroke: '#fff', strokeWidth: 3 }}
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
  const Dot = ({ cx, cy, payload, index }) =>
    cx === undefined ? null : (
      <g key={index}>
        <circle cx={cx} cy={cy} r={9} fill={pointColor ? pointColor(payload) : color} opacity={0.18} />
        <circle cx={cx} cy={cy} r={4.5} fill={pointColor ? pointColor(payload) : color} stroke="#fff" strokeWidth={2} />
      </g>
    );
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 16, right: 20, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id={`${uid}-stroke`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={color} stopOpacity={0.55} />
              <stop offset="50%" stopColor={color} />
              <stop offset="100%" stopColor={color} stopOpacity={0.55} />
            </linearGradient>
            <filter id={`${uid}-glow`} x="-20%" y="-50%" width="140%" height="200%">
              <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor={color} floodOpacity="0.45" />
            </filter>
          </defs>
          <CartesianGrid stroke="#e2e8f0" strokeDasharray="2 6" vertical={false} />
          <XAxis
            dataKey={xKey}
            tick={axisTick}
            tickLine={false}
            axisLine={false}
            padding={{ left: 24, right: 24 }}
            dy={6}
          />
          <YAxis allowDecimals={false} tick={axisTick} tickLine={false} axisLine={false} />
          <Tooltip content={<GlowTooltip />} cursor={{ stroke: '#cbd5e1', strokeWidth: 1, strokeDasharray: '4 4' }} />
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
