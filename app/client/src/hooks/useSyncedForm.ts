import { useEffect, useState, useSyncExternalStore } from "react";
import { SaveSession } from "../utils/saveSession";

export function useSyncedForm<T>({ value, version, save, enabled, isValid = () => true, delay = 1000, onSaved }: {
  value: T;
  version: number;
  save: (value: T, version: number, keepalive: boolean) => Promise<number>;
  enabled: boolean;
  isValid?: (value: T) => boolean;
  delay?: number;
  onSaved: () => void;
}) {
  const [session] = useState(() => new SaveSession(value, version, save));
  session.save = save;
  session.onSaved = onSaved;
  session.canSave = (current) => enabled && isValid(current);
  const state = useSyncExternalStore(session.subscribe, session.snapshot);
  const valid = isValid(state.value);
  const remoteKey = JSON.stringify(value);
  useEffect(() => { session.acceptRemote(value, version); }, [session, remoteKey, version]);

  useEffect(() => {
    if (!enabled || !valid || !state.dirty || state.status === "saving" || state.status === "conflict") return;
    const timer = window.setTimeout(() => { void session.flush().catch(() => undefined); }, state.status === "error" ? 5000 : delay);
    return () => window.clearTimeout(timer);
  }, [session, enabled, valid, state.dirty, state.value, state.status, delay]);

  useEffect(() => {
    const flush = () => {
      if (enabled && isValid(session.snapshot().value)) void session.flush(true).catch(() => undefined);
    };
    const hide = () => { if (document.visibilityState === "hidden") flush(); };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!session.snapshot().dirty) return;
      flush();
      event.preventDefault();
      event.returnValue = "";
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      flush();
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [session, enabled, valid]);

  return { ...state, session, setValue: session.setValue, flush: session.flush, saving: state.status === "saving" };
}
