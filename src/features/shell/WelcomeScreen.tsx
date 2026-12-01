import "./WelcomeScreen.css";

interface WelcomeScreenProps {
  onDismiss: () => void;
}

/** Shown once, on a fresh install. */
export function WelcomeScreen({ onDismiss }: WelcomeScreenProps) {
  return (
    <div
      className="welcome-screen"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
    >
      <div className="welcome-card">
        <img className="welcome-mark" src="/brand-mark.svg" alt="" />
        <h1 id="welcome-title" className="welcome-title">
          Every rocket launch since 1957, and the ones still to come, on one
          globe.
        </h1>
        <p className="welcome-note">
          Data is a local copy, synced from Launch Library 2.
        </p>
        <button type="button" className="welcome-cta" onClick={onDismiss}>
          Show the globe
        </button>
      </div>
    </div>
  );
}
