import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";
import type { Action, ActionType, Listing, Match } from "../../shared/types";

export type MatchWithListing = Match & {
  id: string;
  listing: Listing;
};

export type ActionWithListing = Action & {
  createdAt: string;
  listing: Listing;
};

export function useListings() {
  return useQuery({
    queryKey: ["listings"],
    queryFn: async () => (await api.get<Listing[]>("/api/listings")).data,
  });
}

export function useMatches() {
  return useQuery({
    queryKey: ["matches"],
    queryFn: async () => (await api.get<MatchWithListing[]>("/api/matches")).data,
  });
}

export function useActions() {
  return useQuery({
    queryKey: ["actions"],
    queryFn: async () => (await api.get<ActionWithListing[]>("/api/actions")).data,
  });
}

export function useGenerateAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ listingId, type }: { listingId: string; type: ActionType }) =>
      (await api.post<Action>(`/api/actions/${listingId}/generate`, { type })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["actions"] }),
  });
}
