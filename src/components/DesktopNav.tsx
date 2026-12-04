import { useAuth } from "../auth/authContext.ts";
import { useAccountProfile } from "../hooks/useAccountProfile.ts";
import { CalendarDays, House, AudioLines, NotebookPen, Settings, SquareCheck } from "lucide-react";
import Logo from "../assets/Alfred_Logo.svg";
import type { DashboardView } from "../types/dashboard.ts";

export type DesktopDestination = DashboardView | "assistant";

export function DesktopNav({ active, onNavigate }: { active: DesktopDestination; onNavigate: (view: DesktopDestination) => void }) {
  const { session } = useAuth();
  const profile = useAccountProfile(session);
  const items = [
    { view: "home", label: "Today", Icon: House },
    { view: "schedule", label: "Schedule", Icon: CalendarDays },
    { view: "tasks", label: "Tasks", Icon: SquareCheck },
    { view: "notes", label: "Notes", Icon: NotebookPen },
    { view: "assistant", label: "Assistant", Icon: AudioLines },
  ] as const;
  return <nav className="desktop-app-nav" aria-label="Main navigation">
    <button type="button" className="desktop-app-brand" onClick={() => onNavigate("home")} aria-label="Alfred home"><img src={Logo} alt="" /><span>ALFRED</span></button>
    <div className="desktop-app-links">{items.map(({ view, label, Icon }) => {
      const selected = active === view || (view === "tasks" && active === "todo") || (view === "notes" && active === "mails");
      return <button type="button" key={view} onClick={() => onNavigate(view)} aria-label={label} aria-current={selected ? "page" : undefined}><Icon size={18} aria-hidden="true" /><span>{label}</span></button>;
    })}</div>
    <div className="desktop-profile">
      {profile.picture ? <img src={profile.picture} alt="" /> : <i aria-hidden="true">{profile.name[0]?.toUpperCase() || "G"}</i>}
      <span title={profile.name}>{profile.name}</span>
      <button type="button" className="desktop-settings-button" aria-label="Settings" title="Settings" aria-current={active === "settings" ? "page" : undefined} onClick={() => onNavigate("settings")}><Settings size={21} aria-hidden="true" /></button>
    </div>
  </nav>;
}
