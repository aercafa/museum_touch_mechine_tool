import { del, get, set } from "idb-keyval";
import { useEffect, useRef, useState } from "react";

export function useDraft<T>(key: string, value: T, enabled = true) {
  const [hasRestorableDraft, setHasRestorableDraft] = useState(false);
  const readyRef = useRef(false);

  useEffect(() => {
    readyRef.current = false;
    get<T>(key).then((draft) => {
      setHasRestorableDraft(Boolean(draft));
      readyRef.current = true;
    });
  }, [key]);

  useEffect(() => {
    if (!enabled || !readyRef.current) return;
    const timer = window.setTimeout(() => {
      set(key, value).catch(console.error);
    }, 800);
    return () => window.clearTimeout(timer);
  }, [enabled, key, value]);

  useEffect(() => {
    if (!enabled) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [enabled]);

  return {
    hasRestorableDraft,
    restoreDraft: () => get<T>(key),
    clearDraft: () => del(key).then(() => setHasRestorableDraft(false))
  };
}
