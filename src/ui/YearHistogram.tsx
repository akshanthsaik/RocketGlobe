import {
  peakLaunchYearCount,
  type YearBucket,
} from "../domain/launches/history";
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
 * Launches per year as bars from a shared baseline. Years that flew get a
 * minimum height, so "one launch" never renders the same as "none".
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
