import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

export function useLiveUpdates(queryKey: string) {
  const client = useQueryClient();
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    let lastRevision = "";
    const source = new EventSource("/api/presentation/events");
    source.onmessage = (event) => {
      try {
        const next = JSON.parse(event.data).revision as string;
        setConnected(true);
        if (next !== lastRevision) { lastRevision = next; void client.invalidateQueries({ queryKey: [queryKey] }); }
      } catch { /* Ignore malformed notifications; polling remains available. */ }
    };
    source.onerror = () => { setConnected(false); };
    return () => source.close();
  }, [client, queryKey]);
  return connected;
}
