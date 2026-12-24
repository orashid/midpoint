import { migrateLocalData } from '../api/userData';
import type { ApiError } from '../api/client';
import * as cache from './cache';

/**
 * Moves data saved as a guest into the account that just signed in. Must finish
 * before any screen loads account data, because loading overwrites local storage.
 * Throws if the upload may succeed on retry, so the caller can keep the guest data.
 */
export async function migrateGuestData(): Promise<void> {
  const [spots, people, searches, preferences, myInfo] = await Promise.all([
    cache.getOurSpots(),
    cache.getSavedPeople(),
    cache.getRecentSearches(),
    cache.getPreferences(),
    cache.getMyInfo(),
  ]);
  const hasData =
    spots.length > 0 || people.length > 0 || searches.length > 0 || !!preferences || !!myInfo;
  if (!hasData) return;

  try {
    await migrateLocalData({
      spots: spots.length > 0 ? spots : undefined,
      people: people.length > 0 ? people : undefined,
      searches: searches.length > 0 ? searches : undefined,
      preferences: preferences || undefined,
      myInfo: myInfo || undefined,
    });
  } catch (err) {
    // A rejected payload will never succeed; don't lock the user out over it.
    if ((err as ApiError).code !== 'BAD_REQUEST') throw err;
    console.warn('[migration] Server rejected guest data');
  }
  await cache.clearAll();
}
