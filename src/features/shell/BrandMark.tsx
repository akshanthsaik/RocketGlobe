/** The app icon's rocket and flame (src-tauri/icons/source.svg), cropped to the rocket. */
export function BrandMark() {
  return (
    <svg
      className="brand-mark"
      viewBox="340 140 344 790"
      aria-hidden="true"
      focusable="false"
    >
      <polygon className="brand-mark-flame" points="460,760 564,760 512,920" />
      <polygon
        className="brand-mark-flame-core"
        points="486,760 538,760 512,860"
      />
      <g className="brand-mark-body">
        <polygon points="512,150 440,380 584,380" />
        <rect x="440" y="380" width="144" height="310" />
        <polygon points="440,560 440,690 350,760" />
        <polygon points="584,560 584,690 674,760" />
      </g>
      <circle className="brand-mark-window" cx="512" cy="470" r="38" />
    </svg>
  );
}
