import { PageHeader, Panel } from '../../components/ui.jsx';
import PhoneSimulator from '../../components/PhoneSimulator.jsx';

export default function WhatsApp({ caregiver = false }) {
  return (
    <div className="rise">
      <PageHeader title="WhatsApp" lead={caregiver ? 'Alerts about the people you care for arrive here as WhatsApp messages.' : 'Reminders reach you on WhatsApp in your language. Reply 1, 2 or 3 — or just ask a question.'} />
      <div className="grid gap-8 lg:grid-cols-[400px_1fr] items-start">
        <PhoneSimulator quickReplies={caregiver ? [] : ['1', '2', '3']} />
        <div className="space-y-4 max-w-xl">
          <Panel title="How replies work">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              <dt className="font-bold">1</dt><dd>Taken. Also understands yes, done, haan, हाँ, అవును.</dd>
              <dt className="font-bold">2</dt><dd>Skip this dose.</dd>
              <dt className="font-bold">3</dt><dd>Remind me again in 15 minutes.</dd>
              <dt className="font-bold">Any text</dt><dd>Answered by the PulseCare assistant, in your language.</dd>
            </dl>
          </Panel>
          <Panel tone="mint" title="Why WhatsApp">
            <p className="text-sm leading-relaxed">Many older patients never open an app, but they read WhatsApp. A one-digit reply is enough to record the dose, so the care team gets real adherence data without anyone typing.</p>
          </Panel>
          <Panel title="Going live with Twilio">
            <p className="text-sm text-muted leading-relaxed">Add <code>TWILIO_ACCOUNT_SID</code> and <code>TWILIO_AUTH_TOKEN</code> to <code>server/.env</code>, join the Twilio WhatsApp sandbox from your phone, and set the sandbox&apos;s incoming-message webhook to <code>https://&lt;your-ngrok-url&gt;/api/channels/twilio/inbound</code>. This screen keeps working and shows the real thread.</p>
          </Panel>
        </div>
      </div>
    </div>
  );
}
