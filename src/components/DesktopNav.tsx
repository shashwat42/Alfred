import { useAuth } from "../auth/authContext.ts";
import { useAccountProfile } from "../hooks/useAccountProfile.ts";
import { CalendarDays, House, AudioLines, NotebookPen, Settings2, SquareCheck } from "lucide-react";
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
    { view: "settings", label: "Settings", Icon: Settings2 },
  ] as const;
  return <nav className="desktop-app-nav" aria-label="Main navigation">
    <button type="button" className="desktop-app-brand" onClick={() => onNavigate("home")} aria-label="Alfred home"><img src={Logo} alt="" /><span>ALFRED</span></button>
    <div className="desktop-app-links">{items.map(({ view, label, Icon }) => {
      const selected = active === view || (view === "tasks" && active === "todo") || (view === "notes" && active === "mails");
      return <button type="button" key={view} onClick={() => onNavigate(view)} aria-label={label} aria-current={selected ? "page" : undefined}><Icon size={18} aria-hidden="true" /><span>{label}</span></button>;
    })}</div>
    <button type="button" className="desktop-profile" aria-label="Manage your account" onClick={() => onNavigate("settings")}>
      {profile.picture ? <img src={profile.picture} alt="" /> : <i aria-hidden="true">{profile.name[0]?.toUpperCase() || "G"}</i>}
      <span>{profile.name}</span><Settings2 size={17} aria-hidden="true" />
    </button>
  </nav>;
}
