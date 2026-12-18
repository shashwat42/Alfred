import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { OverlayDock, OverlayGreeting } from '../components/OverlayDock.tsx';
import { OverlayConversationList } from './OverlayApp.tsx';
import type { ChatMessage } from '../lib/aiChat.ts';
import { getSavedOverlayMode } from '../lib/overlayMode.ts';
import '../index.css';
import './preview.css';

const sampleTurns = [
  ['Can you help me plan a focused afternoon?', 'Absolutely. Let’s keep it manageable: one important task, a short break, and time to wrap up. What would you like to finish?'],
  ['I need to finish the overlay redesign and review my notes.', 'Here’s a simple plan:\n\n1. **45 minutes:** finish the typing and voice layouts.\n2. **10 minutes:** step away from the screen.\n3. **30 minutes:** check desktop and phone sizes.\n4. **15 minutes:** review your notes and capture next steps.'],
  ['What should I check on the phone layout?', 'Start with the keyboard open. The input and controls should stay above it, with the conversation in the remaining space. Then close the keyboard and check the compact voice pill.'],
  ['And if the conversation gets long?', 'The conversation scrolls above the controls. Scroll up to read earlier messages; the input pill stays in place. You can use a mouse wheel, trackpad, touch swipe, or keyboard to move through the history.'],
  ['Will new replies move me away from what I’m reading?', 'When you’re near the latest message, the conversation follows new replies. If you scroll up to read older messages, it keeps your reading position while new replies arrive.'],
  ['Give me a short checklist for the final review.', '**Final review**\n\n- Open with the saved default mode.\n- Type immediately without clicking the input.\n- Switch between typing and voice without losing the conversation.\n- Scroll through older messages with the pill still visible.\n- Check the phone layout with the keyboard open.\n- Close and reopen the overlay.'],
];
function sampleConversation(): ChatMessage[] {
  return sampleTurns.flatMap(([question, answer], index) => [
    { id: `sample-user-${index}`, role: 'user' as const, content: question, timestamp: index * 2 },
    { id: `sample-reply-${index}`, role: 'assistant' as const, content: answer, timestamp: index * 2 + 1 },
  ]);
}

export function Preview() {
  const [phone, setPhone] = useState(false);
  const [voice, setVoice] = useState(() => getSavedOverlayMode() === 'voice');
  const [muted, setMuted] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>(() => new URLSearchParams(window.location.search).has('conversation') ? sampleConversation() : []);
  const [closed, setClosed] = useState(false);
  const [keyboard, setKeyboard] = useState(true);
  return <main className="preview-page">
    <header className="preview-toolbar"><div><strong>Alfred</strong><span>Overlay design preview</span></div><nav aria-label="Preview settings">
      <button aria-pressed={!phone} onClick={() => setPhone(false)}>Desktop</button><button aria-pressed={phone} onClick={() => setPhone(true)}>Phone</button>
      <button aria-pressed={!voice} onClick={() => { setVoice(false); setClosed(false); }}>Typing</button><button aria-pressed={voice} onClick={() => { setVoice(true); setClosed(false); }}>Voice</button>
      <button aria-pressed={messages.length > 0} onClick={() => { setMessages(messages.length ? [] : sampleConversation()); setClosed(false); }}>{messages.length ? 'Clear conversation' : 'Sample conversation'}</button>
      {messages.length > 0 && <button onClick={() => setMessages(previous => [...previous, { id: `reply-${Date.now()}`, role: 'assistant', content: 'This is a new sample reply. If you were reading earlier messages, your scroll position stays put. Scroll down whenever you’re ready to read this.', timestamp: Date.now() }])}>Add reply</button>}
      {phone && !voice && <button aria-pressed={keyboard} onClick={() => setKeyboard(!keyboard)}>Keyboard</button>}
    </nav></header>
    <section className={`preview-device${phone ? ' is-phone' : ''}`} aria-label={phone ? 'Phone overlay preview' : 'Desktop overlay preview'}>
      <div className="preview-document" aria-hidden="true"><b/><i/><i/><i/><div/><i/><i/><i/><i/></div><div className="preview-dimmer"/>
      {closed ? <button className="preview-reopen" onClick={() => setClosed(false)}>Reopen Alfred</button> : <div className={`preview-overlay${phone && !voice && keyboard ? ' with-keyboard' : ''}`}>
        <div className="desktop-overlay-panel preview-chat-panel">
        {messages.length === 0 && <OverlayGreeting />}
        <OverlayConversationList messages={messages} />
        <OverlayDock voice={voice} input={<input autoFocus aria-label="Ask Alfred" placeholder="Ask Alfred" value={prompt} onChange={e => setPrompt(e.target.value)} />}
          onSubmit={e => { e.preventDefault(); if (prompt.trim()) { setMessages(previous => [...previous, { id: `user-${Date.now()}`, role: 'user', content: prompt.trim(), timestamp: Date.now() }, { id: `reply-${Date.now()}`, role: 'assistant', content: 'This is a sample response so you can try the conversation layout. Your messages stay in the scrollable history above the pill.', timestamp: Date.now() }]); setPrompt(''); } }} canSend={Boolean(prompt.trim())}
          onSwitchMode={() => { setVoice(!voice); setMuted(false); }} onDismiss={() => setClosed(true)}
          muted={muted} onToggleMic={() => setMuted(!muted)} onOpenApp={() => { setMessages(sampleConversation()); }} />
        </div>
      </div>}
      {phone && !voice && keyboard && !closed && <div className="preview-keyboard" aria-hidden="true">{[10,9,7].map((n,row) => <div key={row}>{Array.from({length:n},(_,i) => <span key={i}/>)}</div>)}<div><span className="space"/></div></div>}
    </section><p className="preview-note">Scroll inside the conversation to read older messages. The pill stays in place. “Add reply” demonstrates auto-follow near the bottom and preserves your position when reading above. Replies and voice are simulated.</p>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Preview />);
