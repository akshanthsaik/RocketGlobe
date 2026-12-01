let resolveSettled: () => void = () => {};
const settled = new Promise<void>((resolve) => {
  resolveSettled = resolve;
});

// Dev builds never check for updates, so nothing should wait on one.
if (import.meta.env.DEV) resolveSettled();

/**
 * Resolves once the startup update check can no longer lead to an install: no update, a failed
 * check, or "Later". Stays pending after "Install now", since the app is about to restart.
 */
export function whenUpdateCheckSettled(): Promise<void> {
  return settled;
}

export function settleUpdateCheck(): void {
  resolveSettled();
}
