import { useEffect, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowUp, AudioLines, Check, ChevronDown, CornerDownLeft, Keyboard, Mic, MicOff, Plus, Sparkles, Volume2, X } from 'lucide-react';
import logo from '../assets/Alfred_Logo.svg';
import { BowMark } from '../components/reliability/States.tsx';
import '@fontsource-variable/geist';
import './concepts.css';

type Phase = 'Listening' | 'Thinking' | 'Speaking' | 'Muted';
const phases: Phase[] = ['Listening', 'Thinking', 'Speaking', 'Muted'];
const concepts = [
  { id: 'centerpiece', number: '01', name: 'Reactive centerpiece', description: 'A familiar face, with a little more life.', detail: 'The center mark follows your voice, then settles into the header when the conversation starts.', characteristic: 'Expressive · voice first' },
  { id: 'composer', number: '02', name: 'Reactive composer', description: 'The activity lives where you interact.', detail: 'A live waveform and compact state badge sit inside the composer. Everything you need stays in one place.', characteristic: 'Focused · consistent controls' },
  { id: 'ambient', number: '03', name: 'Ambient page', description: 'A quiet space that responds to you.', detail: 'Soft light follows the rhythm of your voice. Each state has its own atmosphere, without moving the controls.', characteristic: 'Atmospheric · gentle motion' },
  { id: 'conversation', number: '04', name: 'Conversation-first', description: 'Make the exchange feel alive.', detail: 'Recordings become message cards. Alfred’s next reply begins in the thread, while the composer stays anchored below.', characteristic: 'Readable · conversation first' },
] as const;
type Concept = typeof concepts[number];

