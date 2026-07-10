import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";
import type { ResumeDocument } from "../../shared/types";

const KEY = ["resumes"];
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");

export function useResumes() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => (await api.get<ResumeDocument[]>("/api/resumes")).data,
  });
}

export function useGenerateGeneralResume() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      (await api.post<ResumeDocument>("/api/resumes/general/generate")).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useGenerateTailoredResume() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (listingId: string) =>
      (await api.post<ResumeDocument>(`/api/resumes/listings/${listingId}/generate`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useUpdateResume() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...body }: Partial<ResumeDocument> & { id: string }) =>
      (await api.patch<ResumeDocument>(`/api/resumes/${id}`, body)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function resumeDownloadUrl(id: string) {
  return `${API_BASE_URL}/api/resumes/${encodeURIComponent(id)}/download.pdf`;
}
