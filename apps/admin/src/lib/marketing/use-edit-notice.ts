'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * What a page says around an edit form that is remounted on every new `updated_at` (#675, #976):
 * whether the form is dirty, whether a save was just made, and whether a remount threw away edits
 * nobody saved. Kept outside the form, so it survives the remount.
 */
export function useEditNotice(updatedAt: string) {
  const [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(false);
  const [discarded, setDiscarded] = useState(false);
  const seen = useRef(updatedAt);
  // `dirty` here is the form that was just replaced: the new one reports itself after this render.
  useEffect(() => {
    if (seen.current === updatedAt) return;
    seen.current = updatedAt;
    // A save leaves the form dirty until the page comes back with the new record: nothing is lost.
    if (dirty && !saved) setDiscarded(true);
  }, [updatedAt, dirty, saved]);
  return {
    dirty,
    saved: saved && !dirty,
    discarded,
    setDirty,
    /** Every edit: what was said about the last save or the last remount is over. */
    edited: () => {
      setSaved(false);
      setDiscarded(false);
    },
    setSaved,
  };
}

export const DISCARDED_MESSAGE =
  'This page was updated with newer saved values while you had unsaved changes. Those changes were dropped; make them again if you still need them.';
