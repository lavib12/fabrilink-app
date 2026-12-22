import type * as Updates from "expo-updates";

type UpdatesApi = Pick<typeof Updates, "checkForUpdateAsync" | "fetchUpdateAsync" | "reloadAsync">;

/** How long opening the app may wait to hear whether there is a new version. */
export const CHECK_LIMIT_MS = 4000;
/** How long it may then wait for the download. */
export const DOWNLOAD_LIMIT_MS = 20000;

const LATE = Symbol("late");

function within<T>(work: Promise<T>, ms: number): Promise<T | typeof LATE> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<typeof LATE>((resolve) => {
    timer = setTimeout(() => resolve(LATE), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** Downloads a new version if there is one. It is used the next time the app starts. */
export async function downloadUpdate(updates: UpdatesApi): Promise<boolean> {
  const { isAvailable } = await updates.checkForUpdateAsync();
  if (!isAvailable) return false;
  await updates.fetchUpdateAsync();
  return true;
}

/**
 * Runs while the app is opening, before the user has started anything: installs a new
 * version and reloads into it, so nobody has to close and reopen the app. On a slow or
 * missing connection it gives up and lets the app open; a download that finishes later
 * is used at the next start.
 */
export async function updateAtStartup(updates: UpdatesApi, onInstalling: () => void): Promise<void> {
  try {
    const found = await within(updates.checkForUpdateAsync(), CHECK_LIMIT_MS);
    if (found === LATE || !found.isAvailable) return;
    onInstalling();
    const fetched = await within(updates.fetchUpdateAsync(), DOWNLOAD_LIMIT_MS);
    if (fetched === LATE) return;
    await updates.reloadAsync();
  } catch {
    // Offline or the update server is unreachable: open the version we have.
  }
}