function Wave({ level, still = false }: { level: number; still?: boolean }) {
  return <span className={`concept-wave${still ? ' is-still' : ''}`} aria-hidden="true">{Array.from({length: 23}, (_, i) => <i key={i} style={{height: still ? 3 : 4 + (Math.sin(i * 1.9 + level * 9) + 1) * 8 + level * (i % 3 + 1) * 7}} />)}</span>;
}
function Badge({phase}: {phase: Phase}) {
  return <span className={`concept-badge phase-${phase.toLowerCase()}`} role="status"><span className="status-dot"/>{phase === 'Muted' ? 'Mic muted' : phase}</span>;
}
function AssistantConcept({concept, phase, level, phone, expanded, onUnmutePhase}: {concept: Concept; phase: Phase; level: number; phone: boolean; expanded: boolean; onUnmutePhase: () => void}) {
  const [messages, setMessages] = useState<{text: string; voice: boolean}[]>([]);
  const [prompt, setPrompt] = useState('');
  const [input, setInput] = useState('Built-in microphone');
  const [devices, setDevices] = useState(false);
  const [textMode, setTextMode] = useState(false);
  const [muted, setMuted] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [reply, setReply] = useState(false);
  const actualPhase = muted || phase === 'Muted' ? 'Muted' : waiting ? 'Thinking' : phase;
  const active = !textMode && (actualPhase === 'Listening' || actualPhase === 'Speaking');
  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => {setWaiting(false); setReply(true);}, 1700);
    return () => window.clearTimeout(timer);
  }, [waiting]);
  const send = () => {if (waiting || (textMode && !prompt.trim())) return; setMessages(previous => [...previous, {text: textMode ? prompt.trim() : 'Help me plan a focused afternoon.', voice: !textMode}]); setPrompt(''); setWaiting(true); setReply(false);};
  const inConversation = messages.length > 0 || concept.id === 'conversation';
  const smallHero = inConversation && concept.id === 'centerpiece';
  const showThread = inConversation;
  const style = {'--voice-level': active ? level : 0} as CSSProperties;
  return <div className={`concept-stage concept-option-${concept.id} phase-${actualPhase.toLowerCase()}${phone ? ' phone-stage' : ''}${expanded ? ' expanded-stage' : ''}`} style={style}>
    <div className="concept-app-header"><span><img src={logo} alt=""/> Assistant</span><button aria-label={`Clear ${concept.name} conversation`} onClick={() => {setMessages([]); setWaiting(false); setReply(false);}} title="New conversation"><Plus size={17}/></button></div>
    <div className="concept-ambient-light" aria-hidden="true"/>
    <div className={`concept-body${showThread ? ' has-thread' : ''}`}>
      {!showThread && <div className="concept-hero">
        {concept.id === 'centerpiece' ? <div className="centerpiece-orbit"><span/><span/><div className="concept-mark"><BowMark animated={false}/></div></div> : <div className="concept-mark"><BowMark animated={false}/></div>}
        <span className="hero-eyebrow">YOUR SPACE TO THINK</span>
        <h2>{textMode ? 'What’s on your mind?' : actualPhase === 'Thinking' ? 'Let me think about that.' : actualPhase === 'Muted' ? 'Take your time.' : actualPhase === 'Speaking' ? 'Here’s a thought.' : 'What’s on your mind?'}</h2>
        <p>{textMode ? 'Write a question, an idea, or a place to start.' : actualPhase === 'Muted' ? 'Voice mode is on. Unmute when you’re ready.' : 'Talk it through. We’ll find the next step.'}</p>
        {!textMode && concept.id === 'centerpiece' && <Badge phase={actualPhase}/>}
        {!textMode && concept.id === 'ambient' && <div className="ambient-status"><Badge phase={actualPhase}/><Wave level={level} still={!active}/></div>}
        {concept.id === 'composer' && <div className="concept-suggestions"><button onClick={() => {setPrompt('Help me plan my day'); setTextMode(true);}}>Plan my day <CornerDownLeft size={12}/></button><button onClick={() => {setPrompt('Help me untangle an idea'); setTextMode(true);}}>Untangle an idea <CornerDownLeft size={12}/></button></div>}
      </div>}
      {showThread && <>
        {smallHero && <div className="settled-mark"><BowMark animated={false}/><Badge phase={actualPhase}/></div>}
        <div className="concept-thread" role="log" aria-label={`${concept.name} sample conversation`}>
          {messages.length ? messages.map((message,index) => <div className="sample-user" key={index}>{!message.voice ? message.text : <><AudioLines size={15}/><span>{message.text}</span><small>0:08</small></>}</div>) : <><div className="thread-date">TODAY</div><div className="sample-user"><AudioLines size={15}/><span>Help me plan a focused afternoon.</span><small>0:08</small></div></>}
          {(reply || (!waiting && concept.id === 'conversation')) && <div className="sample-assistant"><div className="reply-author"><Sparkles size={13}/> Alfred</div><p>Let’s make room for what matters.</p><div className="plan-row"><span>01</span><div><b>One meaningful task</b><small>45 minutes of uninterrupted focus.</small></div><Check size={14}/></div><div className="plan-row"><span>02</span><div><b>A little breathing room</b><small>A short break before the next step.</small></div></div><p className="reply-question">What would you like to finish first?</p></div>}
          {(waiting || (concept.id === 'conversation' && actualPhase === 'Thinking')) && <div className="thread-thinking"><Sparkles size={14}/><span>Finding a good place to start</span><i/><i/><i/></div>}
          {concept.id === 'conversation' && actualPhase === 'Speaking' && <div className="reply-playback"><Volume2 size={14}/><Wave level={level}/><span>Reading reply</span></div>}
        </div>
      </>}
      <div className="concept-composer-area">
        <div className={`above-composer${textMode ? "" : " is-voice"}`}><span className={`voice-on-dot${textMode ? ' is-off' : ''}`}/>{textMode ? 'Typing mode' : 'Voice mode on'}</div>
        <div className={`concept-composer${textMode ? ' is-text-mode' : ' is-voice-mode'}`}>
          {textMode ? <form onSubmit={e=>{e.preventDefault();send();}}><input autoFocus aria-label={`${concept.name} message`} placeholder="Ask Alfred…" value={prompt} onChange={e=>setPrompt(e.target.value)}/><button type="submit" className="concept-send" aria-label={`Send ${concept.name} sample`} disabled={waiting || !prompt.trim()}><ArrowUp size={17}/></button></form>
            : <div className="concept-voice-panel">
              <div className="composer-live"><Badge phase={actualPhase}/><Wave level={level} still={!active}/></div>
              <div className="concept-voice-prompt"><span>{actualPhase === 'Muted' ? 'Unmute when you’re ready.' : actualPhase === 'Thinking' ? 'Putting your reply together…' : actualPhase === 'Speaking' ? 'Reading your reply aloud…' : 'Speak when you’re ready.'}</span><button type="button" className="concept-send" aria-label={`Send ${concept.name} sample`} disabled={waiting || actualPhase !== 'Listening'} onClick={send}><ArrowUp size={17}/></button></div>
            </div>}
          <div className="composer-bottom">{textMode ? <span className="concept-typing-hint">Enter to send</span> : <div className="concept-mic-tools"><button className={actualPhase === 'Muted' ? 'muted' : ''} aria-label={`${actualPhase === 'Muted' ? 'Unmute' : 'Mute'} ${concept.name} microphone`} onClick={()=>{if(actualPhase === 'Muted'){setMuted(false);if(phase === 'Muted') onUnmutePhase();}else setMuted(true);}}>{actualPhase === 'Muted' ? <MicOff size={15}/> : <Mic size={15}/>}</button><button aria-expanded={devices} aria-label={`${concept.name} input device`} className="concept-device-button" title={input} onClick={()=>setDevices(!devices)}><span>{input}</span><ChevronDown size={12}/></button>{devices && <div className="concept-device-menu">{['Built-in microphone','USB microphone','Headset microphone'].map(device=><button key={device} onClick={()=>{setInput(device);setDevices(false);}}>{device}{input===device&&<Check size={12}/>}</button>)}<small>Example devices · no recording</small></div>}</div>}<button className="concept-mode" onClick={()=>setTextMode(!textMode)} aria-label={`${concept.name} ${textMode ? 'voice' : 'typing'} mode`}>{textMode ? <AudioLines size={15}/> : <Keyboard size={15}/>}<span>{textMode ? 'Voice' : 'Type'}</span></button></div>
        </div>
        <p className="concept-footer">{concept.id === 'composer' ? 'A thought, a question, a place to start.' : 'Your next step starts here.'}</p>
      </div>
    </div>
  </div>;
}
export function Concepts() {
  const [selected, setSelected] = useState<string|null>(null);
  const [phase, setPhase] = useState<Phase>('Listening');
  const [phone, setPhone] = useState(false);
  const [cycling, setCycling] = useState(false);
  const [level, setLevel] = useState(.4);
  useEffect(()=>{if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;let tick=0;const timer=window.setInterval(()=>{tick++;setLevel(.15+.7*Math.abs(Math.sin(tick*.17)*Math.cos(tick*.067)));},100);return()=>window.clearInterval(timer);},[]);
  useEffect(()=>{if(!cycling)return;const timer=window.setInterval(()=>setPhase(previous=>phases[(phases.indexOf(previous)+1)%phases.length]),3000);return()=>window.clearInterval(timer);},[cycling]);
  return <main className="concepts-page"><header className="concepts-top"><a href="/assistant-concepts.html"><img src={logo} alt=""/> Alfred <span>/ Design studio</span></a><span className="prototype-label">INTERACTIVE MOCKUPS</span></header>
    <div className="concepts-intro"><div><p className="intro-kicker">THE ASSISTANT, MORE ALIVE</p><h1>Four ways to feel the conversation.</h1><p>Same Alfred. Four different ways to respond to you.<br/>Explore the motion, switch states, and send a sample message.</p></div><div className="concepts-recommendation"><Sparkles size={17}/><p><b>Suggested direction</b><span>02 + 04 · Reactive composer<br/>with a conversation-first thread</span></p></div></div>
    <nav className="concepts-toolbar" aria-label="Mockup controls"><div className="concept-segment"><button aria-pressed={!selected} onClick={()=>setSelected(null)}>Compare all</button>{selected&&<button aria-pressed>Option {concepts.find(c=>c.id===selected)?.number}</button>}</div><div className="concept-segment">{phases.map(state=><button key={state} aria-pressed={phase===state} onClick={()=>{setPhase(state);setCycling(false);}}>{state}</button>)}<button onClick={()=>setCycling(!cycling)} aria-pressed={cycling}>{cycling?'Pause cycle':'Cycle states'}</button></div><div className="concept-segment"><button aria-pressed={!phone} onClick={()=>setPhone(false)}>Desktop</button><button aria-pressed={phone} onClick={()=>setPhone(true)}>Phone</button></div></nav>
    <section className={`concepts-grid${selected?' is-focused':''}${phone?' phone-grid':''}`} aria-label="Assistant design options">{concepts.filter(c=>!selected||c.id===selected).map(concept=><article className="concept-card" key={concept.id}><header className="concept-card-header"><div><span>{concept.number}</span><h2>{concept.name}</h2>{concept.id==='composer'&&<small>RECOMMENDED</small>}</div><button onClick={()=>setSelected(selected?null:concept.id)} aria-label={`${selected?'Close':'Explore'} ${concept.name}`}>{selected?<X size={17}/>:<>Explore <span>↗</span></>}</button></header><AssistantConcept concept={concept} phase={phase} level={level} phone={phone} expanded={Boolean(selected)} onUnmutePhase={()=>setPhase('Listening')}/><footer className="concept-card-footer"><p>{concept.detail}</p><span>{concept.characteristic}</span></footer></article>)}</section>
    <p className="prototype-note">Design exploration only. Microphone activity, devices, and replies are simulated. Your app is unchanged.</p>
  </main>;
}
createRoot(document.getElementById('root')!).render(<Concepts/>);
