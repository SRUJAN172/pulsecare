import { useEffect, useRef, useState } from 'react';
import { Send, Smartphone, CheckCheck } from 'lucide-react';
import { api, errMsg } from '../api.js';
import { useLoad, useToast, cx } from './ui.jsx';
import { timeOf, dateOf } from '../format.js';

/** WhatsApp-style view of the user's real message thread (Twilio or simulator). Replies go through the same webhook logic. */
export default function PhoneSimulator({ quickReplies = ['1', '2', '3'] }) {
  const { data, reload } = useLoad(() => api.get('/channels/simulator/thread').then((r) => r.data), [], { poll: 4000 });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [data?.items?.length]);

  const send = async (body) => {
    if (!body.trim()) return;
    setBusy(true);
    try {
      await api.post('/channels/simulator/reply', { body });
      setText('');
      await reload();
    } catch (e) { toast(errMsg(e), 'critical'); } finally { setBusy(false); }
  };

  let lastDay = '';
  return (
    <div className="mx-auto w-full max-w-[380px]">
      <div className="rounded-[2.2rem] border-[10px] border-ink bg-ink shadow-xl overflow-hidden">
        <div className="bg-[#075E54] text-white px-4 py-3 flex items-center gap-3">
          <div className="size-9 rounded-full bg-white/15 grid place-items-center font-extrabold">P</div>
          <div className="leading-tight">
            <div className="font-bold">PulseCare</div>
            <div className="text-xs text-white/75">{data?.phone ? `to ${data.phone}` : 'No number on file'}</div>
          </div>
        </div>
        <div className="h-[460px] overflow-y-auto px-3 py-3 space-y-2 bg-[#ECE5DD]">
          {!data?.items?.length && <p className="text-center text-sm text-[#54656f] mt-10">No messages yet. Reminders sent on WhatsApp will appear here.</p>}
          {data?.items?.map((m) => {
            const day = dateOf(m.createdAt, { weekday: 'short', day: 'numeric', month: 'short' });
            const showDay = day !== lastDay; lastDay = day;
            const mine = m.direction === 'inbound';
            return (
              <div key={m._id}>
                {showDay && <div className="text-center my-2"><span className="text-[11px] bg-white/80 text-[#54656f] px-2 py-0.5 rounded-md">{day}</span></div>}
                <div className={cx('flex', mine ? 'justify-end' : 'justify-start')}>
                  <div className={cx('max-w-[85%] rounded-lg px-2.5 py-1.5 text-[14px] leading-snug shadow-sm whitespace-pre-line', mine ? 'bg-[#DCF8C6]' : 'bg-white')}>
                    {m.body}
                    <div className="text-[10px] text-[#667781] text-right mt-0.5 flex items-center justify-end gap-1">
                      {m.channel === 'sms' && 'SMS · '}{timeOf(m.createdAt)}{mine && <CheckCheck className="size-3 text-[#53bdeb]" />}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
          <div ref={end} />
        </div>
        <div className="bg-[#F0F2F5] p-2">
          <div className="flex gap-1.5 mb-2">
            {quickReplies.map((q) => (
              <button key={q} disabled={busy} onClick={() => send(q)} className="flex-1 text-sm font-bold bg-white rounded-full py-1.5 text-[#075E54] hover:bg-[#e6f4ef]">
                {q === '1' ? '1 · Taken' : q === '2' ? '2 · Skip' : q === '3' ? '3 · Later' : q}
              </button>
            ))}
          </div>
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(text); }}>
            <input className="flex-1 rounded-full px-4 py-2 bg-white text-sm outline-none" placeholder="Type a reply or a question" value={text} onChange={(e) => setText(e.target.value)} aria-label="Reply" />
            <button disabled={busy} aria-label="Send" className="size-10 rounded-full bg-[#00A884] text-white grid place-items-center"><Send className="size-4" /></button>
          </form>
        </div>
      </div>
      <p className="text-xs text-muted text-center mt-3 flex items-center justify-center gap-1.5">
        <Smartphone className="size-3.5" />
        {data?.provider === 'twilio' ? 'Live: messages are going through Twilio WhatsApp.' : 'Simulator: add Twilio keys in server/.env to send real WhatsApp messages.'}
      </p>
    </div>
  );
}
