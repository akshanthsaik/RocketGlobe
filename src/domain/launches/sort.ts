import type { Launch } from "../../api/types";

/** Undated launches sort as the epoch. */
const netTime = (launch: Launch) => new Date(launch.net || 0).getTime();

export const byNetAsc = (a: Launch, b: Launch) => netTime(a) - netTime(b);
export const byNetDesc = (a: Launch, b: Launch) => netTime(b) - netTime(a);
