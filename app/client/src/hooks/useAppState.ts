import { useQuery } from "@tanstack/react-query";
import { api } from "../utils/api";

export function useAppState() {
  return useQuery({
    queryKey: ["app-state"],
    queryFn: api.state,
    staleTime: 10_000
  });
}
