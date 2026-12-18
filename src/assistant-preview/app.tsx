import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthContext } from '../auth/authContext.ts';
import { getSession } from '../auth/auth.ts';
import '../index.css';
import '../calm.css';
import '../components/reliability/reliability.css';
import Chat from '../components/Chat.tsx';
import './app.css';

const previewAuth = { session: getSession(), loading: false, requiresAccountChoice: false, error: null, retry() {}, async continueAsGuest() {}, loginWithGoogle() {}, logout() {} };
export function AssistantAppPreview() {
  const [phone, setPhone] = useState(false);
  return <AuthContext.Provider value={previewAuth}>
    <div className="assistant-web-preview">
      <header className="assistant-preview-toolbar"><div><strong>Assistant · Option 2</strong><span>Actual app component · Replies require the backend. Voice uses your microphone.</span></div><nav aria-label="Preview size"><button aria-pressed={!phone} onClick={() => setPhone(false)}>Desktop</button><button aria-pressed={phone} onClick={() => setPhone(true)}>Phone</button></nav></header>
      <div className={`App assistant-preview-frame${phone ? ' is-android phone-frame' : ''}`}><main className="Main"><Chat/></main></div>
    </div>
  </AuthContext.Provider>;
}
createRoot(document.getElementById('root')!).render(<AssistantAppPreview/>);
