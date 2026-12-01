import "./Attribution.css";

const LL2_URL = "https://thespacedevs.com/llapi";

/** Credit for the launch data, in the corner a map would keep for it. */
export function Attribution() {
  return (
    <a
      className="globe-attribution"
      href={LL2_URL}
      target="_blank"
      rel="noreferrer"
      aria-label="Data from Launch Library 2 by The Space Devs"
      title="Launch Library 2 by The Space Devs"
    >
      <img className="globe-attribution-logo" src="/ll2-logo.svg" alt="" />
      <span>Launch Library 2</span>
    </a>
  );
}
