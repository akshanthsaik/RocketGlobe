import { getJson } from "./http";
import type { Agency, Launch, Pad, Rocket } from "./types";

function getPage<T>(collection: string, skip: number, limit: number) {
  const query = new URLSearchParams({
    skip: String(skip),
    limit: String(limit),
  });
  return getJson<T[]>(`/${collection}/?${query}`);
}

export const api = {
  getLaunches: (skip: number, limit: number) =>
    getPage<Launch>("launches", skip, limit),
  getPads: (skip: number, limit: number) => getPage<Pad>("pads", skip, limit),
  getAgencies: (skip: number, limit: number) =>
    getPage<Agency>("agencies", skip, limit),
  getRockets: (skip: number, limit: number) =>
    getPage<Rocket>("rockets", skip, limit),
};
