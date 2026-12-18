import { createRoot } from 'react-dom/client';
import '../index.css';
import App from '../App.tsx';
import { AuthContext } from '../auth/authContext.ts';
import { getSession } from '../auth/auth.ts';
import { NotificationHost } from '../components/reliability/Notifications.tsx';
import '../components/reliability/reliability.css';

const previewAuth = { session: getSession(), loading: false, requiresAccountChoice: false, error: null, retry() {}, async continueAsGuest() {}, loginWithGoogle() {}, logout() {} };
export function AssistantPreviewFrame() {
  return <AuthContext.Provider value={previewAuth}><NotificationHost/><App/></AuthContext.Provider>;
}
createRoot(document.getElementById('root')!).render(<AssistantPreviewFrame/>);
