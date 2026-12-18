import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { OverlayDock, OverlayGreeting } from '../components/OverlayDock.tsx';
import { OverlayConversationList } from './OverlayApp.tsx';
import type { ChatMessage } from '../lib/aiChat.ts';
import { VoiceListeningStatus, type VoiceStatusStyle } from '../components/VoiceListeningStatus.tsx';
import { MicrophoneControls } from '../components/MicrophoneControls.tsx';
import { VoiceModeBow } from '../components/Chat.tsx';
import { AudioLines, ArrowUp, PanelLeft, Plus, Square, Play, Pause } from 'lucide-react';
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

const voiceStates = [
  {id:'starting', label:'Starting', hint:'Getting the microphone ready.', phase:'busy', bow:'starting'},
  {id:'listening', label:'Listening', hint:'Speak when ready. The waveform responds to your input.', phase:'listening', bow:'listening'},
  {id:'preparing', label:'Preparing audio', hint:'Preparing your recorded question.', phase:'busy', bow:'transcribing'},
  {id:'thinking', label:'Thinking', hint:'Alfred is working on your reply. The microphone stays available to mute.', phase:'busy', bow:'thinking'},
  {id:'speaking', label:'Speaking', hint:'Alfred is reading the reply aloud.', phase:'speaking', bow:'listening'},
  {id:'muted', label:'Mic muted', hint:'Voice mode is still on. Unmute when you’re ready.', phase:'muted', bow:'listening'},
  {id:'error', label:'Voice error', hint:'The microphone could not be reached. Choose another input or retry.', phase:'error', bow:'error'},
  {id:'ready', label:'Ready', hint:'Voice mode is on and ready for the next turn.', phase:'idle', bow:'listening'},
] as const;
type PreviewVoiceState = typeof voiceStates[number]['id'];

