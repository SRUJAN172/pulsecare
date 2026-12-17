import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { STATUS, cx } from './ui.jsx';
import { to12h, timeOf } from '../format.js';

const START = 5 * 60; // 5 AM
const END = 24 * 60; // midnight
const mins = (d) => { const x = new Date(d); return x.getHours() * 60 + x.getMinutes(); };
const pct = (m) => `${Math.max(0, Math.min(100, ((m - START) / (END - START)) * 100))}%`;
const HOURS = [6, 9, 12, 15, 18, 21];

/**
 * The day at a glance. For every dose it draws the doctor's allowed window (band),
 * the prescribed time (tick) and when the adaptive engine actually sends the reminder (bell).
 */
export default function DayRibbon({ items = [], compact = false }) {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60000); return () => clearInterval(t); }, []);
  const lanes = {};
  for (const it of items) (lanes[`${it.medication.name} ${it.medication.dosage}`] ||= []).push(it);
  const nowM = now.getHours() * 60 + now.getMinutes();

  if (!items.length) return <p className="text-sm text-muted py-6 text-center">No doses scheduled today.</p>;
  return (
    <div className="overflow-x-auto -mx-1 px-1">
      <div className="min-w-[620px]">
        <div className="grid grid-cols-[140px_1fr] gap-3">
          <div />
          <div className="relative h-5 text-[11px] text-muted font-semibold">
            {HOURS.map((h) => <span key={h} className="absolute -translate-x-1/2" style={{ left: pct(h * 60) }}>{to12h(`${h}:00`).replace(':00', '')}</span>)}
          </div>
        </div>
        <div className="relative">
        {nowM >= START && (
          <div className="absolute top-0 bottom-0 z-10 pointer-events-none" style={{ left: `calc(152px + (100% - 152px) * ${(nowM - START) / (END - START)})` }}>
            <div className="w-0.5 h-full bg-indigo/70 rounded" />
            <span className="absolute bottom-0 left-1 text-[11px] font-bold text-indigo">now</span>
          </div>
        )}
        {Object.entries(lanes).map(([name, doses]) => (
          <div key={name} className={cx('grid grid-cols-[140px_1fr] gap-3 items-center', compact ? 'h-11' : 'h-14')}>
            <div className="text-sm font-semibold truncate" title={name}>{name}</div>
            <div className="relative h-full border-t border-line/70">
              {HOURS.map((h) => <span key={h} className="absolute top-0 bottom-0 border-l border-dashed border-line/70" style={{ left: pct(h * 60) }} />)}
              {doses.map((d) => {
                const s = STATUS[d.status] || STATUS.pending;
                const Icon = s.icon;
                const ws = mins(d.windowStart); const we = mins(d.windowEnd); const sched = mins(d.scheduledFor); const send = mins(d.sendAt);
                const moved = Math.abs(send - sched) >= 5;
                const toneBg = { brand: 'bg-brand text-white', amber: 'bg-amber text-white', critical: 'bg-critical text-white', indigo: 'bg-indigo text-white', muted: 'bg-white text-muted border border-line' }[s.tone];
                return (
                  <div key={d.id} className="absolute inset-y-0" style={{ left: 0, right: 0 }}>
                    <div className="absolute top-1/2 -translate-y-1/2 h-5 rounded-full bg-mint border border-brand/25"
                      style={{ left: pct(ws), width: `calc(${pct(we)} - ${pct(ws)})` }}
                      title={`Allowed window ${timeOf(d.windowStart)} – ${timeOf(d.windowEnd)}`} />
                    <div className="absolute top-1/2 -translate-y-1/2 w-0.5 h-7 bg-ink/70 rounded" style={{ left: pct(sched) }} title={`Prescribed ${to12h(d.slotTime)}`} />
                    {moved && (
                      <div className="absolute top-1/2 h-0 border-t-2 border-dotted border-brand" style={{ left: pct(Math.min(sched, send)), width: `calc(${pct(Math.max(sched, send))} - ${pct(Math.min(sched, send))})` }} />
                    )}
                    <div className={cx('absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center gap-1 rounded-full pl-1 pr-2 py-0.5 text-[11px] font-bold shadow-sm', toneBg)}
                      style={{ left: pct(send) }} title={`${s.label}. Reminder ${timeOf(d.sendAt)} — ${d.timingNote || d.strategy}`}>
                      {d.status === 'pending' ? <Bell className="size-3.5" aria-hidden /> : <Icon className="size-3.5" aria-hidden />}
                      <span>{timeOf(d.sendAt)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        <div className="h-4" />
        </div>
        {!compact && (
          <div className="flex flex-wrap gap-x-5 gap-y-1 mt-3 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5"><span className="w-6 h-2.5 rounded-full bg-mint border border-brand/25" />Doctor&apos;s allowed window</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-0.5 h-3.5 bg-ink/70" />Prescribed time</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-5 border-t-2 border-dotted border-brand" />Reminder moved by the engine</span>
          </div>
        )}
      </div>
    </div>
  );
}
