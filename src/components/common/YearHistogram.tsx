// src/components/common/YearHistogram.tsx
import { peakLaunchYearCount, type YearBucket } from "../../store/launchStore";
import "./YearHistogram.css";

/** Floor for a year that flew, as a percentage of the tallest year. */
const MIN_BAR_PERCENT = 8;

interface YearHistogramProps {
  /** Launches per year, gap years included. See getLaunchYearHistogram. */
  buckets: YearBucket[];
  /**
   * Fill for a year that had launches. A function so the Timeline can shade the
   * years already scrubbed past differently from the ones ahead; the pad inset
   * returns its activity-tier colour for every bar.
   */
  fillFor: (bucket: YearBucket) => string;
  /** Sizing hook - each caller's stylesheet sets the height it wants. */
  className?: string;
}

/**
 * Launches per year as bars growing from a shared baseline, used by the
 * Timeline's scrubber chart and the pad inset.
 *
 * A single-launch year is a fraction of a percent of a 354-launch peak, so
 * proportional height alone would render it as nothing and make "one launch"
 * and "no launches" identical. Years that flew get a floor they cannot fall
 * below; an empty year is a hairline.
 */
export function YearHistogram({
  buckets,
  fillFor,
  className,
}: YearHistogramProps) {
  const peak = peakLaunchYearCount(buckets);

  return (
    <div
      className={`year-histogram${className ? ` ${className}` : ""}`}
      aria-hidden="true"
    >
      {buckets.map((bucket) => (
        <div
          key={bucket.year}
          className="year-histogram-bar"
          style={
            bucket.count === 0
              ? { height: "1px" }
              : {
                  height: `${Math.max((bucket.count / peak) * 100, MIN_BAR_PERCENT)}%`,
                  background: fillFor(bucket),
                }
          }
          title={`${bucket.year}: ${bucket.count} launches`}
        />
      ))}
    </div>
  );
}
