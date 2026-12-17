import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Activity, LayoutDashboard, Pill, ScanLine, MessageCircle, Smartphone, HeartPulse, Users, Settings, Bell, LogOut, Menu, X,
    Stethoscope, Building2, ShieldAlert, ClipboardList, HandHeart, CalendarDays,
} from 'lucide-react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { cx, useLoad } from './ui.jsx';
import { ago } from '../format.js';

const NAV = {
  patient: [
    { to: '/patient', label: 'Today', icon: LayoutDashboard, end: true },
    { to: '/patient/medicines', label: 'Medicines', icon: Pill },
    { to: '/patient/appointments', label: 'Appointments', icon: CalendarDays },
    { to: '/patient/upload', label: 'Add prescription', icon: ScanLine },
    { to: '/patient/assistant', label: 'Ask PulseCare', icon: MessageCircle },
    { to: '/patient/whatsapp', label: 'WhatsApp', icon: Smartphone },
    { to: '/patient/health', label: 'Health log', icon: HeartPulse },
    { to: '/patient/care-circle', label: 'Care circle', icon: Users },
    { to: '/patient/settings', label: 'Settings & privacy', icon: Settings },
  ],
  caregiver: [
    { to: '/caregiver', label: 'My people', icon: HandHeart, end: true },
    { to: '/caregiver/whatsapp', label: 'WhatsApp', icon: Smartphone },
  ],
  doctor: [
    { to: '/doctor', label: 'Patients', icon: Stethoscope, end: true },
    { to: '/doctor/alerts', label: 'Care alerts', icon: ShieldAlert },
    { to: '/doctor/appointments', label: 'Appointments', icon: ClipboardList },
  ],
  hospital: [
    { to: '/hospital', label: 'Facility', icon: Building2, end: true },
    { to: '/hospital/staff', label: 'Doctors', icon: Stethoscope },
    { to: '/hospital/roster', label: 'Patient roster', icon: Users },
  ],
};
const ROLE_NAME = { patient: 'Patient', caregiver: 'Caregiver', doctor: 'Doctor', hospital: 'Hospital admin' };

function DemoSwitcher() {
  const { user, login } = useAuth();
  const { data } = useLoad(() => api.get('/demo/accounts').then((r) => r.data).catch(() => null), []);
  if (!data) return null;
  return (
    <div className="bg-ink text-white text-sm">
      <div className="max-w-[1400px] mx-auto px-4 py-1.5 flex items-center gap-2 overflow-x-auto">
        <span className="text-white/60 whitespace-nowrap pr-1">Demo — view as</span>
        {data.items.map((a) => (
          <button key={a.email} onClick={() => login(a.email, data.password)}
            className={cx('whitespace-nowrap rounded-full px-3 py-1 font-semibold', user?.email === a.email ? 'bg-white text-ink' : 'bg-white/10 hover:bg-white/20')}>
            {a.name.split(' ').slice(0, 2).join(' ')} <span className="opacity-60 font-normal">({ROLE_NAME[a.role]})</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Notifications() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const { data, reload } = useLoad(() => api.get('/notifications').then((r) => r.data), [], { poll: 15000 });
  useEffect(() => {
    const close = (e) => ref.current && !ref.current.contains(e.target) && setOpen(false);
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const toggle = async () => {
    setOpen((o) => !o);
    if (!open && data?.unread) { await api.post('/notifications/read-all'); reload(); }
  };
  return (
    <div className="relative" ref={ref}>
      <button onClick={toggle} aria-label={`Notifications${data?.unread ? `, ${data.unread} unread` : ''}`} className="relative p-2 rounded-xl hover:bg-mint">
        <Bell className="size-5" />
        {data?.unread > 0 && <span className="absolute top-1 right-1 min-w-4 h-4 px-1 rounded-full bg-critical text-white text-[10px] font-bold grid place-items-center">{data.unread}</span>}
      </button>
      {open && (
        <div className="rise absolute right-0 mt-2 w-[min(92vw,380px)] max-h-[70vh] overflow-y-auto bg-surface border border-line rounded-2xl shadow-xl z-40">
          <div className="px-4 py-3 border-b border-line font-bold">Notifications</div>
          {!data?.items?.length && <p className="p-6 text-sm text-muted text-center">Nothing new.</p>}
          {data?.items?.map((n) => (
            <div key={n._id} className={cx('px-4 py-3 border-b border-line/60 last:border-0', n.priority === 'high' && 'bg-amber-soft/50')}>
              <div className="flex justify-between gap-2"><span className="font-semibold text-sm">{n.title}</span><span className="text-xs text-muted whitespace-nowrap">{ago(n.createdAt)}</span></div>
              <p className="text-sm text-muted mt-0.5 whitespace-pre-line line-clamp-4">{n.message}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const [menu, setMenu] = useState(false);
  const items = NAV[user.role] || [];
  const nav = (
    <nav className="flex flex-col gap-0.5" aria-label="Main">
      {items.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} onClick={() => setMenu(false)}
          className={({ isActive }) => cx('flex items-center gap-3 px-3 py-2.5 rounded-xl text-[0.93rem] font-semibold', isActive ? 'bg-brand text-white' : 'text-ink/80 hover:bg-mint')}>
          <Icon className="size-[18px]" aria-hidden />{label}
        </NavLink>
      ))}
    </nav>
  );
  return (
    <div className="min-h-screen flex flex-col">
      <DemoSwitcher />
      <div className="flex-1 max-w-[1400px] w-full mx-auto flex">
        <aside className="hidden lg:flex w-64 shrink-0 flex-col gap-6 p-5 sticky top-0 h-screen">
          <Brand />
          {nav}
          <UserCard user={user} logout={logout} />
        </aside>
        {menu && (
          <div className="lg:hidden fixed inset-0 z-50 bg-ink/40" onClick={() => setMenu(false)}>
            <aside className="rise w-72 h-full bg-canvas p-5 flex flex-col gap-6" onClick={(e) => e.stopPropagation()}>
              <div className="flex justify-between items-center"><Brand /><button onClick={() => setMenu(false)} aria-label="Close menu"><X className="size-5" /></button></div>
              {nav}
              <UserCard user={user} logout={logout} />
            </aside>
          </div>
        )}
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="flex items-center justify-between gap-3 px-4 sm:px-8 pt-4">
            <button className="lg:hidden p-2 -ml-2" onClick={() => setMenu(true)} aria-label="Open menu"><Menu className="size-5" /></button>
            <div className="lg:hidden"><Brand small /></div>
            <div className="ml-auto flex items-center gap-1"><Notifications /></div>
          </header>
          <main className="px-4 sm:px-8 pb-16 pt-2 flex-1"><Outlet /></main>
        </div>
      </div>
    </div>
  );
}

const Brand = ({ small }) => (
  <div className="flex items-center gap-2.5">
    <span className="size-9 rounded-xl bg-brand text-white grid place-items-center"><Activity className="size-5" strokeWidth={2.6} /></span>
    {!small && <span className="leading-tight"><span className="block font-extrabold text-lg tracking-tight">PulseCare</span><span className="block text-xs text-muted">Adherence care between visits</span></span>}
    {small && <span className="font-extrabold">PulseCare</span>}
  </div>
);

const UserCard = ({ user, logout }) => (
  <div className="mt-auto border-t border-line pt-4">
    <div className="font-semibold text-sm truncate">{user.name}</div>
    <div className="text-xs text-muted">{ROLE_NAME[user.role]}</div>
    <button onClick={logout} className="mt-3 flex items-center gap-2 text-sm font-semibold text-muted hover:text-ink"><LogOut className="size-4" />Sign out</button>
  </div>
);
