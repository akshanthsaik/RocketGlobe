const MAX_FETCH_ATTEMPTS = 8;
const RETRY_DELAY_MS = 1000;

/**
 * Transport failures only: the window can be up before the locally spawned
 * backend is listening. An HTTP 4xx is a real answer and is not retried.
 */
function isRetriableFetchError(error: unknown): boolean {
  const message = (error as Error)?.message?.toLowerCase() || "";
  return (
    message.includes("failed to fetch") ||
    message.includes("networkerror") ||
    message.includes("econnrefused") ||
    message.includes("api error 502") ||
    message.includes("api error 503")
  );
}

async function withRetry<T>(operation: () => Promise<T>): Promise<T> {
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= MAX_FETCH_ATTEMPTS; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isRetriableFetchError(error) || attempt === MAX_FETCH_ATTEMPTS) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
    }
  }

  throw lastError;
}

/**
 * Reads a collection until a short page arrives, reporting progress per page.
 * Relies on every collection endpoint sorting by a total order, otherwise
 * OFFSET/LIMIT paging can repeat or skip rows.
 */
export async function fetchAllPages<T>(
  fetchPage: (skip: number, limit: number) => Promise<T[]>,
  pageSize: number,
  onPage?: (soFar: T[]) => void,
): Promise<T[]> {
  const all: T[] = [];

  for (let skip = 0; ; skip += pageSize) {
    const page = await withRetry(() => fetchPage(skip, pageSize));
    if (page.length > 0) {
      all.push(...page);
      onPage?.(all);
    }
    if (page.length < pageSize) break;
  }

  return all;
}
