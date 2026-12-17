import { useEffect, useRef, useState } from 'react';
import { Send, Sparkles, Siren, Trash2 } from 'lucide-react';
import { api, errMsg } from '../../api.js';
import { Button, PageHeader, Badge, useLoad, useToast, cx } from '../../components/ui.jsx';
import { timeOf } from '../../format.js';

const SUGGESTIONS = ['What should I take today?', 'When is my next dose?', 'I forgot my afternoon tablet', 'Should Metformin be taken with food?', 'How many days of tablets are left?', 'When is my next appointment?'];

export default function Assistant() {
  const { data, reload } = useLoad(() => api.get('/ai/chat').then((r) => r.data.items), []);
  const { data: status } = useLoad(() => api.get('/ai/status').then((r) => r.data), []);
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const end = useRef(null);
  useEffect(() => { if (data) setMsgs(data); }, [data]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [msgs.length, busy]);

  const ask = async (q) => {
    const message = q.trim();
    if (!message || busy) return;
    setText('');
    setMsgs((m) => [...m, { _id: `tmp${Date.now()}`, role: 'user', content: message, createdAt: new Date() }]);
    setBusy(true);
    try {
      const { data: reply } = await api.post('/ai/chat', { message });
      setMsgs((m) => [...m, reply]);
    } catch (e) { toast(errMsg(e), 'critical'); } finally { setBusy(false); }
  };
  const clear = async () => { await api.delete('/ai/chat'); setMsgs([]); reload(); };

  return (
    <div className="rise flex flex-col h-[calc(100vh-9rem)] max-w-3xl">
      <PageHeader title="Ask PulseCare" lead="Questions about your own medicines, timings, refills and visits. It can't diagnose or change a dose — that stays with your doctor.">
        <Badge tone={status?.enabled ? 'indigo' : 'muted'} icon={Sparkles}>{status?.enabled ? `Gemini (${status.model})` : 'Built-in answers'}</Badge>
        {msgs.length > 0 && <Button variant="ghost" size="sm" onClick={clear}><Trash2 className="size-4" />Clear</Button>}
      </PageHeader>
      <div className="flex-1 overflow-y-auto rounded-2xl border border-line bg-surface p-4 space-y-3" aria-live="polite">
        {!msgs.length && (
          <div className="py-6">
            <p className="font-semibold text-center">Try asking</p>
            <div className="flex flex-wrap justify-center gap-2 mt-3">
              {SUGGESTIONS.map((s) => <button key={s} onClick={() => ask(s)} className="rounded-full border border-line px-3.5 py-1.5 text-sm font-semibold hover:border-brand hover:text-brand-deep">{s}</button>)}
            </div>
            <p className="text-xs text-muted text-center mt-6">In an emergency call 108. You can also ask questions on WhatsApp — just reply to any reminder.</p>
          </div>
        )}
        {msgs.map((m) => (
          <div key={m._id} className={cx('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
            <div className={cx('max-w-[85%] rounded-2xl px-4 py-2.5 whitespace-pre-line leading-relaxed',
              m.role === 'user' ? 'bg-brand text-white rounded-br-md' : m.safetyFlag ? 'bg-critical-soft text-critical border border-critical/30 rounded-bl-md' : 'bg-canvas rounded-bl-md')}>
              {m.safetyFlag && <span className="flex items-center gap-1.5 font-bold mb-1"><Siren className="size-4" />Urgent</span>}
              {m.content}
              <span className={cx('block text-[11px] mt-1', m.role === 'user' ? 'text-white/70' : 'text-muted')}>
                {timeOf(m.createdAt)}{m.channel === 'whatsapp' ? ' on WhatsApp' : ''}{m.role === 'assistant' && !m.safetyFlag ? (m.aiGenerated ? ', AI' : ', built-in') : ''}
              </span>
            </div>
          </div>
        ))}
        {busy && <div className="text-sm text-muted">PulseCare is typing…</div>}
        <div ref={end} />
      </div>
      <form className="flex gap-2 mt-3" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
        <input className="field flex-1" placeholder="Ask in English, Hindi or Telugu" value={text} onChange={(e) => setText(e.target.value)} aria-label="Your question" />
        <Button loading={busy} aria-label="Send"><Send className="size-4" /></Button>
      </form>
    </div>
  );
}
