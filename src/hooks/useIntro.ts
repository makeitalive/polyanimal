import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { introHideKey, introSeenKey, readStore, writeStore } from '@/lib/introStorage';

// The "How coins and rewards work" modal appears once each time someone signs in. It is remembered
// in sessionStorage (this sign-in only; useAuth forgets it on sign-out and when switching accounts),
// and a player can opt out for good with "Don't show this when I sign in" (localStorage).

export function useIntroModal() {
  const { session } = useAuth();
  const uid = session?.userId ?? null;
  const [open, setOpen] = useState(false);
  const [dontShow, setDontShowState] = useState(false);
  // `close` is passed to the Modal, whose focus handling restarts whenever it changes, so keep it stable.
  const dontShowRef = useRef(false);
  const setDontShow = useCallback((v: boolean) => { dontShowRef.current = v; setDontShowState(v); }, []);

  useEffect(() => {
    if (!uid) return;
    if (readStore(localStorage, introHideKey(uid)) === '1') return;
    if (readStore(sessionStorage, introSeenKey(uid)) === '1') return;
    writeStore(sessionStorage, introSeenKey(uid), '1');
    setOpen(true);
  }, [uid]);

  const show = useCallback(() => {
    setDontShow(!!uid && readStore(localStorage, introHideKey(uid)) === '1');
    setOpen(true);
  }, [uid, setDontShow]);

  const close = useCallback(() => {
    if (uid) writeStore(localStorage, introHideKey(uid), dontShowRef.current ? '1' : null);
    setOpen(false);
  }, [uid]);

  return { open, show, close, dontShow, setDontShow };
}
