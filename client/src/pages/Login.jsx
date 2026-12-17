import { useState } from 'react';
import { Activity, Bell, ArrowRightLeft } from 'lucide-react';
import { useAuth } from '../auth.jsx';
import { api, errMsg } from '../api.js';
import { Button, ErrorNote, useLoad, cx } from '../components/ui.jsx';

const ROLE_NAME = { patient: 'Patient', caregiver: 'Caregiver', doctor: 'Doctor', hospital: 'Hospital admin' };

export default function Login() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState('signin');
  const [form, setForm] = useState({ email: '', password: '', name: '', role: 'patient', phone: '', preferredLanguage: 'en' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { data: demo } = useLoad(() => api.get('/demo/accounts').then((r) => r.data).catch(() => null), []);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      if (mode === 'signin') await login(form.email, form.password);
      else await register(form);
    } catch (err) { setError(errMsg(err)); } finally { setBusy(false); }
  };
  const quick = async (a) => {
    setBusy(true); setError('');
    try { await login(a.email, demo.password); } catch (err) { setError(errMsg(err)); setBusy(false); }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-[1.05fr_1fr]">
      <section className="bg-brand-deep text-white p-8 sm:p-12 flex flex-col">
        <div className="flex items-center gap-2.5">
          <span className="size-10 rounded-xl bg-white/15 grid place-items-center"><Activity className="size-5" strokeWidth={2.6} /></span>
          <span className="font-extrabold text-xl">PulseCare</span>
        </div>
        <div className="my-auto py-12 max-w-xl">
          <h1 className="text-4xl sm:text-5xl font-extrabold leading-[1.05] tracking-tight">Reminders that learn when you can actually take your medicine.</h1>
          <p className="mt-5 text-white/80 text-lg leading-relaxed">PulseCare follows patients between clinic visits: it times each reminder around their day, listens for the reply on WhatsApp, and brings in family or the care team only when a pattern needs it.</p>
          {/* The core idea, drawn: the reminder moves, the prescription doesn't */}
          <div className="mt-10 bg-white/8 rounded-2xl p-5" aria-label="Illustration: the 2 PM reminder moves to 2:30 PM lunch, inside the doctor's window">
            <div className="flex justify-between text-xs text-white/60 font-semibold mb-2"><span>12 PM</span><span>2 PM</span><span>4 PM</span></div>
            <div className="relative h-10">
              <div className="absolute top-1/2 -translate-y-1/2 left-[22%] right-[18%] h-5 rounded-full bg-white/15 border border-white/30" />
              <div className="absolute top-1/2 -translate-y-1/2 left-1/2 w-0.5 h-8 bg-white rounded" />
              <div className="absolute top-1/2 left-1/2 w-[12.5%] border-t-2 border-dotted border-[#7fe0c9]" />
              <div className="absolute top-1/2 -translate-y-1/2 left-[62.5%] -translate-x-1/2 bg-[#7fe0c9] text-brand-deep rounded-full px-2 py-0.5 text-xs font-bold flex items-center gap-1"><Bell className="size-3.5" />2:30</div>
            </div>
            <p className="text-sm text-white/75 mt-3">Metformin is prescribed for 2 PM. Ramesh eats lunch at 2:30, so that is when his reminder goes out — still inside the window his doctor allowed.</p>
          </div>
        </div>
        <p className="text-xs text-white/50">Department of CSE major project. Sample data only; not for clinical use.</p>
      </section>

      <section className="p-6 sm:p-12 flex items-center">
        <div className="w-full max-w-md mx-auto">
          <h2 className="text-2xl font-extrabold">{mode === 'signin' ? 'Sign in' : 'Create an account'}</h2>
          <p className="text-muted mt-1">{mode === 'signin' ? 'Use your PulseCare account or a demo persona below.' : 'Patients and family caregivers can sign up here. Clinicians are added by their hospital.'}</p>
          <form onSubmit={submit} className="mt-6 space-y-4">
            {mode === 'signup' && (
              <>
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="I am a">
                  {['patient', 'caregiver'].map((r) => (
                    <button type="button" key={r} onClick={() => setForm((f) => ({ ...f, role: r }))} aria-pressed={form.role === r}
                      className={cx('rounded-xl border px-3 py-2.5 font-semibold text-sm', form.role === r ? 'border-brand bg-mint text-brand-deep' : 'border-line bg-white')}>
                      {r === 'patient' ? 'I take medicines' : 'I care for someone'}
                    </button>
                  ))}
                </div>
                <div><label className="label" htmlFor="name">Full name</label><input id="name" className="field" value={form.name} onChange={set('name')} required /></div>
                <div><label className="label" htmlFor="phone">WhatsApp number</label><input id="phone" className="field" placeholder="98765 43210" value={form.phone} onChange={set('phone')} /></div>
              </>
            )}
            <div><label className="label" htmlFor="email">Email</label><input id="email" type="email" className="field" value={form.email} onChange={set('email')} required autoComplete="email" /></div>
            <div><label className="label" htmlFor="pw">Password</label><input id="pw" type="password" className="field" value={form.password} onChange={set('password')} required minLength={6} autoComplete={mode === 'signin' ? 'current-password' : 'new-password'} /></div>
            <ErrorNote>{error}</ErrorNote>
            <Button className="w-full" size="lg" loading={busy}>{mode === 'signin' ? 'Sign in' : 'Create account'}</Button>
          </form>
          <button className="mt-4 text-sm font-semibold text-brand-deep" onClick={() => { setMode(mode === 'signin' ? 'signup' : 'signin'); setError(''); }}>
            {mode === 'signin' ? 'New here? Create an account' : 'Already have an account? Sign in'}
          </button>

          {demo && mode === 'signin' && (
            <div className="mt-8">
              <h3 className="font-bold flex items-center gap-2"><ArrowRightLeft className="size-4" />Demo personas</h3>
              <p className="text-sm text-muted">One click signs you in. Password for all: <code className="font-semibold text-ink">{demo.password}</code></p>
              <div className="mt-3 space-y-2">
                {demo.items.map((a) => (
                  <button key={a.email} disabled={busy} onClick={() => quick(a)} className="w-full text-left rounded-xl border border-line bg-white px-4 py-3 hover:border-brand">
                    <div className="flex items-center justify-between gap-2"><span className="font-bold">{a.name}</span><span className="text-xs font-semibold text-brand-deep">{ROLE_NAME[a.role]}</span></div>
                    <div className="text-sm text-muted">{a.persona}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
