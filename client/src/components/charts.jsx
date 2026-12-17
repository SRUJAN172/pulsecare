import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid, BarChart, Bar, Cell, LineChart, Line, ReferenceLine, Scatter, ComposedChart } from 'recharts';
import { dateOf } from '../format.js';

const C = { brand: '#0E7C6B', deep: '#0A5A4E', mint: '#E3F1EC', line: '#D4E2DC', muted: '#5B726C', critical: '#B42318', amber: '#A8630A', indigo: '#3D5A99' };
const axis = { stroke: C.muted, fontSize: 12, tickLine: false, axisLine: false };
const tip = { contentStyle: { borderRadius: 12, border: `1px solid ${C.line}`, fontFamily: 'inherit', fontSize: 13 } };

export function AdherenceCurve({ data, height = 220 }) {
  const rows = (data || []).map((d) => ({ ...d, label: dateOf(d.date) }));
  return (
    <div style={{ height }} role="img" aria-label="Daily adherence over 14 days">
      <ResponsiveContainer>
        <AreaChart data={rows} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id="adh" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={C.brand} stopOpacity={0.25} /><stop offset="100%" stopColor={C.brand} stopOpacity={0} /></linearGradient>
          </defs>
          <CartesianGrid stroke={C.line} strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="label" {...axis} interval="preserveStartEnd" minTickGap={18} />
          <YAxis domain={[0, 100]} {...axis} tickFormatter={(v) => `${v}%`} />
          <ReferenceLine y={80} stroke={C.amber} strokeDasharray="4 4" label={{ value: 'target 80%', position: 'insideTopRight', fill: C.amber, fontSize: 11 }} />
          <Tooltip {...tip} formatter={(v, n, p) => [v == null ? 'No doses' : `${v}% (${p.payload.taken}/${p.payload.total})`, 'Adherence']} />
          <Area type="monotone" dataKey="rate" stroke={C.brand} strokeWidth={2.5} fill="url(#adh)" connectNulls dot={{ r: 3, fill: C.brand }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Time-of-day compliance; vulnerable windows get a hatched warning colour AND a text label. */
export function TimeOfDayBars({ windows, height = 200 }) {
  const rows = (windows || []).map((w) => ({ slot: w.slot[0].toUpperCase() + w.slot.slice(1), rate: w.weightedRate, vulnerable: w.vulnerable, latency: w.medianLatency, n: w.n }));
  return (
    <div style={{ height }} role="img" aria-label="Adherence by time of day">
      <ResponsiveContainer>
        <BarChart data={rows} margin={{ top: 18, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid stroke={C.line} strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="slot" {...axis} />
          <YAxis domain={[0, 100]} {...axis} tickFormatter={(v) => `${v}%`} />
          <Tooltip {...tip} formatter={(v, n, p) => [`${v}% weighted, median delay ${p.payload.latency ?? '—'} min (${p.payload.n} doses)`, p.payload.vulnerable ? 'Vulnerable window' : 'Adherence']} />
          <Bar dataKey="rate" radius={[8, 8, 0, 0]} label={{ position: 'top', fontSize: 12, fill: C.muted, formatter: (v) => `${v}%` }}>
            {rows.map((r) => <Cell key={r.slot} fill={r.vulnerable ? C.amber : C.brand} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Sparkline({ values = [], width = 96, height = 28 }) {
  const pts = values.map((v, i) => ({ i, v }));
  return (
    <div style={{ width, height }} aria-hidden>
      <ResponsiveContainer>
        <LineChart data={pts} margin={{ top: 2, right: 2, left: 2, bottom: 2 }}>
          <YAxis domain={[0, 100]} hide />
          <Line type="monotone" dataKey="v" stroke={C.brand} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Fasting sugar with mornings-after-a-miss marked — the adherence ↔ outcome link. */
export function VitalsChart({ series = [], height = 230 }) {
  const rows = series.map((s) => ({ ...s, label: dateOf(s.date), miss: s.afterMiss ? s.value : null }));
  return (
    <div style={{ height }} role="img" aria-label="Fasting blood sugar, with mornings after a missed dose marked">
      <ResponsiveContainer>
        <ComposedChart data={rows} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid stroke={C.line} strokeDasharray="3 4" vertical={false} />
          <XAxis dataKey="label" {...axis} minTickGap={18} />
          <YAxis {...axis} domain={['dataMin - 15', 'dataMax + 10']} />
          <ReferenceLine y={130} stroke={C.amber} strokeDasharray="4 4" label={{ value: '130 mg/dL', position: 'insideTopRight', fill: C.amber, fontSize: 11 }} />
          <Tooltip {...tip} formatter={(v, n) => [`${v} mg/dL`, n === 'miss' ? 'After a missed dose' : 'Fasting sugar']} />
          <Line type="monotone" dataKey="value" stroke={C.indigo} strokeWidth={2} dot={{ r: 3, fill: C.indigo }} />
          <Scatter dataKey="miss" fill={C.critical} shape="diamond" />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function DeptBars({ data, height = 220 }) {
  return (
    <div style={{ height }} role="img" aria-label="Adherence by department">
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 40, left: 20, bottom: 0 }}>
          <XAxis type="number" domain={[0, 100]} {...axis} tickFormatter={(v) => `${v}%`} />
          <YAxis type="category" dataKey="department" {...axis} width={120} />
          <Tooltip {...tip} formatter={(v) => [`${v}%`, '14-day adherence']} />
          <Bar dataKey="adherence" radius={[0, 8, 8, 0]} label={{ position: 'right', fontSize: 12, fill: C.muted, formatter: (v) => `${v}%` }}>
            {data.map((d) => <Cell key={d.department} fill={d.adherence < 75 ? C.amber : C.brand} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
