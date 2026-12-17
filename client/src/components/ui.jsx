import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { CheckCircle2, MinusCircle, XCircle, BellRing, Clock, CircleDashed, Loader2, X, AlertTriangle, Info } from 'lucide-react';
import { errMsg } from '../api.js';

export const cx = (...a) => a.filter(Boolean).join(' ');

export function Button({ variant = 'primary', size = 'md', className, loading, children, ...props }) {
  const base = 'inline-flex items-center justify-center gap-2 font-semibold rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed';
  const sizes = { sm: 'text-sm px-3 py-1.5', md: 'text-sm px-4 py-2.5', lg: 'text-base px-5 py-3' };
  const variants = {
    primary: 'bg-brand text-white hover:bg-brand-deep',
    secondary: 'bg-white text-ink border border-line hover:border-brand hover:text-brand-deep',
    ghost: 'text-brand-deep hover:bg-mint',
    indigo: 'bg-indigo text-white hover:brightness-110',
    danger: 'bg-critical text-white hover:brightness-110',
  };
  return (
    <button className={cx(base, sizes[size], variants[variant], className)} disabled={loading || props.disabled} {...props}>
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function Panel({ title, action, children, className, tone = 'plain', subtitle }) {
  const tones = { plain: 'bg-surface border-line', mint: 'bg-mint border-transparent', indigo: 'bg-indigo-soft border-transparent', critical: 'bg-critical-soft border-transparent' };
  return (
    <section className={cx('border rounded-2xl', tones[tone], className)}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-3 px-5 pt-4">
          <div>
            {title && <h2 className="font-bold text-[1.02rem] leading-tight">{title}</h2>}
            {subtitle && <p className="text-sm text-muted mt-0.5">{subtitle}</p>}
          </div>
          {action}
        </header>
      )}
      <div className="p-5 pt-3">{children}</div>
    </section>
  );
}

export function PageHeader({ title, children, lead }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
      <div>
        <h1 className="text-2xl sm:text-[1.75rem] font-extrabold tracking-tight leading-tight">{title}</h1>
        {lead && <p className="text-muted mt-1 max-w-2xl">{lead}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}

export function Badge({ tone = 'muted', children, icon: Icon, className }) {
  const tones = {
    muted: 'bg-canvas text-muted border-line',
    brand: 'bg-mint text-brand-deep border-transparent',
    indigo: 'bg-indigo-soft text-indigo border-transparent',
    amber: 'bg-amber-soft text-amber border-transparent',
    critical: 'bg-critical-soft text-critical border-transparent',
  };
  return (
    <span className={cx('inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full border whitespace-nowrap', tones[tone], className)}>
      {Icon && <Icon className="size-3.5" aria-hidden />}
      {children}
    </span>
  );
}

export const STATUS = {
  taken: { label: 'Taken', tone: 'brand', icon: CheckCircle2 },
  skipped: { label: 'Skipped', tone: 'amber', icon: MinusCircle },
  missed: { label: 'Missed', tone: 'critical', icon: XCircle },
  sent: { label: 'Due now', tone: 'indigo', icon: BellRing },
  pending: { label: 'Upcoming', tone: 'muted', icon: Clock },
  expired: { label: 'Not tracked', tone: 'muted', icon: CircleDashed },
};
export const StatusBadge = ({ status }) => {
  const s = STATUS[status] || STATUS.pending;
  return <Badge tone={s.tone} icon={s.icon}>{s.label}</Badge>;
};

export function RiskBadge({ level, score }) {
  if (level === 'not shared') return <Badge>Not shared</Badge>;
  const tone = level === 'high' ? 'critical' : level === 'moderate' ? 'amber' : 'brand';
  return <Badge tone={tone} icon={level === 'high' ? AlertTriangle : undefined}>{`${level[0].toUpperCase()}${level.slice(1)} risk${score != null ? ` ${score}` : ''}`}</Badge>;
}

export function Stat({ label, value, suffix, hint, tone }) {
  return (
    <div className="min-w-0">
      <div className="text-sm text-muted font-medium">{label}</div>
      <div className={cx('text-3xl font-extrabold tracking-tight mt-1', tone === 'critical' && 'text-critical', tone === 'amber' && 'text-amber')}>
        {value ?? '—'}{value != null && suffix && <span className="text-lg font-bold text-muted ml-0.5">{suffix}</span>}
      </div>
      {hint && <div className="text-xs text-muted mt-1">{hint}</div>}
    </div>
  );
}

export function Empty({ title, children, icon: Icon = Info }) {
  return (
    <div className="text-center py-8 px-4">
      <Icon className="size-6 mx-auto text-muted" aria-hidden />
      <p className="font-semibold mt-2">{title}</p>
      {children && <div className="text-sm text-muted mt-1">{children}</div>}
    </div>
  );
}

export const Spinner = ({ label = 'Loading' }) => (
  <div className="flex items-center justify-center gap-2 text-muted py-16" role="status"><Loader2 className="size-5 animate-spin" aria-hidden />{label}…</div>
);

export function Toggle({ checked, onChange, label, hint, disabled }) {
  return (
    <label className={cx('flex items-start justify-between gap-4 py-2.5', disabled && 'opacity-60')}>
      <span>
        <span className="font-semibold text-sm">{label}</span>
        {hint && <span className="block text-xs text-muted mt-0.5">{hint}</span>}
      </span>
      <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)}
        className={cx('relative shrink-0 w-11 h-6 rounded-full transition-colors', checked ? 'bg-brand' : 'bg-line')}>
        <span className={cx('absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-5.5' : 'translate-x-0.5')} />
      </button>
    </label>
  );
}

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="flex gap-1 border-b border-line mb-5 overflow-x-auto" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cx('px-3.5 py-2.5 text-sm font-semibold whitespace-nowrap border-b-2 -mb-px', value === t.id ? 'border-brand text-brand-deep' : 'border-transparent text-muted hover:text-ink')}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Modal({ open, onClose, title, children }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-ink/40 p-0 sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="rise bg-surface w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <h2 className="font-bold">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="p-1 rounded-lg hover:bg-canvas"><X className="size-5" /></button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

/* ---------- Toasts ---------- */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const id = useRef(0);
  const push = useCallback((message, tone = 'brand') => {
    const t = { id: (id.current += 1), message, tone };
    setItems((x) => [...x, t]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== t.id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 left-4 sm:left-auto z-[60] flex flex-col gap-2 sm:w-96" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={cx('rise rounded-xl px-4 py-3 text-sm font-semibold shadow-lg', t.tone === 'critical' ? 'bg-critical text-white' : t.tone === 'indigo' ? 'bg-indigo text-white' : 'bg-ink text-white')}>
            {t.message}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------- Data loading ---------- */
export function useLoad(fn, deps = [], { poll } = {}) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const fnRef = useRef(fn);
  fnRef.current = fn;
  const reload = useCallback(async (silent = true) => {
    if (!silent) setState((s) => ({ ...s, loading: true }));
    try {
      const data = await fnRef.current();
      setState({ data, loading: false, error: null });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: errMsg(e) }));
    }
  }, []);
  useEffect(() => {
    reload(false);
    if (!poll) return undefined;
    const t = setInterval(() => reload(true), poll);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { ...state, reload };
}

export const ErrorNote = ({ children }) => children ? (
  <div className="rounded-xl bg-critical-soft text-critical text-sm font-semibold px-4 py-3 flex gap-2"><AlertTriangle className="size-4 mt-0.5 shrink-0" />{children}</div>
) : null;
