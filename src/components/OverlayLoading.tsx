import { getSavedOverlayMode } from "../lib/overlayMode.ts";
import "./overlayLoading.css";

export function OverlayLoading({ platform = "desktop" }: { platform?: "desktop" | "android" }) {
  const voice = getSavedOverlayMode() === "voice";
  return <div className={`overlay-loading is-${platform}`} role="status" aria-label="Getting Alfred ready" aria-busy="true">
    <div className={`overlay-loading-dock${voice ? " is-voice" : ""}`} data-overlay-content>
      {platform === "desktop" && <span className="overlay-skeleton overlay-skeleton-circle" aria-hidden="true" />}
      <div className="overlay-skeleton overlay-skeleton-pill" aria-hidden="true">
        {voice && <span className="overlay-skeleton-logo" />}
        <span className="overlay-skeleton-line" />
        <span className="overlay-skeleton-icon" />
      </div>
      <span className="overlay-skeleton overlay-skeleton-circle" aria-hidden="true" />
    </div>
  </div>;
}
