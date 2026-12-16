import { StructuredDialog } from "../dialogs/StructuredDialog.tsx";
import { Trash2 } from "lucide-react";
import { useContext, type ReactNode } from "react";
import { AppStateContext } from "./appStateContext";
import Logo from "../../assets/Alfred_Logo.svg";
import { ErrorNotice } from "./Notifications";
import "./loader.css";

export function BowMark({ animated = true }: { animated?: boolean }) {
  return <span className={`alfred-bow-loader${animated ? "" : " is-static"}`} aria-hidden="true">
      <span className="alfred-bow-shape">
        <i className="alfred-bow-fold left-upper" /><i className="alfred-bow-fold left-lower" />
        <i className="alfred-bow-fold right-upper" /><i className="alfred-bow-fold right-lower" />
      </span>
      <span className="alfred-bow-knot" />
    </span>;
}

export function Loader({ label = "Loading Alfred…", overlay = false, fullscreen = false }: { label?: string; overlay?: boolean; fullscreen?: boolean }) {
  return <div className={`alfred-loader${overlay ? " alfred-loader-overlay" : ""}${fullscreen ? " alfred-loader-fullscreen" : ""}`} role="status" aria-label={label}>
    <BowMark />
  </div>;
}

export function StateCard({ title, children, action, onAction, error = false }: { title: string; children?: ReactNode; action?: string; onAction?: () => void; error?: boolean }) {
  if (error) return <ErrorNotice title={title} message={typeof children === "string" ? children : title} retry={onAction} />;
  return <section className="alfred-state" role="status"><img src={Logo} width="46" height="46" alt="" /><h2>{title}</h2><div>{children}</div>{action && <button type="button" onClick={onAction}>{action}</button>}</section>;
}
export function EmptyState({ section = "dashboard", showArt = false }: { section?: string; showArt?: boolean }) {
  return <div className={`workspace-empty-state${showArt ? "" : " is-text-only"}`} role="status">{showArt && <span className="empty-text-art" aria-hidden="true">{section === "tasks" ? "( •ᴗ• )" : "( ˘ᴗ˘ )"}</span>}<p>{section === "dashboard" ? "Your dashboard is clear" : `No ${section} yet`}</p></div>;
}
export function NotFound({ goHome = () => { window.location.href = "/"; } }: { goHome?: () => void }) {
  return <StateCard title="404 · A little off course" action="Return to Alfred" onAction={goHome}>This page could not be found.</StateCard>;
}
export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return <ErrorNotice message={message} retry={retry} />;
}
export function Modal({ title, children, onClose, destructive = false }: { title: string; children: ReactNode; onClose: () => void; destructive?: boolean }) {
  const selectedState = useContext(AppStateContext)?.selected;
  if (selectedState) return null;
  return <StructuredDialog title={title} onClose={onClose} symbol={destructive ? <Trash2 size={20} aria-hidden="true" /> : undefined}>{children}</StructuredDialog>;
}
