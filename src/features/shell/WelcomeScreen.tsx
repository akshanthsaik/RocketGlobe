import { useAppStore } from "../../store";
import "./WelcomeScreen.css";

interface WelcomeScreenProps {
  onDismiss: () => void;
}

const FEATURES: { title: string; text: string }[] = [
  {
    title: "Globe view",
    text: "Pads and agencies plotted on a flat, schematic globe, colored by launch activity.",
  },
  {
    title: "Launches, pads, rockets, agencies",
    text: "Browse and filter every entity in the local database.",
  },
  {
    title: "Search",
    text: "Press Ctrl K to find any launch, pad, rocket or agency.",
  },
  {
    title: "Timeline",
    text: "Scrub or auto-play through launch history, camera following along.",
  },
  {
    title: "Background sync",
    text: "Pulls new launches from Launch Library 2 in the background.",
  },
];

/** Shown once, on a fresh install. Mirrors the README's "What it does". */
export function WelcomeScreen({ onDismiss }: WelcomeScreenProps) {
  const launches = useAppStore((s) => s.launches.length);
  const pads = useAppStore((s) => s.pads.length);
  const agencies = useAppStore((s) => s.agencies.length);

  const stats = [
    { value: launches, label: "launches" },
    { value: pads, label: "launch pads" },
    { value: agencies, label: "agencies" },
  ];

  return (
    <div
      className="welcome-screen"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-title"
    >
      <div className="welcome-card">
        <img className="welcome-mark" src="/brand-mark.svg" alt="" />

        <div className="welcome-rule" />
        <div className="welcome-kicker">Welcome</div>
        <h1 id="welcome-title" className="welcome-title">
          Every rocket launch since 1957, on one globe.
        </h1>

        {/* Filled in as the data loads behind this screen; hidden until then. */}
        {launches > 0 && (
          <dl className="welcome-stats">
            {stats.map((stat) => (
              <div key={stat.label} className="welcome-stat">
                <dt className="welcome-stat-label">{stat.label}</dt>
                <dd className="welcome-stat-value">
                  {stat.value.toLocaleString()}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <p className="welcome-intro">
          Reads a local copy of Launch Library 2. Syncing needs an internet
          connection; everything else works offline, no account, no cloud
          service.
        </p>

        <ul className="welcome-features">
          {FEATURES.map((feature) => (
            <li key={feature.title} className="welcome-feature">
              <div className="welcome-feature-title">{feature.title}</div>
              <div className="welcome-feature-text">{feature.text}</div>
            </li>
          ))}
        </ul>

        <button
          type="button"
          className="welcome-cta"
          onClick={onDismiss}
          autoFocus
        >
          Get started
        </button>
      </div>
    </div>
  );
}
