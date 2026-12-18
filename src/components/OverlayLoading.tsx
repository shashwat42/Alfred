import { getSavedOverlayMode } from "../lib/overlayMode.ts";
import "./overlayLoading.css";

export function OverlayLoading({ platform = "desktop" }: { platform?: "desktop" | "android" }) {
  const voice = getSavedOverlayMode() === "voice";
  return <div className={`overlay-loading is-${platform}`} role="status" aria-label="Getting Alfred ready" aria-busy="true">
    <div className={`overlay-loading-dock${voice ? " is-voice" : ""}`} data-overlay-content aria-hidden="true">
      <span className="overlay-skeleton overlay-skeleton-logo" />
      <div className="overlay-skeleton overlay-skeleton-pill"><span className="overlay-skeleton-line" /></div>
      <span className="overlay-skeleton overlay-skeleton-circle" />
      <span className="overlay-skeleton overlay-skeleton-circle" />
    </div>
  </div>;
}
