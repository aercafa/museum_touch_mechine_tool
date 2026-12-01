import { useQuery } from "@tanstack/react-query";
import { api } from "../utils/api";
import { useLiveUpdates } from "./useLiveUpdates";

export function useAppState() {
  useLiveUpdates("app-state");
  return useQuery({
    queryKey: ["app-state"],
    queryFn: api.state,
    staleTime: 1000,
    refetchInterval: 3000,
    refetchOnWindowFocus: true,
    retry: 0,
    networkMode: "always"
  });
}
