import { getJson } from "./http";
import type { Agency, Launch, Pad, Rocket } from "./types";

export interface PageParams {
  skip: number;
  limit: number;
}

function getPage<T>(collection: string, { skip, limit }: PageParams) {
  const query = new URLSearchParams({
    skip: String(skip),
    limit: String(limit),
  });
  return getJson<T[]>(`/${collection}/?${query}`);
}

export const api = {
  getLaunches: (page: PageParams) => getPage<Launch>("launches", page),
  getPads: (page: PageParams) => getPage<Pad>("pads", page),
  getAgencies: (page: PageParams) => getPage<Agency>("agencies", page),
  getRockets: (page: PageParams) => getPage<Rocket>("rockets", page),
};
