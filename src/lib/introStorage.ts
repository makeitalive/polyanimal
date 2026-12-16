// Where the "How coins and rewards work" intro remembers what it has shown (see src/hooks/useIntro.ts).

export const INTRO_SEEN_PREFIX = 'paw-intro-seen:';
export const introSeenKey = (uid: string) => `${INTRO_SEEN_PREFIX}${uid}`;
export const introHideKey = (uid: string) => `paw-intro-hide:${uid}`;

export const readStore = (store: Storage, key: string): string | null => { try { return store.getItem(key); } catch { return null; } };
export const writeStore = (store: Storage, key: string, value: string | null) => {
  try { if (value == null) store.removeItem(key); else store.setItem(key, value); } catch { /* storage blocked: the modal just shows each visit */ }
};

/** Forget that the intro was shown, so it appears again at the next sign-in. */
export function resetIntroSeen() {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k?.startsWith(INTRO_SEEN_PREFIX)) sessionStorage.removeItem(k);
    }
  } catch { /* nothing to reset */ }
}
