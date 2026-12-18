import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/geist';
import './app.css';

export function AssistantAppPreview() {
  const [phone, setPhone] = useState(false);
  return <>
    <div className="assistant-web-preview">
      <header className="assistant-preview-toolbar"><div><strong>Assistant · Option 2</strong><span>Actual app component · Replies require the backend. Voice uses your microphone.</span></div><nav aria-label="Preview size"><button aria-pressed={!phone} onClick={() => setPhone(false)}>Desktop</button><button aria-pressed={phone} onClick={() => setPhone(true)}>Phone</button></nav></header>
      <iframe className={`assistant-preview-frame${phone ? ' phone-frame' : ''}`} src="/assistant-frame.html" title="Actual Alfred app"/>
    </div>
  </>;
}
createRoot(document.getElementById('root')!).render(<AssistantAppPreview/>);