export function Preview() {
  const statusStyle: VoiceStatusStyle = 'badge';
  const [assistantPage, setAssistantPage] = useState(false);
  const [device, setDevice] = useState('default');
  const [phone, setPhone] = useState(false);
  const [voice, setVoice] = useState(() => new URLSearchParams(window.location.search).has('microphone') || getSavedOverlayMode() === 'voice');
  const [voiceState, setVoiceState] = useState<PreviewVoiceState>('listening');
  const [cycling, setCycling] = useState(false);
  const currentState = voiceStates.find(state => state.id === voiceState)!;
  const muted = voiceState === 'muted';
  const busy = currentState.phase === 'busy';
  const reactive = voice && (voiceState === 'listening' || voiceState === 'speaking');
  useEffect(() => {
    if (!cycling) return;
    const timer = window.setInterval(() => setVoiceState(previous => voiceStates[(voiceStates.findIndex(state => state.id === previous) + 1) % voiceStates.length].id), 2400);
    return () => window.clearInterval(timer);
  }, [cycling]);
  const [sampleLevel, setSampleLevel] = useState(0);
  useEffect(() => {
    if (!reactive || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let tick = 0;
    const timer = window.setInterval(() => {
      tick++;
      setSampleLevel(.08 + .8 * Math.pow(Math.abs(Math.sin(tick * .23) * Math.cos(tick * .071)), 1.4));
    }, 90);
    return () => window.clearInterval(timer);
  }, [reactive]);
  const level = reactive ? sampleLevel : 0;
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>(() => new URLSearchParams(window.location.search).has('conversation') ? sampleConversation() : []);
  const [closed, setClosed] = useState(false);
  const [keyboard, setKeyboard] = useState(true);
  const microphoneControls = <MicrophoneControls muted={muted} onToggleMute={() => { setCycling(false); setVoiceState(muted ? 'listening' : 'muted'); }}
    selectedDevice={device} onSelectDevice={setDevice} devices={[
      {id:'default',label:'System default'}, {id:'builtin',label:'Built-in microphone'},
      {id:'usb',label:'USB microphone'}, {id:'headset',label:'Headset microphone'},
    ]} />;
  return <main className="preview-page">
    <header className="preview-toolbar"><div><strong>Alfred</strong><span>Overlay design preview</span></div><nav aria-label="Preview settings">
      <button aria-pressed={!assistantPage} onClick={() => setAssistantPage(false)}>Overlay</button><button aria-pressed={assistantPage} onClick={() => setAssistantPage(true)}>Assistant app</button>
      <button aria-pressed={!phone} onClick={() => setPhone(false)}>Desktop</button><button aria-pressed={phone} onClick={() => setPhone(true)}>Phone</button>
      <button aria-pressed={!voice} onClick={() => { setVoice(false); setClosed(false); }}>Typing</button><button aria-pressed={voice} onClick={() => { setVoice(true); setClosed(false); }}>Voice</button>
      <button aria-pressed={messages.length > 0} onClick={() => { setMessages(messages.length ? [] : sampleConversation()); setClosed(false); }}>{messages.length ? 'Clear conversation' : 'Sample conversation'}</button>
      {messages.length > 0 && <button onClick={() => setMessages(previous => [...previous, { id: `reply-${Date.now()}`, role: 'assistant', content: 'This is a new sample reply. If you were reading earlier messages, your scroll position stays put. Scroll down whenever you’re ready to read this.', timestamp: Date.now() }])}>Add reply</button>}
      {phone && !voice && <button aria-pressed={keyboard} onClick={() => setKeyboard(!keyboard)}>Keyboard</button>}
    </nav></header>
    <section className="preview-state-controls" aria-label="Voice state preview">
      <div className="preview-state-buttons">{voiceStates.map(state => <button key={state.id} aria-pressed={voice && voiceState === state.id} onClick={() => { setCycling(false); setVoiceState(state.id); setVoice(true); setClosed(false); }}>{state.label}</button>)}
      <button className="preview-cycle" aria-pressed={cycling} onClick={() => { setVoice(true); setClosed(false); setCycling(!cycling); }}>{cycling ? <Pause size={13}/> : <Play size={13}/>} {cycling ? 'Pause cycle' : 'Play all states'}</button></div>
      <p role="status">{voice ? currentState.hint : 'Typing mode: the input is ready immediately. Select a voice state above to preview it.'}</p>
    </section>
    <section className={`preview-device${phone ? ' is-phone' : ''}${assistantPage ? ' is-assistant-page' : ''}`} aria-label={phone ? 'Phone overlay preview' : 'Desktop overlay preview'}>
      {assistantPage ? <div className="preview-assistant-app">
        <header className="preview-assistant-header"><span><PanelLeft size={18}/> Assistant</span><button aria-label="New conversation" onClick={() => setMessages([])}><Plus size={18}/></button></header>
        <div className="preview-assistant-body">
          {messages.length > 0 ? <OverlayConversationList messages={messages}/> : <div className="preview-assistant-hero"><VoiceModeBow voiceModeState={voice ? currentState.bow : 'off'} isMuted={muted} onToggle={() => setVoice(!voice)}/><h2>{voice ? <VoiceListeningStatus variant={statusStyle} level={level} active={reactive} state={currentState.phase} label={currentState.label} /> : 'What’s on your mind?'}</h2><p>{voice ? currentState.hint : 'Ask Alfred anything'}</p></div>}
          <div className="preview-assistant-composer">
            <div className="preview-assistant-mic-label"><span className={voice ? 'is-active' : ''}/>{voice ? 'Voice mode on' : 'Voice mode off'}<small> {device === 'default' ? 'System default' : device === 'builtin' ? 'Built-in microphone' : device === 'usb' ? 'USB microphone' : 'Headset microphone'}</small></div>
            <div className="preview-assistant-input-row"><input aria-label="Assistant message" placeholder="Type a message…" value={prompt} onChange={event => setPrompt(event.target.value)} /><button aria-label="Send sample message" onClick={() => { if(prompt.trim()){setMessages([...messages,{id:`user-${Date.now()}`,role:'user',content:prompt,timestamp:Date.now()}]);setPrompt('');} }}><ArrowUp size={18}/></button></div>
            <div className="preview-assistant-actions">{microphoneControls}<button className="preview-voice-toggle" onClick={() => setVoice(!voice)} aria-label={voice ? 'Stop voice mode' : 'Start voice mode'}>{voice ? <Square size={14}/> : <AudioLines size={18}/>}<span>{voice ? 'Stop voice' : 'Start voice'}</span></button></div>
          </div>
        </div>
      </div> : <>
      <div className="preview-document" aria-hidden="true"><b/><i/><i/><i/><div/><i/><i/><i/><i/></div><div className="preview-dimmer"/>
      {closed ? <button className="preview-reopen" onClick={() => setClosed(false)}>Reopen Alfred</button> : <div className={`preview-overlay${phone && !voice && keyboard ? ' with-keyboard' : ''}`}>
        <div className="desktop-overlay-panel preview-chat-panel">
        {messages.length === 0 && <OverlayGreeting />}
        <OverlayConversationList messages={messages} />
        <OverlayDock voice={voice} canSendVoice={voiceState === 'listening'} onSendVoice={() => {
          setCycling(false); setVoiceState('preparing');
          window.setTimeout(() => setVoiceState('thinking'), 600);
          window.setTimeout(() => { setMessages(previous => [...previous, { id: `user-${Date.now()}`, role: 'user', content: 'This is a sample voice message.', timestamp: Date.now() }, { id: `reply-${Date.now()}`, role: 'assistant', content: 'Your voice message was sent. Voice mode stays on for your next question.', timestamp: Date.now() }]); setVoiceState('speaking'); }, 1800);
          window.setTimeout(() => setVoiceState('listening'), 4000);
        }} statusStyle={statusStyle} level={level} status={currentState.label} busy={voice && busy} microphoneControls={voice ? microphoneControls : undefined} onClearChat={() => setMessages([])} input={<input autoFocus aria-label="Ask Alfred" placeholder="Ask Alfred" value={prompt} onChange={e => setPrompt(e.target.value)} />}
          onSubmit={e => { e.preventDefault(); if (prompt.trim()) { setMessages(previous => [...previous, { id: `user-${Date.now()}`, role: 'user', content: prompt.trim(), timestamp: Date.now() }, { id: `reply-${Date.now()}`, role: 'assistant', content: 'This is a sample response so you can try the conversation layout. Your messages stay in the scrollable history above the pill.', timestamp: Date.now() }]); setPrompt(''); } }} canSend={Boolean(prompt.trim())}
          onSwitchMode={() => { setVoice(!voice); setVoiceState('listening'); setCycling(false); }} onDismiss={() => setClosed(true)}
          muted={muted} onToggleMic={() => { setCycling(false); setVoiceState(muted ? 'listening' : 'muted'); }} />
        </div>
      </div>}
      {phone && !voice && keyboard && !closed && <div className="preview-keyboard" aria-hidden="true">{[10,9,7].map((n,row) => <div key={row}>{Array.from({length:n},(_,i) => <span key={i}/>)}</div>)}<div><span className="space"/></div></div>}
      </>}
    </section><p className="preview-note">Design preview · Microphones are examples; no audio is recorded. Waveform activity is simulated. Muting keeps voice mode on. Use the arrow beside the mic to choose an input. The bin clears chat from inside the pill.</p>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Preview />);
