export type CatalogKind = "league" | "defilig";
export type Audience = "admins" | "trainers" | "all";

export type CompetitionRecord = {
  id: string;
  kind: CatalogKind;
  name: string;
  is_active: boolean;
  audience: Audience;
  can_manage: boolean;
  revision: number;
  player_count: number;
  season_start: string | null;
  join_deadline: string | null;
};
