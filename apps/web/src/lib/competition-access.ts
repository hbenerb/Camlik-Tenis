import type { Profile } from "./types";

export type CompetitionKind = "tournament" | "league" | "defilig";
export type CompetitionGrant = { kind: CompetitionKind; resource_id: string };
export type CompetitionAccess = { user_id: string; global_admin: boolean; grants: CompetitionGrant[] };
export function canManageCompetition(profile: Profile | null, access: CompetitionAccess | null, kind: CompetitionKind, id: string) {
  if (!profile) return false;
  if (profile.app_role === "admin" || profile.app_role === "super_admin") return true;
  return access?.user_id === profile.id && access.grants.some(grant => grant.kind === kind && grant.resource_id === id);
}
export function hasCompetitionAdminAccess(profile: Profile | null, access: CompetitionAccess | null) {
  return Boolean(profile && (profile.app_role === "admin" || profile.app_role === "super_admin" || (access?.user_id === profile.id && access.grants.length)));
}
