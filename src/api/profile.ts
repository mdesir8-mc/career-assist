import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";
import type { ExperienceBullet, Preferences, Skill } from "../../shared/types";

export interface Profile {
  id: string;
  name: string;
  headline?: string;
  summary?: string;
  skills: Skill[];
  bullets: ExperienceBullet[];
  preferences: Preferences | null;
}

const KEY = ["profile"];

export function useProfile() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => (await api.get<Profile>("/api/profile")).data,
  });
}

// Generic invalidating mutation — every profile edit refetches the whole profile,
// which is fine at single-user scale and keeps the UI trivially consistent.
function useProfileMutation<TVars>(fn: (vars: TVars) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export const useSaveIdentity = () =>
  useProfileMutation((body: Pick<Profile, "name" | "headline" | "summary">) =>
    api.put("/api/profile", body),
  );

export const useAddSkill = () =>
  useProfileMutation((body: Partial<Skill>) => api.post("/api/profile/skills", body));
export const useUpdateSkill = () =>
  useProfileMutation(({ id, ...body }: Partial<Skill> & { id: string }) =>
    api.patch(`/api/profile/skills/${id}`, body),
  );
export const useDeleteSkill = () =>
  useProfileMutation((id: string) => api.delete(`/api/profile/skills/${id}`));

export const useAddBullet = () =>
  useProfileMutation((body: Partial<ExperienceBullet>) => api.post("/api/profile/bullets", body));
export const useUpdateBullet = () =>
  useProfileMutation(({ id, ...body }: Partial<ExperienceBullet> & { id: string }) =>
    api.patch(`/api/profile/bullets/${id}`, body),
  );
export const useDeleteBullet = () =>
  useProfileMutation((id: string) => api.delete(`/api/profile/bullets/${id}`));

export const useSavePreferences = () =>
  useProfileMutation((body: Partial<Preferences>) => api.put("/api/profile/preferences", body));

export interface ProfileDraft {
  skills: Omit<Skill, "id">[];
  bullets: Omit<ExperienceBullet, "id">[];
}

export interface IntakeResult {
  skills: number;
  bullets: number;
}

// Parse free-text (resume paste, LinkedIn export, etc.) with Opus, then persist
// every skill + bullet in one batch. One invalidation at the end.
export function useIntake() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ text }: { text: string }): Promise<IntakeResult> => {
      const draft = (await api.post<ProfileDraft>("/api/profile/parse", { resumeText: text }))
        .data;
      await Promise.all([
        ...draft.skills.map((s) => api.post("/api/profile/skills", s)),
        ...draft.bullets.map((b) => api.post("/api/profile/bullets", b)),
      ]);
      return { skills: draft.skills.length, bullets: draft.bullets.length };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}
