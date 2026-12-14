"use client";

import type { User } from "@supabase/supabase-js";
import Image from "next/image";
import {
  addDays,
  addMinutes,
  addMonths,
  addWeeks,
  format,
  isSameDay,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import {
  Bell,
  CalendarDays,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Eye,
  Info,
  FileSpreadsheet,
  LogOut,
  MessageSquare,
  Moon,
  Pencil,
  RefreshCw,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  User as UserIcon,
  Users,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, FormEvent, ReactNode } from "react";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { loadAllPages } from "@/lib/paginated-query";
import {
  findCourtConflict,
  reservationWriteErrorMessage,
  timeRangesOverlap,
  tournamentOccupancyChanged,
} from "@/lib/court-schedule";
import {
  canCreateReservationAt,
  canTrainerEditOwnReservation,
  canTrainerEditReservation,
  canTrainerManageLessonReservation,
  earliestCalendarDate,
  registeredTrainer,
} from "@/lib/reservation-permissions";
import { downloadReportWorkbook } from "@/lib/report-workbook";
import type {
  ReportWorkbookEntry,
  ReportWorkbookRange,
} from "@/lib/report-workbook";
import {
  DEFAULT_TOURNAMENT_COLOR,
  getTournamentTextColor,
  TournamentAdminPanel,
  TournamentDetailPanel,
} from "@/components/tournament-panel";
import type { TournamentDraft } from "@/components/tournament-panel";
import {
  addSlotDuration,
  buildLocalDateTime,
  buildMonthDays,
  buildTimeSlots,
  dateInputValue,
  findReservationAtSlot,
  formatDateTitle,
  formatTime,
  getRangeForView,
  isCurrentMonth,
  isReservationInRange,
  normalizeTime,
  parseDateInput,
} from "@/lib/time";
import {
  emptyTournamentScoreSetForm,
  isRegularSetTiebreakScore,
  setsNeededToWin,
  tournamentScoreSetFormsForResult,
  tournamentSetType,
  type TournamentScoreSetFormState,
  validateTournamentScore,
} from "@/lib/tournament-scoring";
import type {
  AppRole,
  AppNotification,
  AppNotificationDelivery,
  CalendarView,
  ClubSettings,
  Court,
  NotificationScheduleType,
  Profile,
  Reservation,
  ReservationStatus,
  SkillLevel,
  Tournament,
  TournamentCategory,
  TournamentCourt,
  TournamentEntry,
  TournamentEntryPlayer,
  TournamentGroup,
  TournamentMatch,
  TournamentMatchPhase,
  TournamentParticipant,
  TournamentPlayer,
  TournamentScoreSet,
  TournamentWithDetails,
} from "@/lib/types";
import { TournamentRoundFields } from "@/components/tournament-round-fields";
import { TOURNAMENT_ROUND_LABELS } from "@/lib/tournament-finals";
import { inferTournamentRoundSelection, validateTournamentRoundSelection } from "@/lib/tournament-round-selection";
import { CompetitionAdminAccess, ScopedCompetitionDashboard } from "@/components/competition-admin-access";
import { canManageCompetition, hasCompetitionAdminAccess, type CompetitionAccess } from "@/lib/competition-access";
import { DefiligPanel } from "@/components/defilig-panel";
import { DEFILIG_COLOR } from "@/lib/defilig";
import { LeagueAdminPanel } from "@/components/league-admin-panel";
import { LeaguePanel } from "@/components/league-panel";
import { LeaguePodiumIcon } from "@/components/league-podium-icon";
import { LEAGUE_COLOR, LEAGUE_DRAFT_ID, prepareLeagueCategories } from "@/lib/league-draft";
import type { LeagueCategoryDraft, LeagueDraft } from "@/lib/league-draft";

type AppTab =
  | "calendar"
  | "tournaments"
  | "league"
  | "defilig"
  | "reservations"
  | "messages"
  | "profile"
  | "admin";
type OAuthProvider = "google";
type ThemeMode = "light" | "dark";
type DayAvailability = "past" | "bookable" | "future";
type MatchType = "singles" | "doubles" | "lesson" | "tournament";
type MatchReservationType = "singles" | "doubles";
type AdminTab = "settings" | "members" | "reports" | "tournaments" | "league" | "defilig" | "permissions";
type AdminReportRange = ReportWorkbookRange;
type AdminReportSortField =
  | "date"
  | "weekday"
  | "time"
  | "member"
  | "court"
  | "type";
type SortDirection = "asc" | "desc";
type AdminReportDetailRow = {
  court: string;
  createdBy: string;
  date: string;
  email: string;
  info: string;
  memberName: string;
  sortDate: number;
  sortTime: number;
  sortWeekday: number;
  time: string;
  type: string;
  weekday: string;
};
type AdminReportSummaryRow = {
  doubles: number;
  email: string;
  hours: number;
  lessons: number;
  memberName: string;
  other: number;
  singles: number;
  total: number;
};
type MatchPlayerKey =
  | "team1_player1_name"
  | "team1_player2_name"
  | "team2_player1_name"
  | "team2_player2_name";
type ReservationMatchNote = {
  kind: "match";
  version: 1;
  match_type: MatchReservationType;
  team1_player1_name: string | null;
  team1_player2_name: string | null;
  team2_player1_name: string | null;
  team2_player2_name: string | null;
};
type ReservationLessonNote = {
  kind: "lesson";
  version: 1;
  trainer_name: string | null;
  student_name: string | null;
};
type ReservationFormState = {
  trainer_id: string;
  court_id: string;
  custom_info: string;
  date: string;
  is_custom: boolean;
  is_lesson: boolean;
  match_type: MatchType;
  start_time: string;
  student_name: string;
  team1_player1_name: string;
  team1_player2_name: string;
  team2_player1_name: string;
  team2_player2_name: string;
  tournament_category_id: string;
  tournament_group_id: string;
  tournament_phase?: TournamentMatchPhase;
  tournament_bracket_match_id?: string;
  tournament_id: string;
  user_id: string;
};
type ReservationEditFormState = ReservationFormState & {
  status: ReservationStatus;
};
type TournamentMatchEditFormState = {
  category_id: string;
  court_id: string;
  date: string;
  group_id: string;
  phase: TournamentMatchPhase;
  bracket_match_id: string;
  player1_name: string;
  player2_name: string;
  start_time: string;
  status: TournamentMatch["status"];
  score_entered: boolean;
  is_walkover: boolean;
  is_retired: boolean;
  winner_entry_id: string;
  score_sets: TournamentScoreSetFormState[];
};
type CalendarTournamentMatch = TournamentMatch & {
  tournament_category_name: string;
  tournament_color: string;
  tournament_group_name: string | null;
  tournament_name: string;
};
type NotificationIntervalUnit = "minutes" | "hours" | "days";
type AdminNotificationDraft = {
  id: string | null;
  interval_count: number;
  interval_unit: NotificationIntervalUnit;
  message: string;
  schedule_type: NotificationScheduleType;
  starts_date: string;
  starts_time: string;
  expires_date: string;
  expires_time: string;
  target_user_id: string;
};
type AdminNotificationPayload = {
  id?: string;
  interval_minutes: number | null;
  expires_at: string | null;
  message: string;
  schedule_type: NotificationScheduleType;
  starts_at: string;
  target_user_id: string | null;
};
type NotificationPermissionState = NotificationPermission | "unsupported";
type NotificationToast = {
  id: string;
  message: string;
  occurrence_at: string;
};
type GuestReservationRow = Pick<
  Reservation,
  | "id"
  | "court_id"
  | "starts_at"
  | "ends_at"
  | "status"
  | "created_at"
  | "updated_at"
>;

const defaultSettings: ClubSettings = {
  id: 1,
  timezone: "Europe/Istanbul",
  opening_time: "08:00",
  closing_time: "22:00",
  reservation_slot_minutes: 60,
  max_active_reservations: 2,
  default_booking_days_ahead: 1,
  club_member_booking_days_ahead: 2,
  cancellation_deadline_hours: 6,
  updated_at: new Date().toISOString(),
};

const clubTimeOptions = Array.from({ length: 97 }, (_, index) => {
  const totalMinutes = index * 15;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
});
const openingTimeOptions = clubTimeOptions.slice(0, -1);
const closingTimeOptions = clubTimeOptions.slice(1);

function buildTournamentStartTimeSlots(settings: ClubSettings) {
  const baseDate = "2026-01-01";
  const closingTime = buildLocalDateTime(baseDate, settings.closing_time);
  const slots: string[] = [];
  let cursor = buildLocalDateTime(baseDate, settings.opening_time);

  while (cursor < closingTime) {
    slots.push(formatTime(cursor));
    cursor = addMinutes(cursor, 30);
  }

  return slots;
}

function clockTimeToMinutes(value: string) {
  const [hours, minutes] = normalizeTime(value).split(":").map(Number);
  return hours * 60 + minutes;
}

const roleLabels: Record<AppRole, string> = {
  user: "Kullanıcı",
  admin: "Admin",
  super_admin: "Baş admin",
};

const viewLabels: Record<CalendarView, string> = {
  day: "Günlük",
  week: "Haftalık",
  month: "Aylık",
};

const matchTypeLabels: Record<MatchType, string> = {
  singles: "Tekler",
  doubles: "Çiftler",
  lesson: "Ders",
  tournament: "Turnuva",
};

const adminTabLabels: Record<AdminTab, string> = {
  settings: "Ayarlar",
  members: "Üyeler",
  reports: "Raporlar",
  tournaments: "Turnuvalar",
  league: "Lig",
  defilig: "Defilig",
  permissions: "Yetkiler",
};

const reportRangeLabels: Record<AdminReportRange, string> = {
  this_week: "Bu hafta",
  last_week: "Geçen hafta",
  this_month: "Bu ay",
  last_month: "Geçen ay",
  last_3_months: "Son 3 ay",
  this_year: "Bu yıl",
  custom: "Özel tarih aralığı",
};

const reportSortFieldLabels: Record<AdminReportSortField, string> = {
  date: "Tarih",
  weekday: "Gün",
  time: "Saat",
  member: "Üye",
  court: "Kort",
  type: "Tür",
};

const sortDirectionLabels: Record<SortDirection, string> = {
  asc: "Artan",
  desc: "Azalan",
};

const notificationScheduleTypeLabels: Record<NotificationScheduleType, string> = {
  instant: "Anında",
  scheduled: "Zamanlı",
  recurring: "Sürekli",
};

const notificationIntervalUnitLabels: Record<NotificationIntervalUnit, string> = {
  minutes: "Dakika",
  hours: "Saat",
  days: "Gün",
};

const notificationIntervalUnitMinutes: Record<NotificationIntervalUnit, number> = {
  minutes: 1,
  hours: 60,
  days: 1440,
};

const skillLevelLabels: Record<SkillLevel, string> = {
  beginner: "Başlangıç",
  intermediate: "Orta",
  advanced: "İleri",
  master: "Master",
};

const skillLevels = Object.keys(skillLevelLabels) as SkillLevel[];

const ADMIN_CALENDAR_WINDOW_DAYS = 365;
const GUEST_CALENDAR_WINDOW_DAYS = 365;
const DAY_CALENDAR_COURT_COUNT = 2;
const GUEST_SESSION_STORAGE_KEY = "camlik-tenis-guest-session";
const GUEST_RESERVATION_MESSAGE =
  "Rezervasyon yapmak için üye olmanız ve giriş yapmanız gereklidir.";
const RESERVATION_PERMISSION_MESSAGE =
  "Rezervasyon yetkiniz bulunmuyor. Yetki almak için lütfen kulüple iletişime geçin.";
const THEME_STORAGE_KEY = "camlik-tenis-theme";
const NOTIFICATION_PROMPT_STORAGE_PREFIX = "camlik-tenis-notification-prompt";
const EMPTY_PLAYER_LABEL = "-";
const DEFAULT_NOTIFICATION_TITLE = "Çamlık Tenis";
const GENERAL_NOTIFICATION_MESSAGE_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

function normalizeFullName(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

function prepareTournamentDraft(draft: TournamentDraft) {
  const color = /^#[0-9a-f]{6}$/i.test(draft.color)
    ? draft.color.toUpperCase()
    : DEFAULT_TOURNAMENT_COLOR;

  return {
    ...draft,
    color,
    name: normalizeFullName(draft.name),
    players: draft.players.map((player) => ({
      ...player,
      display_name: normalizeFullName(player.display_name),
    })),
    categories: draft.categories.map((category) => ({
      ...category,
      name: normalizeFullName(category.name),
      groups: category.groups.map((group) => ({
        ...group,
        name: normalizeFullName(group.name),
      })),
    })),
  };
}

function getTournamentDraftStructureError(
  draft: ReturnType<typeof prepareTournamentDraft>,
) {
  const playerNames = draft.players.map((player) =>
    player.display_name.toLocaleLowerCase("tr-TR"),
  );

  if (
    draft.players.length < 2 ||
    draft.players.some((player) => !player.display_name) ||
    new Set(playerNames).size !== playerNames.length
  ) {
    return "Oyuncu listesinde en az iki farklı ve isimli oyuncu olmalı.";
  }

  const playerIds = new Set(draft.players.map((player) => player.client_id));

  for (const category of draft.categories) {
    if (!category.name || category.group_size < 2 || !category.groups.length) {
      return `${category.name || "Kategori"} bilgileri eksik.`;
    }

    const groupNames = category.groups.map((group) =>
      group.name.toLocaleLowerCase("tr-TR"),
    );

    if (
      category.groups.some((group) => !group.name) ||
      new Set(groupNames).size !== groupNames.length
    ) {
      return `${category.name} içinde grup adları boş veya tekrarlı olamaz.`;
    }

    for (const group of category.groups) {
      if (
        !group.entries.length ||
        group.entries.length > category.group_size
      ) {
        return `${category.name} · Grup ${group.name} katılımcı sayısı kapasiteye uygun değil.`;
      }

      for (const entry of group.entries) {
        if (
          !playerIds.has(entry.player1_client_id) ||
          (entry.player2_client_id &&
            (!playerIds.has(entry.player2_client_id) ||
              entry.player2_client_id === entry.player1_client_id))
        ) {
          return `${category.name} · Grup ${group.name} oyuncu ataması geçersiz.`;
        }
      }
    }
  }

  return null;
}

function getTournamentScoringRulesError(
  draft: ReturnType<typeof prepareTournamentDraft>,
) {
  if (![1, 3, 5].includes(draft.best_of_sets)) {
    return "Maç set sayısı 1, 3 veya 5 olmalı.";
  }

  if (
    !Number.isInteger(draft.set_games_to_win) ||
    draft.set_games_to_win < 1 ||
    draft.set_games_to_win > 12
  ) {
    return "Normal set oyun sayısı 1 ile 12 arasında olmalı.";
  }

  if (
    !Number.isInteger(draft.set_tiebreak_points) ||
    draft.set_tiebreak_points < 1 ||
    draft.set_tiebreak_points > 30
  ) {
    return "Set tie-break hedefi 1 ile 30 puan arasında olmalı.";
  }

  if (
    !Number.isInteger(draft.deciding_match_tiebreak_points) ||
    draft.deciding_match_tiebreak_points < 1 ||
    draft.deciding_match_tiebreak_points > 30
  ) {
    return "Maç tie-break hedefi 1 ile 30 puan arasında olmalı.";
  }

  return null;
}

function tournamentScoreSetToForm(
  scoreSet: TournamentScoreSet,
): TournamentScoreSetFormState {
  return {
    player1_score: String(scoreSet.player1_score),
    player1_tiebreak:
      scoreSet.player1_tiebreak === null
        ? ""
        : String(scoreSet.player1_tiebreak),
    player2_score: String(scoreSet.player2_score),
    player2_tiebreak:
      scoreSet.player2_tiebreak === null
        ? ""
        : String(scoreSet.player2_tiebreak),
  };
}

function initialTournamentScoreSetForms(
  tournament: Tournament,
  match?: TournamentMatch,
) {
  if (match?.score_sets.length) {
    return match.score_sets.map(tournamentScoreSetToForm);
  }

  return Array.from(
    { length: setsNeededToWin(tournament.best_of_sets) },
    emptyTournamentScoreSetForm,
  );
}

function parseScoreValue(value: string) {
  if (!value.trim()) {
    return null;
  }

  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

function notificationPromptStorageKey(userId: string) {
  return `${NOTIFICATION_PROMPT_STORAGE_PREFIX}:${userId}`;
}

function normalizeNullableFullName(value: string | null | undefined) {
  return normalizeFullName(value ?? "") || null;
}

function hasCompleteFullName(value: string | null | undefined) {
  return normalizeFullName(value ?? "").split(" ").filter(Boolean).length >= 2;
}

function isSkillLevel(value: unknown): value is SkillLevel {
  return typeof value === "string" && skillLevels.includes(value as SkillLevel);
}

function isProfileComplete(profile: Profile | null) {
  return (
    hasCompleteFullName(profile?.full_name) &&
    isSkillLevel(profile?.skill_level)
  );
}

function triggerLightHaptic() {
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) {
    return;
  }

  navigator.vibrate(8);
}

function isAdmin(profile: Profile | null) {
  return profile?.app_role === "admin" || profile?.app_role === "super_admin";
}

function getDisplayName(profile: Profile | null, user: User | null) {
  return profile?.full_name || user?.user_metadata?.full_name || profile?.email || "";
}

function normalizePlayerName(value: string | null | undefined) {
  return normalizeFullName(value ?? "");
}

function displayPlayerName(value: string | null | undefined) {
  return normalizePlayerName(value) || EMPTY_PLAYER_LABEL;
}

function displayDoublesPlayerName(value: string | null | undefined) {
  const normalizedName = normalizePlayerName(value);

  if (!normalizedName) {
    return "";
  }

  const nameParts = normalizedName.split(" ").filter(Boolean);

  if (nameParts.length === 1) {
    return nameParts[0];
  }

  const firstName = nameParts[0];
  const lastNameInitial = nameParts[nameParts.length - 1]
    .charAt(0)
    .toLocaleUpperCase("tr-TR");

  return `${firstName} ${lastNameInitial}.`;
}

function isLessonForm(form: ReservationFormState) {
  return form.is_lesson || form.match_type === "lesson";
}

function parseReservationMatchNote(note: string | null | undefined) {
  if (!note) {
    return null;
  }

  try {
    const parsed = JSON.parse(note) as Partial<ReservationMatchNote>;

    if (
      parsed.kind !== "match" ||
      (parsed.match_type !== "singles" && parsed.match_type !== "doubles")
    ) {
      return null;
    }

    return {
      kind: "match",
      version: 1,
      match_type: parsed.match_type,
      team1_player1_name: normalizePlayerName(parsed.team1_player1_name),
      team1_player2_name: normalizePlayerName(parsed.team1_player2_name),
      team2_player1_name: normalizePlayerName(parsed.team2_player1_name),
      team2_player2_name: normalizePlayerName(parsed.team2_player2_name),
    } satisfies ReservationMatchNote;
  } catch {
    return null;
  }
}

function parseReservationLessonNote(note: string | null | undefined) {
  if (!note) {
    return null;
  }

  try {
    const parsed = JSON.parse(note) as Partial<ReservationLessonNote>;

    if (parsed.kind !== "lesson") {
      return null;
    }

    return {
      kind: "lesson",
      version: 1,
      trainer_name: normalizePlayerName(parsed.trainer_name),
      student_name: normalizePlayerName(parsed.student_name),
    } satisfies ReservationLessonNote;
  } catch {
    return null;
  }
}

function getLegacyReservationOwner(reservation: Reservation) {
  return (
    reservation.note ||
    reservation.profiles?.full_name ||
    reservation.profiles?.email ||
    "İsim yok"
  );
}

function getReservationDisplayLines(reservation: Reservation) {
  const match = parseReservationMatchNote(reservation.note);
  const lesson = parseReservationLessonNote(reservation.note);

  if (!match) {
    if (lesson) {
      return [
        `Eğitmen: ${displayPlayerName(lesson.trainer_name)}`,
        displayPlayerName(lesson.student_name),
      ];
    }

    return [getLegacyReservationOwner(reservation)];
  }

  if (match.match_type === "singles") {
    return [
      displayPlayerName(match.team1_player1_name),
      displayPlayerName(match.team2_player1_name),
    ];
  }

  const firstTeamNames = [
    displayDoublesPlayerName(match.team1_player1_name),
    displayDoublesPlayerName(match.team1_player2_name),
  ].filter(Boolean);
  const secondTeamNames = [
    displayDoublesPlayerName(match.team2_player1_name),
    displayDoublesPlayerName(match.team2_player2_name),
  ].filter(Boolean);

  return [
    firstTeamNames.join("-") || EMPTY_PLAYER_LABEL,
    secondTeamNames.join("-") || EMPTY_PLAYER_LABEL,
  ];
}

function getReservationCustomInfo(reservation: Reservation) {
  return reservation.note &&
    !parseReservationMatchNote(reservation.note) &&
    !parseReservationLessonNote(reservation.note)
    ? reservation.note
    : "";
}

function getReservationMatchFormFields(reservation: Reservation) {
  const match = parseReservationMatchNote(reservation.note);
  const lesson = parseReservationLessonNote(reservation.note);

  if (match) {
    return {
      trainer_id: "",
      is_lesson: false,
      match_type: match.match_type,
      student_name: "",
      team1_player1_name: match.team1_player1_name ?? "",
      team1_player2_name: match.team1_player2_name ?? "",
      team2_player1_name: match.team2_player1_name ?? "",
      team2_player2_name: match.team2_player2_name ?? "",
      tournament_category_id: "",
      tournament_group_id: "",
      tournament_id: "",
    };
  }

  if (lesson) {
    return {
      trainer_id: reservation.trainer_id ?? "",
      is_lesson: true,
      match_type: "lesson" as MatchType,
      student_name: lesson.student_name ?? "",
      team1_player1_name: lesson.trainer_name ?? "",
      team1_player2_name: "",
      team2_player1_name: "",
      team2_player2_name: "",
      tournament_category_id: "",
      tournament_group_id: "",
      tournament_id: "",
    };
  }

  const legacyOwner = getLegacyReservationOwner(reservation);

  return {
    trainer_id: "",
    is_lesson: false,
    match_type: "singles" as MatchType,
    student_name: "",
    team1_player1_name: legacyOwner === "İsim yok" ? "" : legacyOwner,
    team1_player2_name: "",
    team2_player1_name: "",
    team2_player2_name: "",
    tournament_category_id: "",
    tournament_group_id: "",
    tournament_id: "",
  };
}

function buildReservationMatchNote(form: ReservationFormState) {
  const matchNote: ReservationMatchNote = {
    kind: "match",
    version: 1,
    match_type: form.match_type === "doubles" ? "doubles" : "singles",
    team1_player1_name: normalizeNullableFullName(form.team1_player1_name),
    team1_player2_name:
      form.match_type === "doubles"
        ? normalizeNullableFullName(form.team1_player2_name)
        : null,
    team2_player1_name: normalizeNullableFullName(form.team2_player1_name),
    team2_player2_name:
      form.match_type === "doubles"
        ? normalizeNullableFullName(form.team2_player2_name)
        : null,
  };

  return JSON.stringify(matchNote);
}

function buildReservationLessonNote(form: ReservationFormState, trainerName: string) {
  const lessonNote: ReservationLessonNote = {
    kind: "lesson",
    version: 1,
    trainer_name: normalizeNullableFullName(trainerName),
    student_name: normalizeNullableFullName(form.student_name),
  };

  return JSON.stringify(lessonNote);
}

function isLessonReservation(reservation: Reservation) {
  return Boolean(parseReservationLessonNote(reservation.note));
}

function isConfirmedReservation(reservation: Reservation) {
  return reservation.status === "confirmed";
}

function attachReservationProfiles(
  reservations: Reservation[],
  profiles: Profile[],
) {
  const profileMap = new Map(
    profiles.map((profile) => [
      profile.id,
      {
        email: profile.email,
        full_name: profile.full_name,
      },
    ]),
  );

  return reservations.map((reservation) => {
    const reservationProfile = profileMap.get(reservation.user_id);
    const trainer = reservation.trainer_id ? profileMap.get(reservation.trainer_id) : null;
    const lesson = parseReservationLessonNote(reservation.note);

    return {
      ...reservation,
      profiles: reservation.profiles ?? reservationProfile ?? null,
      note: lesson && trainer
        ? JSON.stringify({ ...lesson, trainer_name: trainer.full_name || trainer.email })
        : reservation.note,
    };
  });
}

function uniqueProfiles(profiles: Array<Profile | null>) {
  const profileMap = new Map<string, Profile>();

  profiles.forEach((profile) => {
    if (profile) {
      profileMap.set(profile.id, profile);
    }
  });

  return Array.from(profileMap.values()).sort((first, second) =>
    (first.full_name ?? first.email).localeCompare(
      second.full_name ?? second.email,
      "tr",
    ),
  );
}

function profileOptionLabel(profile: Profile) {
  return profile.full_name || "İsim yok";
}

function isFutureReservation(reservation: Reservation, currentTime: Date) {
  return new Date(reservation.starts_at).getTime() >= currentTime.getTime();
}

function isPastCalendarSlot(day: Date, slot: string, currentTime: Date) {
  return buildLocalDateTime(dateInputValue(day), slot).getTime() < currentTime.getTime();
}

function dayAvailability(
  day: Date,
  bookingWindowDays: number,
  currentTime: Date,
): DayAvailability {
  const today = startOfDay(currentTime);
  const targetDay = startOfDay(day);
  const lastBookableDay = startOfDay(addDays(today, bookingWindowDays));

  if (targetDay < today) {
    return "past";
  }

  if (targetDay <= lastBookableDay) {
    return "bookable";
  }

  return "future";
}

function isBookableStart(
  dateValue: string,
  timeValue: string,
  bookingWindowDays: number,
  currentTime: Date,
  canCreatePastReservation = false,
) {
  const startsAt = buildLocalDateTime(dateValue, timeValue);

  return canCreateReservationAt(
    startsAt,
    bookingWindowDays,
    currentTime,
    canCreatePastReservation,
  );
}

function findTournamentMatchConflict(
  matches: (TournamentMatch & { tournament_name: string })[],
  courtId: string,
  startsAt: Date,
  endsAt: Date,
) {
  return findCourtConflict(matches, courtId, startsAt, endsAt);
}

function firstBookableSlot(
  dateValue: string,
  slots: string[],
  bookingWindowDays: number,
  currentTime: Date,
  canCreatePastReservation = false,
) {
  return (
    slots.find((slot) =>
      isBookableStart(
        dateValue,
        slot,
        bookingWindowDays,
        currentTime,
        canCreatePastReservation,
      ),
    ) ?? null
  );
}

function firstBookableDate(
  bookingWindowDays: number,
  slots: string[],
  currentTime: Date,
) {
  for (let dayOffset = 0; dayOffset <= bookingWindowDays; dayOffset += 1) {
    const candidate = addDays(currentTime, dayOffset);
    const candidateValue = dateInputValue(candidate);

    if (firstBookableSlot(candidateValue, slots, bookingWindowDays, currentTime)) {
      return candidate;
    }
  }

  return currentTime;
}

function formatWeekdayTiny(date: Date) {
  return new Intl.DateTimeFormat("tr-TR", { weekday: "short" }).format(date);
}

function formatWeekdayLong(date: Date) {
  return new Intl.DateTimeFormat("tr-TR", { weekday: "long" }).format(date);
}

function formatCalendarNavDate(date: Date) {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

function formatTournamentShortcutDateRange(startValue: string, endValue: string) {
  const startDate = parseDateInput(startValue);
  const endDate = parseDateInput(endValue);
  const startLabel = new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "short",
  }).format(startDate);
  const endLabel = new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(endDate);

  return `${startLabel} – ${endLabel}`;
}

function darkenHexColor(color: string, amount = 0.22) {
  const match = /^#([0-9a-f]{6})$/i.exec(color);

  if (!match) {
    return "#7f1d1d";
  }

  const value = Number.parseInt(match[1], 16);
  const darkenChannel = (channel: number) =>
    Math.max(0, Math.round(channel * (1 - amount)));
  const red = darkenChannel((value >> 16) & 255);
  const green = darkenChannel((value >> 8) & 255);
  const blue = darkenChannel(value & 255);

  return `#${[red, green, blue]
    .map((channel) => channel.toString(16).padStart(2, "0"))
    .join("")}`;
}

function visibleDayAvailability(
  day: Date,
  bookingWindowDays: number,
  currentTime: Date,
  slots: string[],
) {
  const status = dayAvailability(day, bookingWindowDays, currentTime);

  if (status !== "bookable") {
    return status;
  }

  return firstBookableSlot(
    dateInputValue(day),
    slots,
    bookingWindowDays,
    currentTime,
  )
    ? "bookable"
    : "future";
}

function dateTimeInputParts(date: Date) {
  return {
    date: dateInputValue(date),
    time: formatTime(date),
  };
}

function addMinutesToDate(date: Date, minutes: number) {
  return new Date(date.getTime() + minutes * 60 * 1000);
}

function formatDurationText(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;

  if (hours > 0 && remainingMinutes > 0) {
    return `${hours} saat ${remainingMinutes} dakika`;
  }

  if (hours > 0) {
    return `${hours} saat`;
  }

  return `${minutes} dakika`;
}

function formatBookingWindowText(days: number) {
  if (days <= 0) {
    return "sadece bugün";
  }

  return `${days} gün sonrasına kadar`;
}

function endOfLocalDay(date: Date) {
  const end = new Date(date);
  end.setHours(23, 59, 59, 999);
  return end;
}

function startOfLocalMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function endOfLocalMonth(date: Date) {
  return endOfLocalDay(new Date(date.getFullYear(), date.getMonth() + 1, 0));
}

function getReportDateRange(
  range: AdminReportRange,
  customStartDate: string,
  customEndDate: string,
  currentTime: Date,
) {
  if (range === "custom") {
    return {
      end: endOfLocalDay(parseDateInput(customEndDate)),
      start: startOfDay(parseDateInput(customStartDate)),
    };
  }

  if (range === "this_week" || range === "last_week") {
    const weekDate = range === "last_week" ? addWeeks(currentTime, -1) : currentTime;
    const weekStart = startOfWeek(weekDate, { weekStartsOn: 1 });

    return {
      end: endOfLocalDay(addDays(weekStart, 6)),
      start: startOfDay(weekStart),
    };
  }

  if (range === "last_month") {
    const lastMonth = addMonths(currentTime, -1);
    return {
      end: endOfLocalMonth(lastMonth),
      start: startOfLocalMonth(lastMonth),
    };
  }

  if (range === "last_3_months") {
    return {
      end: endOfLocalDay(currentTime),
      start: startOfDay(addMonths(currentTime, -3)),
    };
  }

  if (range === "this_year") {
    return {
      end: endOfLocalDay(currentTime),
      start: startOfDay(new Date(currentTime.getFullYear(), 0, 1)),
    };
  }

  return {
    end: endOfLocalMonth(currentTime),
    start: startOfLocalMonth(currentTime),
  };
}

function getReservationReportType(reservation: Reservation) {
  const lesson = parseReservationLessonNote(reservation.note);
  if (lesson) {
    return "lesson" as const;
  }

  const match = parseReservationMatchNote(reservation.note);
  if (match?.match_type === "singles") {
    return "singles" as const;
  }

  if (match?.match_type === "doubles") {
    return "doubles" as const;
  }

  return "other" as const;
}

function getReservationReportTypeLabel(reservation: Reservation) {
  const type = getReservationReportType(reservation);

  if (type === "lesson") {
    return "Ders";
  }

  if (type === "singles") {
    return "Tekler";
  }

  if (type === "doubles") {
    return "Çiftler";
  }

  return "Özel/Diğer";
}

function getReservationReportPlayerLines(reservation: Reservation) {
  const lesson = parseReservationLessonNote(reservation.note);
  if (lesson) {
    return [
      `Eğitmen: ${displayPlayerName(lesson.trainer_name)}`,
      `Öğrenci: ${displayPlayerName(lesson.student_name)}`,
    ];
  }

  const match = parseReservationMatchNote(reservation.note);
  if (!match) {
    return [getLegacyReservationOwner(reservation)];
  }

  if (match.match_type === "singles") {
    return [
      `${displayPlayerName(match.team1_player1_name)} - ${displayPlayerName(
        match.team2_player1_name,
      )}`,
    ];
  }

  return [
    `${displayPlayerName(match.team1_player1_name)} / ${displayPlayerName(
      match.team1_player2_name,
    )}`,
    `${displayPlayerName(match.team2_player1_name)} / ${displayPlayerName(
      match.team2_player2_name,
    )}`,
  ];
}

function getReservationDurationHours(
  reservation: Reservation,
  fallbackMinutes: number,
) {
  const startsAt = new Date(reservation.starts_at).getTime();
  const endsAt = new Date(reservation.ends_at).getTime();
  const durationMs = endsAt - startsAt;

  if (Number.isFinite(durationMs) && durationMs > 0) {
    return durationMs / (60 * 60 * 1000);
  }

  return fallbackMinutes / 60;
}

function formatReportHours(hours: number) {
  return Number(hours.toFixed(2));
}

function weekdaySortOrder(date: Date) {
  return (date.getDay() + 6) % 7;
}

function timeSortValue(date: Date) {
  return date.getHours() * 60 + date.getMinutes();
}

function compareText(first: string, second: string) {
  return first.localeCompare(second, "tr", { sensitivity: "base" });
}

function defaultNotificationDraft(): AdminNotificationDraft {
  const startsAt = addMinutesToDate(new Date(), 60);
  const startParts = dateTimeInputParts(startsAt);

  return {
    id: null,
    interval_count: 1,
    interval_unit: "days",
    message: "",
    schedule_type: "instant",
    starts_date: startParts.date,
    starts_time: startParts.time,
    expires_date: "",
    expires_time: "",
    target_user_id: "",
  };
}

function intervalPartsFromMinutes(minutes: number | null) {
  if (!minutes) {
    return { count: 1, unit: "days" as NotificationIntervalUnit };
  }

  if (minutes % notificationIntervalUnitMinutes.days === 0) {
    return {
      count: minutes / notificationIntervalUnitMinutes.days,
      unit: "days" as NotificationIntervalUnit,
    };
  }

  if (minutes % notificationIntervalUnitMinutes.hours === 0) {
    return {
      count: minutes / notificationIntervalUnitMinutes.hours,
      unit: "hours" as NotificationIntervalUnit,
    };
  }

  return {
    count: minutes,
    unit: "minutes" as NotificationIntervalUnit,
  };
}

function draftFromNotification(
  notification: AppNotification,
): AdminNotificationDraft {
  const startsAt = dateTimeInputParts(new Date(notification.starts_at));
  const expiresAt = notification.expires_at
    ? dateTimeInputParts(new Date(notification.expires_at))
    : { date: "", time: "" };
  const intervalParts = intervalPartsFromMinutes(notification.interval_minutes);

  return {
    id: notification.id,
    interval_count: intervalParts.count,
    interval_unit: intervalParts.unit,
    message: notification.message,
    schedule_type: notification.schedule_type,
    starts_date: startsAt.date,
    starts_time: startsAt.time,
    expires_date: expiresAt.date,
    expires_time: expiresAt.time,
    target_user_id: notification.target_user_id ?? "",
  };
}

function notificationDraftToPayload(
  draft: AdminNotificationDraft,
): AdminNotificationPayload {
  const message = normalizeFullName(draft.message);
  const now = new Date();
  const startsAt =
    draft.schedule_type === "instant"
      ? now
      : buildLocalDateTime(draft.starts_date, draft.starts_time);
  const intervalMinutes =
    draft.schedule_type === "recurring"
      ? Math.max(1, Number(draft.interval_count) || 1) *
        notificationIntervalUnitMinutes[draft.interval_unit]
      : null;
  const expiresAt =
    draft.schedule_type === "recurring"
      ? draft.expires_date
        ? buildLocalDateTime(
            draft.expires_date,
            draft.expires_time || "23:59",
          )
        : null
      : addMinutesToDate(startsAt, 7 * 24 * 60);

  return {
    ...(draft.id ? { id: draft.id } : {}),
    interval_minutes: intervalMinutes,
    expires_at: expiresAt ? expiresAt.toISOString() : null,
    message,
    schedule_type: draft.schedule_type,
    starts_at: startsAt.toISOString(),
    target_user_id: draft.target_user_id || null,
  };
}

function getNotificationOccurrence(
  notification: AppNotification,
  currentTime: Date,
) {
  const startsAt = new Date(notification.starts_at);
  const expiresAt = notification.expires_at
    ? new Date(notification.expires_at)
    : null;

  if (startsAt > currentTime) {
    return null;
  }

  if (expiresAt && expiresAt < currentTime) {
    return null;
  }

  if (notification.schedule_type !== "recurring") {
    return startsAt;
  }

  if (!notification.interval_minutes || notification.interval_minutes < 1) {
    return null;
  }

  const elapsedMinutes = Math.floor(
    (currentTime.getTime() - startsAt.getTime()) / 60000,
  );
  const occurrenceOffset =
    Math.floor(elapsedMinutes / notification.interval_minutes) *
    notification.interval_minutes;
  const occurrenceAt = addMinutesToDate(startsAt, occurrenceOffset);

  if (expiresAt && occurrenceAt > expiresAt) {
    return null;
  }

  return occurrenceAt;
}

function getNotificationLastSentAt(
  notification: AppNotification,
  currentTime: Date,
) {
  const startsAt = new Date(notification.starts_at);
  const expiresAt = notification.expires_at
    ? new Date(notification.expires_at)
    : null;

  if (startsAt > currentTime) {
    return null;
  }

  if (notification.schedule_type !== "recurring") {
    return startsAt;
  }

  if (!notification.interval_minutes || notification.interval_minutes < 1) {
    return null;
  }

  const effectiveEnd =
    expiresAt && expiresAt < currentTime ? expiresAt : currentTime;

  if (effectiveEnd < startsAt) {
    return null;
  }

  const elapsedMinutes = Math.floor(
    (effectiveEnd.getTime() - startsAt.getTime()) / 60000,
  );
  const occurrenceOffset =
    Math.floor(elapsedMinutes / notification.interval_minutes) *
    notification.interval_minutes;

  return addMinutesToDate(startsAt, occurrenceOffset);
}

function isNotificationVisibleToUser(
  notification: AppNotification,
  userId: string,
) {
  return !notification.target_user_id || notification.target_user_id === userId;
}

function isNotificationVisibleInMessages(
  notification: AppNotification,
  currentTime: Date,
) {
  const sentAt = getNotificationLastSentAt(notification, currentTime);

  if (!sentAt) {
    return false;
  }

  return (
    Boolean(notification.target_user_id) ||
    currentTime.getTime() - sentAt.getTime() <
      GENERAL_NOTIFICATION_MESSAGE_RETENTION_MS
  );
}

function sortUserNotifications(
  notifications: AppNotification[],
  userId: string,
  currentTime: Date,
) {
  return [...notifications]
    .filter(
      (notification) =>
        notification.status === "active" &&
        isNotificationVisibleToUser(notification, userId) &&
        isNotificationVisibleInMessages(notification, currentTime),
    )
    .sort((first, second) => {
      const firstSentAt = getNotificationLastSentAt(first, currentTime);
      const secondSentAt = getNotificationLastSentAt(second, currentTime);

      return (
        (secondSentAt?.getTime() ?? 0) - (firstSentAt?.getTime() ?? 0)
      );
    });
}

function notificationDeliveryKey(notificationId: string, occurrenceAt: Date) {
  return `${notificationId}:${occurrenceAt.toISOString()}`;
}

function sortNotifications(notifications: AppNotification[]) {
  return [...notifications].sort(
    (first, second) =>
      new Date(first.starts_at).getTime() - new Date(second.starts_at).getTime(),
  );
}

function formatNotificationDate(value: string) {
  const date = new Date(value);
  return `${format(date, "dd.MM.yyyy")} ${formatTime(date)}`;
}

function formatMessageSentAt(date: Date) {
  return new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    month: "long",
    weekday: "long",
    year: "numeric",
  }).format(date);
}

function formatNotificationInterval(minutes: number | null) {
  const intervalParts = intervalPartsFromMinutes(minutes);
  return `${intervalParts.count} ${
    notificationIntervalUnitLabels[intervalParts.unit]
  }`;
}

async function showBrowserNotification(
  notification: NotificationToast,
  permission: NotificationPermissionState,
) {
  if (
    typeof window === "undefined" ||
    permission !== "granted" ||
    !("Notification" in window)
  ) {
    return;
  }

  const options: NotificationOptions = {
    body: notification.message,
    icon: "/tenis-icon-192.png",
    badge: "/tenis-icon-192.png",
    tag: notificationDeliveryKey(notification.id, new Date(notification.occurrence_at)),
  };

  if ("serviceWorker" in navigator) {
    try {
      const registration = await navigator.serviceWorker.ready;
      await registration.showNotification(DEFAULT_NOTIFICATION_TITLE, options);
      return;
    } catch {
      // Native Notification below is the fallback for browsers without an active SW.
    }
  }

  new Notification(DEFAULT_NOTIFICATION_TITLE, options);
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = `${base64String}${padding}`
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let index = 0; index < rawData.length; index += 1) {
    outputArray[index] = rawData.charCodeAt(index);
  }

  return outputArray;
}

function normalizeBase64Url(base64String: string) {
  return base64String.replace(/=+$/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function arrayBufferToBase64Url(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";

  for (let index = 0; index < bytes.byteLength; index += 1) {
    binary += String.fromCharCode(bytes[index]);
  }

  return normalizeBase64Url(window.btoa(binary));
}

export function ClubApp() {
  const supabase = useMemo(() => getSupabaseBrowserClient(), []);
  const [user, setUser] = useState<User | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [competitionAccess, setCompetitionAccess] = useState<CompetitionAccess | null>(null);
  const [settings, setSettings] = useState<ClubSettings>(defaultSettings);
  const [settingsDraft, setSettingsDraft] =
    useState<ClubSettings>(defaultSettings);
  const [courts, setCourts] = useState<Court[]>([]);
  const [tournaments, setTournaments] = useState<TournamentWithDetails[]>([]);
  const [leagueDraft, setLeagueDraft] = useState<LeagueDraft | null>(null);
  const [isLeagueLoading, setIsLeagueLoading] = useState(false);
  const [leagueError, setLeagueError] = useState<string | null>(null);
  const leagueAccess = useRef({ userId: null as string | null, admin: false, generation: 0 });
  const leagueLoadedGeneration = useRef<number | null>(null);
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(
    null,
  );
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [adminNotifications, setAdminNotifications] = useState<AppNotification[]>(
    [],
  );
  const [userNotifications, setUserNotifications] = useState<AppNotification[]>(
    [],
  );
  const [notificationToast, setNotificationToast] =
    useState<NotificationToast | null>(null);
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>("unsupported");
  const [isNotificationPromptOpen, setIsNotificationPromptOpen] =
    useState(false);
  const [isPushSubscriptionSynced, setIsPushSubscriptionSynced] =
    useState(false);
  const [members, setMembers] = useState<Profile[]>([]);
  const [activeTab, setActiveTab] = useState<AppTab>("calendar");
  const [calendarView, setCalendarView] = useState<CalendarView>("day");
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [isReservationOpen, setIsReservationOpen] = useState(false);
  const [editingReservation, setEditingReservation] =
    useState<Reservation | null>(null);
  const [editingTournamentMatch, setEditingTournamentMatch] =
    useState<TournamentMatch | null>(null);
  const [reservationForm, setReservationForm] = useState<ReservationFormState>({
    trainer_id: "",
    court_id: "",
    custom_info: "",
    date: dateInputValue(new Date()),
    is_custom: false,
    is_lesson: false,
    match_type: "singles",
    start_time: "09:00",
    student_name: "",
    team1_player1_name: "",
    team1_player2_name: "",
    team2_player1_name: "",
    team2_player2_name: "",
    tournament_category_id: "",
    tournament_group_id: "",
    tournament_id: "",
    user_id: "",
  });
  const [reservationEditForm, setReservationEditForm] =
    useState<ReservationEditFormState>({
    trainer_id: "",
    court_id: "",
    custom_info: "",
    date: dateInputValue(new Date()),
    is_custom: false,
    is_lesson: false,
    match_type: "singles",
    start_time: "09:00",
    student_name: "",
    team1_player1_name: "",
    team1_player2_name: "",
    team2_player1_name: "",
    team2_player2_name: "",
    tournament_category_id: "",
    tournament_group_id: "",
    tournament_id: "",
    user_id: "",
      status: "confirmed" as ReservationStatus,
    });
  const [tournamentMatchEditForm, setTournamentMatchEditForm] =
    useState<TournamentMatchEditFormState>({
      category_id: "",
      court_id: "",
      date: dateInputValue(new Date()),
      group_id: "",
      phase: "group",
      bracket_match_id: "",
      player1_name: "",
      player2_name: "",
      start_time: "09:00",
      status: "scheduled",
      score_entered: false,
      is_walkover: false,
      is_retired: false,
      winner_entry_id: "",
      score_sets: [],
    });
  const [profileForm, setProfileForm] = useState({
    full_name: "",
    skill_level: "beginner" as SkillLevel,
  });
  const [newCourtName, setNewCourtName] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [signingInProvider, setSigningInProvider] =
    useState<OAuthProvider | null>(null);
  const [isProfileSchemaReady, setIsProfileSchemaReady] = useState(false);
  const [showAllReservations, setShowAllReservations] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => new Date());
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [isThemeReady, setIsThemeReady] = useState(false);

  const themeClassName = theme === "dark" ? "theme-dark" : "theme-light";

  const activeCourts = useMemo(
    () => courts.filter((court) => court.is_active),
    [courts],
  );

  const activeTournaments = useMemo(
    () => tournaments.filter((tournament) => tournament.is_active),
    [tournaments],
  );

  const tournamentShortcuts = useMemo(
    () => (isAdmin(profile) ? tournaments : tournaments.filter(t => t.is_active || canManageCompetition(profile, competitionAccess, "tournament", t.id))),
    [profile, competitionAccess, tournaments],
  );
  const calendarTournamentMatches = useMemo(
    () =>
      activeTournaments.flatMap((tournament) =>
        tournament.matches
          .filter((match) => match.status !== "canceled")
          .map((match) => {
            const category = tournament.categories.find(
              (item) => item.id === match.category_id,
            );
            const group = tournament.groups.find(
              (item) => item.id === match.group_id,
            );

            return {
              ...match,
              tournament_category_name: category?.name ?? "Kategori",
              tournament_color:
                tournament.color || DEFAULT_TOURNAMENT_COLOR,
              tournament_group_name: group?.name ?? null,
              tournament_name: tournament.name,
            };
          }),
      ),
    [activeTournaments],
  );

  const timeSlots = useMemo(() => buildTimeSlots(settings), [settings]);
  const tournamentTimeSlots = useMemo(
    () => buildTournamentStartTimeSlots(settings),
    [settings],
  );

  const mustCompleteProfile =
    Boolean(profile) && isProfileSchemaReady && !isProfileComplete(profile);

  const bookingWindowDays = useMemo(() => {
    if (!profile) {
      return settings.default_booking_days_ahead;
    }

    return (
      profile.reservation_days_ahead ??
      (profile.is_club_member
        ? settings.club_member_booking_days_ahead
        : settings.default_booking_days_ahead)
    );
  }, [profile, settings]);

  const reservationOwnerOptions = useMemo(
    () => uniqueProfiles([profile, ...members]),
    [members, profile],
  );

  const canManageReservations = isAdmin(profile);
  const canManageLeague = canManageCompetition(profile, competitionAccess, "league", LEAGUE_DRAFT_ID);
  const canManageDefilig = canManageCompetition(profile, competitionAccess, "defilig", "1");
  const canAccessAdmin = hasCompetitionAdminAccess(profile, competitionAccess);
  const canManageAnyTournament = isAdmin(profile) || Boolean(competitionAccess?.user_id === profile?.id && competitionAccess?.grants.some(g => g.kind === "tournament"));
  function canManageTournament(id: string) { return canManageCompetition(profile, competitionAccess, "tournament", id); }
  const selfLessonTrainerId = !canManageReservations && profile?.is_trainer ? user?.id : undefined;
  const minimumCalendarDate = earliestCalendarDate(profile, currentTime);
  const reservationPermissionSchemaReady = Boolean(
    profile && Object.prototype.hasOwnProperty.call(profile, "can_book"),
  );
  const canCreateReservation =
    !isGuest &&
    (canManageReservations ||
      (reservationPermissionSchemaReady ? Boolean(profile?.can_book) : true));
  const canMarkLesson = Boolean(profile?.is_trainer) || canManageReservations;
  const canViewCalendarReservationDetails =
    canManageReservations || Boolean(profile?.is_club_member);
  const canEditReservation = (reservation: Reservation) =>
    canManageReservations ||
    canTrainerEditReservation(profile, user?.id, reservation, currentTime);
  const canDeleteReservation = (reservation: Reservation) =>
    canManageReservations ||
    canTrainerManageLessonReservation(
      profile,
      user?.id,
      reservation,
      currentTime,
    );

  const effectiveBookingWindowDays = isGuest
    ? GUEST_CALENDAR_WINDOW_DAYS
    : canManageReservations
      ? ADMIN_CALENDAR_WINDOW_DAYS
      : bookingWindowDays;

  const visibleReservations = useMemo(() => {
    const range = getRangeForView(selectedDate, calendarView);
    return reservations.filter(
      (reservation) =>
        isConfirmedReservation(reservation) &&
        isReservationInRange(reservation, range.start, range.end),
    );
  }, [calendarView, reservations, selectedDate]);

  const loadUserNotifications = useCallback(
    async (currentUser: User, referenceTime = new Date()) => {
      if (!supabase) {
        return;
      }

      setCurrentTime(referenceTime);

      const notificationResult = await supabase
        .from("app_notifications")
        .select("*")
        .eq("status", "active")
        .lte("starts_at", referenceTime.toISOString())
        .or(`target_user_id.is.null,target_user_id.eq.${currentUser.id}`)
        .order("starts_at", { ascending: false })
        .limit(100);

      if (notificationResult.error) {
        setUserNotifications([]);
        return;
      }

      setUserNotifications(
        sortUserNotifications(
          (notificationResult.data as AppNotification[] | null) ?? [],
          currentUser.id,
          referenceTime,
        ),
      );
    },
    [supabase],
  );

  const syncPushSubscription = useCallback(
    async (currentUser: User, showErrors = false) => {
      if (!supabase) {
        return false;
      }

      const vapidPublicKey =
        process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() ?? "";

      if (!vapidPublicKey) {
        if (showErrors) {
          setStatusMessage(
            "Web Push anahtarı Vercel ortam değişkenlerine eklenmeli.",
          );
        }
        return false;
      }

      if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
        if (showErrors) {
          setStatusMessage("Bu tarayıcı arka plan notification desteklemiyor.");
        }
        return false;
      }

      try {
        const registration = await navigator.serviceWorker.ready;
        const applicationServerKey = urlBase64ToUint8Array(vapidPublicKey);
        let existingSubscription =
          await registration.pushManager.getSubscription();
        const existingApplicationServerKey =
          existingSubscription?.options.applicationServerKey;

        if (
          existingSubscription &&
          existingApplicationServerKey &&
          arrayBufferToBase64Url(existingApplicationServerKey) !==
            normalizeBase64Url(vapidPublicKey)
        ) {
          await existingSubscription.unsubscribe().catch(() => false);
          existingSubscription = null;
        }

        const subscription =
          existingSubscription ??
          (await registration.pushManager.subscribe({
            applicationServerKey,
            userVisibleOnly: true,
          }));
        const subscriptionJson = subscription.toJSON();
        const endpoint = subscriptionJson.endpoint;
        const p256dh = subscriptionJson.keys?.p256dh;
        const auth = subscriptionJson.keys?.auth;

        if (!endpoint || !p256dh || !auth) {
          if (showErrors) {
            setStatusMessage("Notification aboneliği alınamadı.");
          }
          return false;
        }

        const { error } = await supabase.from("app_push_subscriptions").upsert(
          {
            auth,
            endpoint,
            p256dh,
            user_agent: navigator.userAgent,
            user_id: currentUser.id,
          },
          { onConflict: "endpoint" },
        );

        if (error) {
          if (showErrors) {
            setStatusMessage(
              `${error.message} Push subscription SQL'i çalıştırılmalı.`,
            );
          }
          return false;
        }

        setIsPushSubscriptionSynced(true);
        return true;
      } catch (error) {
        if (showErrors) {
          setStatusMessage(
            error instanceof Error
              ? error.message
              : "Notification aboneliği oluşturulamadı.",
          );
        }
        return false;
      }
    },
    [supabase],
  );

  const removePushSubscription = useCallback(
    async (currentUser: User) => {
      if (!supabase || !("serviceWorker" in navigator)) {
        return;
      }

      const registration = await navigator.serviceWorker.ready.catch(() => null);
      const subscription = await registration?.pushManager
        .getSubscription()
        .catch(() => null);

      if (!subscription?.endpoint) {
        setIsPushSubscriptionSynced(false);
        return;
      }

      await supabase
        .from("app_push_subscriptions")
        .delete()
        .eq("endpoint", subscription.endpoint)
        .eq("user_id", currentUser.id);
      await subscription.unsubscribe().catch(() => false);
      setIsPushSubscriptionSynced(false);
    },
    [supabase],
  );

  const toggleTheme = useCallback(() => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    setTheme(nextTheme);
  }, [theme]);

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      const storedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);

      if (storedTheme === "dark") {
        setTheme("dark");
      }

      setIsThemeReady(true);
    });

    return () => window.cancelAnimationFrame(frameId);
  }, []);

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      if (!("Notification" in window)) {
        setNotificationPermission("unsupported");
        return;
      }

      setNotificationPermission(Notification.permission);
    });

    return () => window.cancelAnimationFrame(frameId);
  }, []);

  useEffect(() => {
    function handleButtonTouch(event: PointerEvent) {
      if (event.pointerType === "mouse") {
        return;
      }

      const target = event.target;

      if (!(target instanceof Element)) {
        return;
      }

      const button = target.closest("button, [role='button']");

      if (!button) {
        return;
      }

      if (
        (button instanceof HTMLButtonElement && button.disabled) ||
        button.getAttribute("aria-disabled") === "true"
      ) {
        return;
      }

      triggerLightHaptic();
    }

    document.addEventListener("pointerdown", handleButtonTouch, {
      capture: true,
    });

    return () => {
      document.removeEventListener("pointerdown", handleButtonTouch, {
        capture: true,
      });
    };
  }, []);

  useEffect(() => {
    function preventMultiTouchZoom(event: TouchEvent) {
      if (event.touches.length > 1) {
        event.preventDefault();
      }
    }

    function preventGestureZoom(event: Event) {
      event.preventDefault();
    }

    function preventShortcutZoom(event: KeyboardEvent) {
      if (
        (event.metaKey || event.ctrlKey) &&
        ["+", "-", "=", "0"].includes(event.key)
      ) {
        event.preventDefault();
      }
    }

    function preventWheelZoom(event: WheelEvent) {
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
      }
    }

    document.addEventListener("touchmove", preventMultiTouchZoom, {
      passive: false,
    });
    document.addEventListener("gesturestart", preventGestureZoom);
    document.addEventListener("gesturechange", preventGestureZoom);
    document.addEventListener("keydown", preventShortcutZoom);
    document.addEventListener("wheel", preventWheelZoom, { passive: false });

    return () => {
      document.removeEventListener("touchmove", preventMultiTouchZoom);
      document.removeEventListener("gesturestart", preventGestureZoom);
      document.removeEventListener("gesturechange", preventGestureZoom);
      document.removeEventListener("keydown", preventShortcutZoom);
      document.removeEventListener("wheel", preventWheelZoom);
    };
  }, []);

  useEffect(() => {
    if (isThemeReady) {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    }

    document.documentElement.classList.toggle(
      "theme-dark-root",
      theme === "dark",
    );
    document.documentElement.classList.toggle(
      "theme-light-root",
      theme === "light",
    );
  }, [isThemeReady, theme]);

  const processDueNotifications = useCallback(
    async (currentUser: User, currentProfile: Profile | null) => {
      if (!supabase || !currentProfile?.notification_enabled) {
        return;
      }

      const now = new Date();
      const [notificationsResult, deliveriesResult] = await Promise.all([
        supabase
          .from("app_notifications")
          .select("*")
          .eq("status", "active")
          .lte("starts_at", now.toISOString())
          .order("starts_at", { ascending: true }),
        supabase
          .from("app_notification_deliveries")
          .select("notification_id, occurrence_at")
          .eq("user_id", currentUser.id),
      ]);

      if (notificationsResult.error || deliveriesResult.error) {
        return;
      }

      const deliveredKeys = new Set(
        ((deliveriesResult.data as AppNotificationDelivery[] | null) ?? []).map(
          (delivery) =>
            notificationDeliveryKey(
              delivery.notification_id,
              new Date(delivery.occurrence_at),
            ),
        ),
      );

      const dueNotifications =
        (notificationsResult.data as AppNotification[] | null) ?? [];

      for (const notification of dueNotifications) {
        if (
          notification.target_user_id &&
          notification.target_user_id !== currentUser.id
        ) {
          continue;
        }

        const occurrenceAt = getNotificationOccurrence(notification, now);

        if (!occurrenceAt) {
          continue;
        }

        const deliveryKey = notificationDeliveryKey(
          notification.id,
          occurrenceAt,
        );

        if (deliveredKeys.has(deliveryKey)) {
          continue;
        }

        const { error } = await supabase
          .from("app_notification_deliveries")
          .insert({
            notification_id: notification.id,
            occurrence_at: occurrenceAt.toISOString(),
            user_id: currentUser.id,
          });

        if (error) {
          continue;
        }

        deliveredKeys.add(deliveryKey);

        const toast = {
          id: notification.id,
          message: notification.message,
          occurrence_at: occurrenceAt.toISOString(),
        };

        setNotificationToast(toast);
        void showBrowserNotification(toast, notificationPermission);
      }
    },
    [notificationPermission, supabase],
  );

  const loadTournamentData = useCallback(async () => {
    if (!supabase) {
      return;
    }

    const [
      tournamentResult,
      tournamentCourtResult,
      categoryResult,
      groupResult,
      playerResult,
      entryResult,
      entryPlayerResult,
      legacyParticipantResult,
      matchResult,
    ] = await Promise.all([
      supabase
        .from("tournaments")
        .select("*")
        .order("group_stage_start_date", { ascending: false }),
      supabase.from("tournament_courts").select("*"),
      supabase
        .from("tournament_categories")
        .select("*")
        .order("display_order", { ascending: true }),
      supabase
        .from("tournament_groups")
        .select("*")
        .order("display_order", { ascending: true }),
      supabase
        .from("tournament_players")
        .select("*")
        .order("display_order", { ascending: true }),
      supabase
        .from("tournament_entries")
        .select("*")
        .order("display_order", { ascending: true }),
      supabase
        .from("tournament_entry_players")
        .select("*")
        .order("position", { ascending: true }),
      supabase
        .from("tournament_participants")
        .select("*")
        .order("display_order", { ascending: true }),
      supabase
        .from("tournament_matches")
        .select("*, courts(name)")
        .order("starts_at", { ascending: true }),
    ]);

    const firstError = [
      tournamentResult.error,
      tournamentCourtResult.error,
      categoryResult.error,
      groupResult.error,
      matchResult.error,
      (playerResult.error || entryResult.error || entryPlayerResult.error) &&
        legacyParticipantResult.error,
    ].find(Boolean);

    if (firstError) {
      setTournaments([]);
      return;
    }

    const loadedTournaments = (tournamentResult.data as Tournament[] | null) ?? [];
    const loadedTournamentCourts =
      (tournamentCourtResult.data as TournamentCourt[] | null) ?? [];
    const loadedCategories =
      (categoryResult.data as TournamentCategory[] | null) ?? [];
    const loadedGroups = (groupResult.data as TournamentGroup[] | null) ?? [];
    const normalizedStructureReady =
      !playerResult.error && !entryResult.error && !entryPlayerResult.error;
    let loadedPlayers =
      (playerResult.data as TournamentPlayer[] | null) ?? [];
    let loadedEntries =
      (entryResult.data as TournamentEntry[] | null) ?? [];
    let loadedEntryPlayers =
      (entryPlayerResult.data as TournamentEntryPlayer[] | null) ?? [];

    if (!normalizedStructureReady) {
      const legacyParticipants =
        (legacyParticipantResult.data as Omit<
          TournamentParticipant,
          "player_ids"
        >[] | null) ?? [];
      const categoriesById = new Map(
        loadedCategories.map((category) => [category.id, category]),
      );
      const fallbackPlayers = new Map<string, TournamentPlayer>();

      loadedEntries = legacyParticipants.map((participant) => ({
        category_id: participant.category_id,
        created_at: participant.created_at,
        display_order: participant.display_order,
        group_id: participant.group_id,
        id: participant.id,
      }));
      loadedEntryPlayers = legacyParticipants.flatMap((participant) => {
        const categoryName =
          categoriesById.get(participant.category_id)?.name.toLocaleLowerCase(
            "tr-TR",
          ) ?? "";
        const names =
          categoryName.includes("double") || categoryName.includes("mix")
            ? participant.display_name.split("-").slice(0, 2)
            : [participant.display_name];

        return names.map((name, index) => {
          const displayName = normalizeFullName(name);
          const fallbackPlayerId = `${participant.id}-player-${index + 1}`;
          const category = categoriesById.get(participant.category_id);

          fallbackPlayers.set(fallbackPlayerId, {
            created_at: participant.created_at,
            display_name: displayName,
            display_order: participant.display_order * 2 + index,
            id: fallbackPlayerId,
            tournament_id: category?.tournament_id ?? "",
            updated_at: participant.created_at,
          });

          return {
            created_at: participant.created_at,
            entry_id: participant.id,
            player_id: fallbackPlayerId,
            position: (index + 1) as 1 | 2,
          };
        });
      });
      loadedPlayers = [...fallbackPlayers.values()];
    }
    const playersById = new Map(
      loadedPlayers.map((player) => [player.id, player]),
    );
    const participants = loadedEntries.map((entry) => {
      const entryPlayers = loadedEntryPlayers
        .filter((entryPlayer) => entryPlayer.entry_id === entry.id)
        .sort((first, second) => first.position - second.position);

      return {
        ...entry,
        display_name: entryPlayers
          .map((entryPlayer) => playersById.get(entryPlayer.player_id)?.display_name)
          .filter((name): name is string => Boolean(name))
          .join("-"),
        player_ids: entryPlayers.map((entryPlayer) => entryPlayer.player_id),
      } satisfies TournamentParticipant;
    });
    const participantsById = new Map(
      participants.map((participant) => [participant.id, participant]),
    );
    const loadedMatches = ((matchResult.data as TournamentMatch[] | null) ?? []).map(
      (match) => {
        const fallbackFirstEntry = participants.find(
          (participant) =>
            participant.category_id === match.category_id &&
            normalizeFullName(participant.display_name) ===
              normalizeFullName(match.player1_name),
        );
        const fallbackSecondEntry = participants.find(
          (participant) =>
            participant.category_id === match.category_id &&
            normalizeFullName(participant.display_name) ===
              normalizeFullName(match.player2_name),
        );

        return {
          ...match,
          player1_entry_id:
            match.player1_entry_id ?? fallbackFirstEntry?.id ?? "",
        player1_name:
          participantsById.get(match.player1_entry_id)?.display_name ??
          fallbackFirstEntry?.display_name ??
          match.player1_name,
          player2_entry_id:
            match.player2_entry_id ?? fallbackSecondEntry?.id ?? "",
        player2_name:
          participantsById.get(match.player2_entry_id)?.display_name ??
          fallbackSecondEntry?.display_name ??
          match.player2_name,
        };
      },
    );

    const tournamentsWithDetails = loadedTournaments.map((tournament) => {
      const categories = loadedCategories.filter(
        (category) => category.tournament_id === tournament.id,
      );
      const categoryIds = new Set(categories.map((category) => category.id));

      return {
        ...tournament,
        courts: loadedTournamentCourts.filter(
          (tournamentCourt) => tournamentCourt.tournament_id === tournament.id,
        ),
        categories,
        groups: loadedGroups.filter((group) => categoryIds.has(group.category_id)),
        players: loadedPlayers.filter(
          (player) => player.tournament_id === tournament.id,
        ),
        participants: participants.filter((participant) =>
          categoryIds.has(participant.category_id),
        ),
        matches: loadedMatches.filter(
          (match) => match.tournament_id === tournament.id,
        ),
      } satisfies TournamentWithDetails;
    });

    setTournaments(tournamentsWithDetails);
    setSelectedTournamentId((current) => {
      if (
        current &&
        tournamentsWithDetails.some((tournament) => tournament.id === current)
      ) {
        return current;
      }

      return (
        tournamentsWithDetails.find((tournament) => tournament.is_active)?.id ??
        tournamentsWithDetails[0]?.id ??
        null
      );
    });
  }, [supabase]);

  const readLeagueDraft = useCallback(async (): Promise<LeagueDraft | null> => {
    if (!supabase) throw new Error("Lig bağlantısı kurulamadı.");
    const { data, error } = await supabase.rpc("read_league_draft", { p_id: LEAGUE_DRAFT_ID });
    if (error) {
      throw new Error("Lig taslağı okunamadı. Bağlantıyı kontrol edip yeniden deneyin.");
    }
    if (!data) return null;
    const payloads = (data as LeagueDraft).categories;
    if (!Array.isArray(payloads)) throw new Error("Lig kategorileri okunamadı. Taslağı yeniden yükleyin.");
    if (payloads.length !== 5) throw new Error("Lig kategorileri eksik. Taslağı yeniden yükleyin.");
    prepareLeagueCategories(payloads);
    return data as LeagueDraft;
  }, [supabase]);

  const loadLeagueData = useCallback(async () => {
    const access = { ...leagueAccess.current };
    if (!access.admin || !access.userId) return;
    const stillAuthorized = () => leagueAccess.current.admin &&
      leagueAccess.current.userId === access.userId &&
      leagueAccess.current.generation === access.generation;
    setIsLeagueLoading(true);
    setLeagueError(null);
    try {
      const draft = await readLeagueDraft();
      if (stillAuthorized()) {
        leagueLoadedGeneration.current = access.generation;
        setLeagueDraft(draft);
      }
    } catch (error) {
      if (stillAuthorized()) setLeagueError(error instanceof Error ? error.message : "Lig taslağı yüklenemedi.");
    } finally {
      if (stillAuthorized()) setIsLeagueLoading(false);
    }
  }, [readLeagueDraft]);

  async function saveLeagueDraft(categories: LeagueCategoryDraft[], expectedRevision: number): Promise<LeagueDraft> {
    const access = { ...leagueAccess.current };
    if (!supabase || !access.admin || !user || access.userId !== user.id || !canManageLeague) {
      throw new Error("Lig taslağını yalnızca adminler kaydedebilir.");
    }
    const { error } = await supabase.rpc("save_league_draft", {
      p_id: LEAGUE_DRAFT_ID,
      p_expected_revision: expectedRevision,
      p_categories: prepareLeagueCategories(categories),
    });
    if (error) {
      throw new Error(error.code === "40001"
        ? "Başka bir admin taslağı güncelledi. Düzenlemeleriniz korunuyor; güncel taslağı yükleyip tekrar düzenleyin."
        : `Lig taslağı kaydedilemedi: ${error.message}`);
    }
    const saved = await readLeagueDraft();
    if (!leagueAccess.current.admin || leagueAccess.current.userId !== access.userId ||
      leagueAccess.current.generation !== access.generation) {
      throw new Error("Oturum değişti. Lig taslağını admin hesabınızla yeniden açın.");
    }
    if (!saved) throw new Error("Kayıt tamamlandı ancak taslak okunamadı. Yeniden yükleyin.");
    setLeagueDraft(saved);
    setLeagueError(null);
    return saved;
  }

  const loadGuestData = useCallback(async () => {
    leagueAccess.current = { userId: null, admin: false, generation: leagueAccess.current.generation + 1 };
    setLeagueDraft(null);
    setLeagueError(null);
    setIsLeagueLoading(false);
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setStatusMessage(null);
    const loadedAt = new Date();
    setCurrentTime(loadedAt);

    const [settingsResult, courtsResult, reservationResult] = await Promise.all([
      supabase.from("club_settings").select("*").eq("id", 1).maybeSingle(),
      supabase.from("courts").select("*").order("display_order"),
      loadAllPages<GuestReservationRow>(async (from, to) => {
        const pageResult = await supabase
          .from("reservations")
          .select(
            "id, court_id, starts_at, ends_at, status, created_at, updated_at",
          )
          .eq("status", "confirmed")
          .order("starts_at", { ascending: true })
          .range(from, to);

        return {
          data: pageResult.data as GuestReservationRow[] | null,
          error: pageResult.error,
        };
      }),
    ]);

    const loadedSettings =
      (settingsResult.data as ClubSettings | null) ?? defaultSettings;
    const loadedCourts = (courtsResult.data as Court[] | null) ?? [];
    const courtNames = new Map(
      loadedCourts.map((court) => [court.id, court.name]),
    );

    setProfile(null);
    setMembers([]);
    setAdminNotifications([]);
    setUserNotifications([]);
    setSettings(loadedSettings);
    setSettingsDraft(loadedSettings);
    setCourts(loadedCourts);

    if (reservationResult.error) {
      setReservations([]);
      setStatusMessage(
        "Misafir takvimi açılamadı. Supabase misafir erişim SQL'i çalıştırılmalı.",
      );
    } else {
      const loadedReservations =
        (reservationResult.data as GuestReservationRow[] | null) ?? [];

      setReservations(
        loadedReservations.map((reservation) => ({
          ...reservation,
          note: null,
          trainer_id: null,
          profiles: null,
          user_id: "",
          courts: {
            name: courtNames.get(reservation.court_id) ?? "Kort",
          },
        })),
      );
    }

    if (settingsResult.error) {
      setStatusMessage(
        `Rezervasyon ayarları okunamadı: ${settingsResult.error.message}`,
      );
    } else if (courtsResult.error) {
      setStatusMessage(`Kortlar okunamadı: ${courtsResult.error.message}`);
    }

    await loadTournamentData();
    setIsLoading(false);
  }, [loadTournamentData, supabase]);

  const loadData = useCallback(async (currentUser: User) => {
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setStatusMessage(null);
    const loadedAt = new Date();
    setCurrentTime(loadedAt);

    const [initialProfileResult, settingsResult, courtsResult, accessResult] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", currentUser.id).maybeSingle(),
      supabase.from("club_settings").select("*").eq("id", 1).maybeSingle(),
      supabase.from("courts").select("*").order("display_order"),
      supabase.rpc("read_competition_access"),
    ]);

    let loadedProfile = initialProfileResult.data as Profile | null;

    if (!loadedProfile || initialProfileResult.error) {
      const repairResult = await supabase.rpc("ensure_profile_for_current_user");

      if (repairResult.error) {
        setStatusMessage(
          "Profil oluşturulamadı. Supabase düzeltme SQL'i çalıştırılmalı.",
        );
        setIsLoading(false);
        return;
      }

      loadedProfile = repairResult.data as Profile | null;
    }

    if (!loadedProfile) {
      const repairedProfileResult = await supabase
        .from("profiles")
        .select("*")
        .eq("id", currentUser.id)
        .maybeSingle();

      if (repairedProfileResult.error || !repairedProfileResult.data) {
        setStatusMessage(
          repairedProfileResult.error?.message ??
            "Profil kaydı bulunamadı. Supabase SQL düzeltmesini tekrar kontrol edelim.",
        );
        setIsLoading(false);
        return;
      }

      loadedProfile = repairedProfileResult.data as Profile;
    }

    if (leagueAccess.current.userId !== currentUser.id) return;
    const loadedAccess = accessResult.error ? null : accessResult.data as CompetitionAccess | null;
    setCompetitionAccess(loadedAccess);
    leagueAccess.current.admin = canManageCompetition(loadedProfile, loadedAccess, "league", LEAGUE_DRAFT_ID);
    if (!leagueAccess.current.admin) {
      leagueAccess.current.generation += 1;
      setLeagueDraft(null);
      setLeagueError(null);
      setIsLeagueLoading(false);
    }

    const loadedSettings = (settingsResult.data as ClubSettings | null) ?? defaultSettings;
    const loadedCourts = (courtsResult.data as Court[] | null) ?? [];

    if (settingsResult.error) {
      setStatusMessage(
        `Rezervasyon ayarları okunamadı: ${settingsResult.error.message}`,
      );
    }

    if (courtsResult.error) {
      setStatusMessage(`Kortlar okunamadı: ${courtsResult.error.message}`);
      setCourts([]);
      setIsLoading(false);
      return;
    }

    const profileSchemaReady = Object.prototype.hasOwnProperty.call(
      loadedProfile,
      "skill_level",
    );

    setIsProfileSchemaReady(profileSchemaReady);
    setProfileForm({
      full_name:
        loadedProfile.full_name ??
        currentUser.user_metadata?.full_name ??
        currentUser.user_metadata?.name ??
        "",
      skill_level: isSkillLevel(loadedProfile.skill_level)
        ? loadedProfile.skill_level
        : "beginner",
    });
    setProfile(loadedProfile);
    setSettings(loadedSettings);
    setSettingsDraft(loadedSettings);
    setCourts(loadedCourts);

    setReservationForm((current) => {
      return {
        ...current,
        user_id: current.user_id || currentUser.id,
        trainer_id: current.trainer_id || (loadedProfile.is_trainer ? currentUser.id : ""),
        court_id:
          current.court_id ||
          loadedCourts.find((court) => court.is_active)?.id ||
          loadedCourts[0]?.id ||
          "",
        start_time: buildTimeSlots(loadedSettings)[0] ?? current.start_time,
      };
    });

    const reservationResult = await loadAllPages<Reservation>(async (from, to) => {
      const pageResult = await supabase
        .from("reservations")
        .select("*, courts(name), profiles!reservations_user_id_fkey(email, full_name)")
        .order("starts_at", { ascending: true })
        .range(from, to);

      return {
        data: pageResult.data as Reservation[] | null,
        error: pageResult.error,
      };
    });

    let loadedMembers: Profile[] = [];
    let loadedNotifications: AppNotification[] = [];

    if (isAdmin(loadedProfile)) {
      const [memberResult, notificationResult] = await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .order("full_name", { ascending: true, nullsFirst: false })
          .order("email", { ascending: true }),
        supabase
          .from("app_notifications")
          .select("*")
          .order("starts_at", { ascending: true }),
      ]);

      if (memberResult.error) {
        setStatusMessage(memberResult.error.message);
      } else {
        loadedMembers = (memberResult.data as Profile[] | null) ?? [];
        setMembers(loadedMembers);
      }

      if (notificationResult.error) {
        setAdminNotifications([]);
      } else {
        loadedNotifications =
          (notificationResult.data as AppNotification[] | null) ?? [];
        setAdminNotifications(sortNotifications(loadedNotifications));
      }
    } else {
      const memberResult = await supabase
        .from("profiles")
        .select("*")
        .order("full_name", { ascending: true, nullsFirst: false })
        .order("email", { ascending: true });

      if (memberResult.error) {
        loadedMembers = [];
      } else {
        loadedMembers = (memberResult.data as Profile[] | null) ?? [];
      }

      setMembers(loadedMembers);
      setAdminNotifications([]);
    }

    if (reservationResult.error) {
      setStatusMessage(reservationResult.error.message);
    } else {
      const loadedReservations =
        (reservationResult.data as Reservation[] | null) ?? [];
      setReservations(
        attachReservationProfiles(loadedReservations, [
          loadedProfile,
          ...loadedMembers,
        ]),
      );
    }

    await Promise.all([
      loadUserNotifications(currentUser, loadedAt),
      loadTournamentData(),
      leagueAccess.current.admin && leagueLoadedGeneration.current !== leagueAccess.current.generation
        ? loadLeagueData() : Promise.resolve(),
    ]);
    setIsLoading(false);
    void processDueNotifications(currentUser, loadedProfile);
  }, [
    loadLeagueData,
    loadTournamentData,
    loadUserNotifications,
    processDueNotifications,
    supabase,
  ]);

  useEffect(() => {
    if (!supabase) {
      return;
    }

    let isMounted = true;
    let authEventSeen = false;
    function applySessionUser(nextUser: User | null) {
      if (leagueAccess.current.userId !== (nextUser?.id ?? null)) {
        leagueAccess.current = { userId: nextUser?.id ?? null, admin: false, generation: leagueAccess.current.generation + 1 };
        setLeagueDraft(null);
        setLeagueError(null);
        setIsLeagueLoading(false);
        setProfile(null);
        setCompetitionAccess(null);
        setActiveTab((current) => current === "league" || current === "defilig" ? "calendar" : current);
      }
      setUser((current) => current?.id === nextUser?.id ? current : nextUser);
    }

    supabase.auth.getUser().then(({ data }) => {
      if (!isMounted || authEventSeen) {
        return;
      }

      applySessionUser(data.user);
      if (data.user) {
        window.sessionStorage.removeItem(GUEST_SESSION_STORAGE_KEY);
        setIsGuest(false);
      } else if (
        window.sessionStorage.getItem(GUEST_SESSION_STORAGE_KEY) === "1"
      ) {
        setIsGuest(true);
        setIsLoading(true);
      } else {
        setIsLoading(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      authEventSeen = true;
      const nextUser = session?.user ?? null;
      applySessionUser(nextUser);

      if (nextUser) {
        window.sessionStorage.removeItem(GUEST_SESSION_STORAGE_KEY);
        setIsGuest(false);
      } else if (
        window.sessionStorage.getItem(GUEST_SESSION_STORAGE_KEY) !== "1"
      ) {
        setIsLoading(false);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  useEffect(() => {
    if (!user) {
      return;
    }

    const timer = window.setTimeout(() => {
      void loadData(user);
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadData, user]);

  useEffect(() => {
    if (!isGuest || user) {
      return;
    }

    const timer = window.setTimeout(() => {
      void loadGuestData();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [isGuest, loadGuestData, user]);

  useEffect(() => {
    if (!user) {
      return;
    }

    const timer = window.setInterval(() => {
      void loadUserNotifications(user);
    }, 60000);

    return () => window.clearInterval(timer);
  }, [loadUserNotifications, user]);

  useEffect(() => {
    if (!user || !profile?.notification_enabled) {
      return;
    }

    const timer = window.setInterval(() => {
      void processDueNotifications(user, profile);
    }, 10000);

    return () => window.clearInterval(timer);
  }, [processDueNotifications, profile, user]);

  useEffect(() => {
    if (!user || !profile?.notification_enabled) {
      return;
    }

    const currentProfile = profile;
    const currentUser = user;

    function processVisibleNotifications() {
      if (document.visibilityState === "visible") {
        void processDueNotifications(currentUser, currentProfile);
      }
    }

    window.addEventListener("focus", processVisibleNotifications);
    document.addEventListener("visibilitychange", processVisibleNotifications);

    return () => {
      window.removeEventListener("focus", processVisibleNotifications);
      document.removeEventListener(
        "visibilitychange",
        processVisibleNotifications,
      );
    };
  }, [processDueNotifications, profile, user]);

  useEffect(() => {
    if (!supabase || !user || !profile?.notification_enabled) {
      return;
    }

    const currentProfile = profile;
    const currentUser = user;
    const channel = supabase
      .channel(`app-notifications-${currentUser.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "app_notifications",
        },
        () => {
          void processDueNotifications(currentUser, currentProfile);
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [processDueNotifications, profile, supabase, user]);

  useEffect(() => {
    if (!supabase || !user) {
      return;
    }

    const currentUser = user;
    const channel = supabase
      .channel(`app-message-notifications-${currentUser.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "app_notifications",
        },
        () => {
          void loadUserNotifications(currentUser);
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadUserNotifications, supabase, user]);

  useEffect(() => {
    if (
      !user ||
      !profile?.notification_enabled ||
      notificationPermission !== "granted" ||
      isPushSubscriptionSynced
    ) {
      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      void syncPushSubscription(user);
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [
    isPushSubscriptionSynced,
    notificationPermission,
    profile?.notification_enabled,
    syncPushSubscription,
    user,
  ]);

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      if (
        !user ||
        !profile ||
        isLoading ||
        mustCompleteProfile ||
        isNotificationPromptOpen ||
        notificationPermission === "unsupported" ||
        notificationPermission === "denied" ||
        !Object.prototype.hasOwnProperty.call(profile, "notification_enabled") ||
        profile.notification_enabled
      ) {
        return;
      }

      if (window.localStorage.getItem(notificationPromptStorageKey(user.id))) {
        return;
      }

      setIsNotificationPromptOpen(true);
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [
    isLoading,
    isNotificationPromptOpen,
    mustCompleteProfile,
    notificationPermission,
    profile,
    user,
  ]);

  async function signIn(provider: OAuthProvider) {
    if (!supabase) {
      return;
    }

    window.sessionStorage.removeItem(GUEST_SESSION_STORAGE_KEY);
    setIsGuest(false);
    setStatusMessage(null);
    setSigningInProvider(provider);
    await new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => resolve());
    });

    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });

    if (error) {
      setStatusMessage(error.message);
      setSigningInProvider(null);
    }
  }

  function continueAsGuest() {
    if (!supabase) {
      return;
    }

    window.sessionStorage.setItem(GUEST_SESSION_STORAGE_KEY, "1");
    setStatusMessage(null);
    setActiveTab("calendar");
    setSelectedDate(new Date());
    setCalendarView("day");
    setIsGuest(true);
    setIsLoading(true);
  }

  async function signOut() {
    if (!supabase) {
      return;
    }

    leagueAccess.current = { userId: null, admin: false, generation: leagueAccess.current.generation + 1 };
    setLeagueDraft(null);
    setLeagueError(null);
    setIsLeagueLoading(false);
    window.sessionStorage.removeItem(GUEST_SESSION_STORAGE_KEY);
    if (!isGuest) {
      await supabase.auth.signOut();
    }

    setUser(null);
    setIsGuest(false);
    setProfile(null);
    setIsProfileSchemaReady(false);
    setProfileForm({ full_name: "", skill_level: "beginner" });
    setReservations([]);
    setTournaments([]);
    setSelectedTournamentId(null);
    setMembers([]);
    setAdminNotifications([]);
    setUserNotifications([]);
    setNotificationToast(null);
    setIsNotificationPromptOpen(false);
    setIsPushSubscriptionSynced(false);
    setActiveTab("calendar");
    setStatusMessage(null);
    setIsLoading(false);
  }

  async function saveOwnProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!supabase || !user) {
      return;
    }

    if (!isProfileSchemaReady) {
      setStatusMessage("Profil SQL'i henüz Supabase'de çalıştırılmadı.");
      return;
    }

    const fullName = normalizeFullName(profileForm.full_name);

    if (!hasCompleteFullName(fullName)) {
      setStatusMessage("Ad soyad iki kelime olacak şekilde girilmeli.");
      return;
    }

    if (!isSkillLevel(profileForm.skill_level)) {
      setStatusMessage("Seviye seçilmeli.");
      return;
    }

    setIsSaving(true);
    setStatusMessage(null);

    const { data, error } = await supabase.rpc("update_own_profile", {
      profile_full_name: fullName,
      profile_skill_level: profileForm.skill_level,
    });

    setIsSaving(false);

    if (error) {
      setStatusMessage(error.message);
      return;
    }

    const updatedProfile = data as Profile;

    setProfile(updatedProfile);
    setProfileForm({
      full_name: updatedProfile.full_name ?? fullName,
      skill_level: isSkillLevel(updatedProfile.skill_level)
        ? updatedProfile.skill_level
        : profileForm.skill_level,
    });
    setActiveTab("calendar");
    await loadData(user);
    setStatusMessage("Profil güncellendi.");
  }

  async function saveNotificationPreference(enabled: boolean) {
    if (!supabase || !user || !profile) {
      return;
    }

    if (!Object.prototype.hasOwnProperty.call(profile, "notification_enabled")) {
      setStatusMessage("Notification SQL'i henüz Supabase'de çalıştırılmadı.");
      return;
    }

    let nextPermission = notificationPermission;

    if (enabled && "Notification" in window) {
      if (Notification.permission === "default") {
        nextPermission = await Notification.requestPermission();
        setNotificationPermission(nextPermission);
      } else {
        nextPermission = Notification.permission;
      }
    }

    if (enabled && nextPermission === "denied") {
      setStatusMessage(
        "Tarayıcı notification izni kapalı. Telefon veya tarayıcı ayarlarından izin vermek gerekiyor.",
      );
      return;
    }

    if (enabled && nextPermission !== "granted") {
      setStatusMessage("Notification izni verilmeden bildirim açılamaz.");
      return;
    }

    if (enabled) {
      const didSyncPushSubscription = await syncPushSubscription(user, true);

      if (!didSyncPushSubscription) {
        return;
      }
    }

    setIsSaving(true);
    setStatusMessage(null);

    const { data, error } = await supabase.rpc(
      "update_own_notification_preference",
      {
        profile_notification_enabled: enabled,
      },
    );

    setIsSaving(false);

    if (error) {
      setStatusMessage(
        `${error.message} Notification SQL'i Supabase'de çalıştırılmalı.`,
      );
      return;
    }

    const updatedProfile = data as Profile;
    setProfile(updatedProfile);
    setStatusMessage(
      enabled ? "Notificationlar açıldı." : "Notificationlar kapatıldı.",
    );

    if (!enabled) {
      await removePushSubscription(user);
    }

    if (enabled) {
      void processDueNotifications(user, updatedProfile);
    }
  }

  function dismissNotificationPrompt() {
    if (user) {
      window.localStorage.setItem(notificationPromptStorageKey(user.id), "1");
    }

    setIsNotificationPromptOpen(false);
  }

  async function enableNotificationsFromPrompt() {
    if (user) {
      window.localStorage.setItem(notificationPromptStorageKey(user.id), "1");
    }

    setIsNotificationPromptOpen(false);
    await saveNotificationPreference(true);
  }

  async function saveAdminNotification(
    payload: AdminNotificationPayload,
  ): Promise<boolean> {
    if (!supabase || !user || !isAdmin(profile)) {
      return false;
    }

    if (!payload.message) {
      setStatusMessage("Notification metni boş olamaz.");
      return false;
    }

    const startsAt = new Date(payload.starts_at);
    const expiresAt = payload.expires_at ? new Date(payload.expires_at) : null;

    if (payload.schedule_type === "scheduled" && startsAt <= new Date()) {
      setStatusMessage("Zamanlı notification için gelecek bir tarih seçilmeli.");
      return false;
    }

    if (payload.schedule_type === "recurring" && expiresAt && expiresAt < startsAt) {
      setStatusMessage("Sürekli notification bitiş zamanı başlangıçtan önce olamaz.");
      return false;
    }

    setIsSaving(true);
    setStatusMessage(null);

    const notificationPayload = {
      expires_at: payload.expires_at,
      interval_minutes: payload.interval_minutes,
      message: payload.message,
      schedule_type: payload.schedule_type,
      starts_at: payload.starts_at,
      status: "active",
      target_user_id: payload.target_user_id,
    };

    const result = payload.id
      ? await supabase
          .from("app_notifications")
          .update(notificationPayload)
          .eq("id", payload.id)
          .select("*")
          .single()
      : await supabase
          .from("app_notifications")
          .insert({
            ...notificationPayload,
            created_by: user.id,
          })
          .select("*")
          .single();

    setIsSaving(false);

    if (result.error || !result.data) {
      setStatusMessage(
        `${result.error?.message ?? "Notification kaydedilemedi."} Notification SQL'i Supabase'de çalıştırılmalı.`,
      );
      return false;
    }

    const savedNotification = result.data as AppNotification;
    let instantDispatchOk = true;
    let instantDispatchFailed = 0;
    let instantDispatchSent = 0;
    let instantDispatchStale = 0;

    if (payload.schedule_type === "instant") {
      instantDispatchOk = false;

      const sessionResult = await supabase.auth.getSession();
      const accessToken = sessionResult.data.session?.access_token;

      if (accessToken) {
        try {
          const dispatchResponse = await fetch("/api/notifications/dispatch", {
            body: JSON.stringify({ notificationId: savedNotification.id }),
            headers: {
              authorization: `Bearer ${accessToken}`,
              "content-type": "application/json",
            },
            method: "POST",
          });
          const dispatchData = (await dispatchResponse
            .json()
            .catch(() => null)) as {
            failed?: number;
            sent?: number;
            stale?: number;
          } | null;

          instantDispatchOk = dispatchResponse.ok;
          instantDispatchFailed = Number(dispatchData?.failed ?? 0);
          instantDispatchSent = Number(dispatchData?.sent ?? 0);
          instantDispatchStale = Number(dispatchData?.stale ?? 0);
        } catch {
          instantDispatchOk = false;
        }
      }
    }

    setAdminNotifications((current) =>
      sortNotifications(
        payload.id
          ? current.map((notification) =>
              notification.id === savedNotification.id
                ? savedNotification
                : notification,
            )
          : [...current, savedNotification],
      ),
    );

    setStatusMessage(
      payload.schedule_type === "instant"
        ? instantDispatchOk
          ? instantDispatchSent > 0
            ? "Notification gönderildi."
            : instantDispatchFailed > 0 || instantDispatchStale > 0
              ? "Notification kaydedildi. Bazı cihazlarda eski push aboneliği vardı; kullanıcı app'i bir kez açınca yenilenecek."
            : "Notification kaydedildi. Bildirim izni açık cihaz bulunamadı."
          : "Notification kaydedildi ama push gönderimi tamamlanamadı."
        : "Notification ayarlandı.",
    );
    void processDueNotifications(user, profile);
    void loadUserNotifications(user);

    return true;
  }

  async function cancelAdminNotification(notification: AppNotification) {
    if (!supabase || !isAdmin(profile)) {
      return;
    }

    const shouldCancel = window.confirm("Bu notification iptal edilsin mi?");

    if (!shouldCancel) {
      return;
    }

    const { data, error } = await supabase
      .from("app_notifications")
      .update({ status: "canceled" })
      .eq("id", notification.id)
      .select("*")
      .single();

    if (error || !data) {
      setStatusMessage(
        `${error?.message ?? "Notification iptal edilemedi."} Notification SQL'i Supabase'de çalıştırılmalı.`,
      );
      return;
    }

    const canceledNotification = data as AppNotification;
    setAdminNotifications((current) =>
      current.map((currentNotification) =>
        currentNotification.id === canceledNotification.id
          ? canceledNotification
          : currentNotification,
      ),
    );
    if (user) {
      void loadUserNotifications(user);
    }
    setStatusMessage("Notification iptal edildi.");
  }

  function openReservationForm(courtId?: string, date?: Date, slot?: string) {
    if (isGuest) {
      setStatusMessage(GUEST_RESERVATION_MESSAGE);
      return;
    }

    if (!user) {
      return;
    }

    if (!canCreateReservation) {
      setStatusMessage(RESERVATION_PERMISSION_MESSAGE);
      return;
    }

    const requestedDate = date ?? selectedDate;
    const requestedDateValue = dateInputValue(requestedDate);
    const dateForForm = firstBookableSlot(
      requestedDateValue,
      timeSlots,
      effectiveBookingWindowDays,
      currentTime,
      canManageReservations,
    )
      ? requestedDate
      : firstBookableDate(effectiveBookingWindowDays, timeSlots, currentTime);
    const dateValue = dateInputValue(dateForForm);
    const selectedOwner =
      reservationOwnerOptions.find(
        (owner) => owner.id === (reservationForm.user_id || user.id),
      ) ?? profile;
    const selectedOwnerName =
      selectedOwner && profileOptionLabel(selectedOwner) !== "İsim yok"
        ? profileOptionLabel(selectedOwner)
        : getDisplayName(profile, user);
    const nextMatchType =
      reservationForm.match_type === "tournament" && !canManageReservations
        ? "singles"
        : canMarkLesson
          ? reservationForm.match_type
          : "singles";
    const tournamentForForm =
      tournaments.find(
        (tournament) => tournament.id === reservationForm.tournament_id,
      ) ??
      tournaments.find((tournament) => tournament.is_active) ??
      tournaments[0] ??
      null;
    const categoryForForm =
      tournamentForForm?.categories.find(
        (category) => category.id === reservationForm.tournament_category_id,
      ) ?? tournamentForForm?.categories[0] ?? null;
    const groupForForm =
      tournamentForForm?.groups.find(
        (group) =>
          group.id === reservationForm.tournament_group_id &&
          group.category_id === categoryForForm?.id,
      ) ??
      tournamentForForm?.groups
        .filter((group) => group.category_id === categoryForForm?.id)
        .sort((first, second) => first.display_order - second.display_order)[0] ??
      null;
    const tournamentPlayers =
      tournamentForForm?.participants
        .filter(
          (participant) =>
            participant.category_id === categoryForForm?.id &&
            (!groupForForm || participant.group_id === groupForForm.id),
        )
        .sort((first, second) => first.display_order - second.display_order) ?? [];
    const allowedTournamentCourtIds = new Set(
      tournamentForForm?.courts.map((court) => court.court_id) ?? [],
    );
    const firstTournamentCourt = activeCourts.find((court) =>
      allowedTournamentCourtIds.has(court.id),
    );
    const requestedCourtId = courtId ?? activeCourts[0]?.id ?? "";
    const selectedCourtId =
      nextMatchType === "tournament"
        ? firstTournamentCourt?.id ?? requestedCourtId
        : requestedCourtId;
    const slotsForForm =
      nextMatchType === "tournament" ? tournamentTimeSlots : timeSlots;
    const slotIsAvailable = (slotValue: string) => {
      if (
        !isBookableStart(
          dateValue,
          slotValue,
          effectiveBookingWindowDays,
          currentTime,
          canManageReservations,
        )
      ) {
        return false;
      }

      const startsAt = buildLocalDateTime(dateValue, slotValue);
      const endsAt =
        nextMatchType === "tournament" && tournamentForForm
          ? addMinutes(startsAt, tournamentForForm.match_duration_minutes)
          : addSlotDuration(startsAt, settings);

      return !findCourtConflict(
        reservations,
        selectedCourtId,
        startsAt,
        endsAt,
      ) && !findCourtConflict(
        calendarTournamentMatches,
        selectedCourtId,
        startsAt,
        endsAt,
      );
    };
    const slotForForm =
      slot && slotIsAvailable(slot)
        ? slot
        : slotsForForm.find(slotIsAvailable);

    setReservationForm({
      trainer_id: selfLessonTrainerId || registeredTrainer(reservationOwnerOptions, reservationForm.trainer_id)?.id ||
        (profile?.is_trainer ? profile.id : ""),
      court_id: selectedCourtId,
      custom_info: "",
      date: dateValue,
      is_custom: false,
      is_lesson: nextMatchType === "lesson",
      match_type: nextMatchType,
      start_time: slotForForm ?? slotsForForm[0] ?? "09:00",
      student_name: "",
      team1_player1_name:
        nextMatchType === "tournament"
          ? tournamentPlayers[0]?.display_name ?? ""
          : selectedOwnerName,
      team1_player2_name: "",
      team2_player1_name:
        nextMatchType === "tournament"
          ? tournamentPlayers[1]?.display_name ?? ""
          : "",
      team2_player2_name: "",
      tournament_category_id: categoryForForm?.id ?? "",
      tournament_group_id: groupForForm?.id ?? "",
      tournament_id: tournamentForForm?.id ?? "",
      user_id: reservationForm.user_id || user.id,
    });
    setStatusMessage(null);
    setIsReservationOpen(true);
  }

  function openEditReservation(reservation: Reservation) {
    if (!canEditReservation(reservation)) {
      return;
    }

    const startsAt = new Date(reservation.starts_at);
    const lesson = parseReservationLessonNote(reservation.note);
    const selectedOwner = reservationOwnerOptions.find(
      (owner) => owner.id === reservation.user_id,
    );
    const selectedOwnerName = selectedOwner ? profileOptionLabel(selectedOwner) : "";
    const lessonTrainerName = normalizePlayerName(lesson?.trainer_name);
    const customLessonTrainerName =
      lessonTrainerName &&
      lessonTrainerName !== normalizePlayerName(selectedOwnerName)
        ? lessonTrainerName
        : "";
    const customInfo =
      getReservationCustomInfo(reservation) || customLessonTrainerName;

    setReservationEditForm({
      court_id: reservation.court_id,
      custom_info: customInfo,
      date: dateInputValue(startsAt),
      is_custom: Boolean(customInfo),
      ...getReservationMatchFormFields(reservation),
      start_time: formatTime(startsAt),
      user_id: reservation.user_id,
      status: reservation.status,
    });
    setStatusMessage(null);
    setEditingReservation(reservation);
  }

  async function createReservation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!supabase || !user || isGuest || !canCreateReservation) {
      return;
    }

    if (!reservationForm.court_id) {
      setStatusMessage("Önce aktif bir kort eklenmeli.");
      return;
    }

    if (
      !isBookableStart(
        reservationForm.date,
        reservationForm.start_time,
        effectiveBookingWindowDays,
        currentTime,
        canManageReservations,
      )
    ) {
      setStatusMessage("Bu tarih ve saat için rezervasyon yapılamaz.");
      return;
    }

    const customInfo = normalizeFullName(reservationForm.custom_info);
    const isLessonReservationForm = canMarkLesson && isLessonForm(reservationForm);
    const lessonTrainer = registeredTrainer(reservationOwnerOptions, selfLessonTrainerId ?? reservationForm.trainer_id);
    if (isLessonReservationForm && !lessonTrainer) {
      setStatusMessage("Ders için kayıtlı eğitmen listesinden bir eğitmen seçilmeli.");
      return;
    }
    const isTournamentReservationForm =
      reservationForm.match_type === "tournament" && isAdmin(profile);

    if (reservationForm.match_type === "tournament" && !isTournamentReservationForm) {
      setStatusMessage("Turnuva maçı yalnızca admin tarafından eklenebilir.");
      return;
    }

    if (
      canManageReservations &&
      reservationForm.is_custom &&
      !isLessonReservationForm &&
      !isTournamentReservationForm &&
      !customInfo
    ) {
      setStatusMessage("Özel rezervasyon bilgisi girilmeli.");
      return;
    }

    const startsAt = buildLocalDateTime(
      reservationForm.date,
      reservationForm.start_time,
    );

    if (isTournamentReservationForm) {
      const tournament = tournaments.find(
        (item) => item.id === reservationForm.tournament_id,
      );
      const category = tournament?.categories.find(
        (item) => item.id === reservationForm.tournament_category_id,
      );
      const group = tournament?.groups.find(
        (item) =>
          item.id === reservationForm.tournament_group_id &&
          item.category_id === category?.id,
      );
      const player1Name = normalizeFullName(
        reservationForm.team1_player1_name,
      );
      const player2Name = normalizeFullName(
        reservationForm.team2_player1_name,
      );

      if (!tournament || !category) {
        setStatusMessage("Turnuva ve kategori seçilmeli.");
        return;
      }

      if (
        reservationForm.date <
          (group
            ? tournament.group_stage_start_date
            : tournament.finals_start_date) ||
        reservationForm.date >
          (group ? tournament.group_stage_end_date : tournament.finals_end_date)
      ) {
        setStatusMessage(
          group
            ? "Tarih turnuvanın grup maçları aralığında olmalı."
            : "Tarih turnuvanın final maçları aralığında olmalı.",
        );
        return;
      }

      const allowedCourtIds = new Set(
        tournament.courts.map((court) => court.court_id),
      );

      if (!allowedCourtIds.has(reservationForm.court_id)) {
        setStatusMessage("Turnuvada kullanılabilen bir kort seçilmeli.");
        return;
      }

      const allowedParticipants = tournament.participants.filter(
        (participant) =>
          participant.category_id === category.id &&
          (!group || participant.group_id === group.id),
      );
      const player1Entry = allowedParticipants.find(
        (participant) =>
          normalizeFullName(participant.display_name) === player1Name,
      );
      const player2Entry = allowedParticipants.find(
        (participant) =>
          normalizeFullName(participant.display_name) === player2Name,
      );

      if (
        !player1Name ||
        !player2Name ||
        player1Name === player2Name ||
        !player1Entry ||
        !player2Entry ||
        player1Entry.id === player2Entry.id
      ) {
        setStatusMessage("Seçilen gruptan iki farklı oyuncu seçilmeli.");
        return;
      }

      const endsAt = addMinutes(startsAt, tournament.match_duration_minutes);

      const phase = group ? "group" : reservationForm.tournament_phase ?? "final";
      const bracketId = group ? "" : reservationForm.tournament_bracket_match_id ?? "";
      const roundError = validateTournamentRoundSelection(tournament, category.id, phase, bracketId,
        [player1Entry.id, player2Entry.id]);
      if (roundError) { setStatusMessage(roundError); return; }

      if (
        endsAt >
        buildLocalDateTime(reservationForm.date, settings.closing_time)
      ) {
        setStatusMessage("Maç kulübün kapanış saatinden önce bitmeli.");
        return;
      }

      const scheduledTournamentMatches = tournaments.flatMap((item) =>
        item.matches
          .filter((match) => match.status !== "canceled")
          .map((match) => ({ ...match, tournament_name: item.name })),
      );
      const tournamentConflict = findTournamentMatchConflict(
        scheduledTournamentMatches,
        reservationForm.court_id,
        startsAt,
        endsAt,
      );
      const reservationConflict = reservations.find(
        (reservation) =>
          reservation.status === "confirmed" &&
          reservation.court_id === reservationForm.court_id &&
          timeRangesOverlap(
            startsAt,
            endsAt,
            new Date(reservation.starts_at),
            new Date(reservation.ends_at),
          ),
      );

      if (tournamentConflict) {
        setStatusMessage(
          `Bu saat ${tournamentConflict.tournament_name} turnuvasındaki başka bir maçla çakışıyor.`,
        );
        return;
      }

      if (reservationConflict) {
        setStatusMessage("Bu saat mevcut bir rezervasyonla çakışıyor.");
        return;
      }

      setIsSaving(true);
      setStatusMessage(null);
      const matchResult = await supabase.from("tournament_matches").insert({
        category_id: category.id,
        court_id: reservationForm.court_id,
        ends_at: endsAt.toISOString(),
        group_id: group?.id ?? null,
        phase,
        bracket_match_id: bracketId || null,
        round_label: phase === "group" ? null : TOURNAMENT_ROUND_LABELS[phase],
        player1_name: player1Name,
        player1_entry_id: player1Entry.id,
        player2_name: player2Name,
        player2_entry_id: player2Entry.id,
        starts_at: startsAt.toISOString(),
        status: "scheduled",
        tournament_id: tournament.id,
      });

      setIsSaving(false);

      if (matchResult.error) {
        setStatusMessage(matchResult.error.message);
        return;
      }

      setIsReservationOpen(false);
      setStatusMessage("Turnuva maçı eklendi.");
      await loadTournamentData();
      return;
    }

    const endsAt = addSlotDuration(startsAt, settings);
    const tournamentConflict = findTournamentMatchConflict(
      calendarTournamentMatches,
      reservationForm.court_id,
      startsAt,
      endsAt,
    );
    const reservationConflict = findCourtConflict(
      reservations,
      reservationForm.court_id,
      startsAt,
      endsAt,
    );

    if (tournamentConflict) {
      setStatusMessage(
        `Bu saat ${tournamentConflict.tournament_name} turnuvasındaki bir maçla çakışıyor.`,
      );
      return;
    }

    if (reservationConflict) {
      setStatusMessage(
        "Bu kort ve saat dolu. Takvimi yenileyip başka bir saat seçin.",
      );
      return;
    }

    setIsSaving(true);
    setStatusMessage(null);

    const reservationNote =
      isLessonReservationForm && lessonTrainer
        ? buildReservationLessonNote(reservationForm, lessonTrainer.full_name || lessonTrainer.email)
        : canManageReservations && reservationForm.is_custom
        ? customInfo
        : buildReservationMatchNote(reservationForm);

    try {
      const { error } = await supabase.from("reservations").insert({
        court_id: reservationForm.court_id,
        user_id: canManageReservations ? reservationForm.user_id || user.id : user.id,
        trainer_id: isLessonReservationForm ? lessonTrainer?.id : null,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        note: reservationNote,
        status: "confirmed",
      });

      if (error) {
        setStatusMessage(reservationWriteErrorMessage(error));
        return;
      }
    } catch {
      setStatusMessage(
        "Rezervasyon kaydedilemedi. Bağlantıyı kontrol edip tekrar deneyin.",
      );
      return;
    } finally {
      setIsSaving(false);
    }

    setIsReservationOpen(false);
    setStatusMessage("Rezervasyon eklendi.");
    await loadData(user);
  }

  async function cancelReservation(reservation: Reservation) {
    if (!supabase || !user) {
      return;
    }

    setStatusMessage(null);
    const { error } = await supabase
      .from("reservations")
      .update({ status: "canceled" })
      .eq("id", reservation.id)
      .select("id")
      .single();

    if (error) {
      setStatusMessage(error.message);
      return;
    }

    setStatusMessage("Rezervasyon iptal edildi.");
    await loadData(user);
  }

  async function updateReservation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!supabase || !user || !editingReservation) {
      return;
    }

    const isAdminEdit = isAdmin(profile);
    const isTrainerOwnEdit = !isAdminEdit && canTrainerEditOwnReservation(
      profile, user.id, editingReservation, currentTime,
    );
    const isTrainerLessonEdit = !isAdminEdit && canTrainerManageLessonReservation(
      profile,
      user.id,
      editingReservation,
      currentTime,
    );

    if (!isAdminEdit && !isTrainerOwnEdit && !isTrainerLessonEdit) {
      return;
    }

    if (isTrainerLessonEdit && !isTrainerOwnEdit && !isLessonForm(reservationEditForm)) {
      setStatusMessage("Başkasına ait rezervasyonda yalnızca size atanmış dersi düzenleyebilirsiniz.");
      return;
    }

    const customInfo = normalizeFullName(reservationEditForm.custom_info);
    const isLessonReservationForm = isLessonForm(reservationEditForm);
    const keepsExistingTrainer = Boolean(
      parseReservationLessonNote(editingReservation.note) &&
      reservationEditForm.trainer_id === editingReservation.trainer_id,
    );
    if (isLessonReservationForm && !isAdminEdit &&
        reservationEditForm.trainer_id !== user.id && !keepsExistingTrainer) {
      setStatusMessage("Eğitmenler ders için yalnızca kendi hesaplarını seçebilir.");
      return;
    }
    const lessonTrainer = registeredTrainer(reservationOwnerOptions, isAdminEdit || isTrainerOwnEdit
      ? reservationEditForm.trainer_id : editingReservation.trainer_id ?? "");
    if (isLessonReservationForm && !lessonTrainer) {
      setStatusMessage("Ders için kayıtlı eğitmen listesinden bir eğitmen seçilmeli.");
      return;
    }

    if (
      reservationEditForm.is_custom &&
      !isLessonReservationForm &&
      !customInfo
    ) {
      setStatusMessage("Özel rezervasyon bilgisi girilmeli.");
      return;
    }

    const startsAt = buildLocalDateTime(
      reservationEditForm.date,
      reservationEditForm.start_time,
    );
    const endsAt = addSlotDuration(startsAt, settings);
    if (!isAdminEdit && minimumCalendarDate && startsAt < minimumCalendarDate) {
      setStatusMessage("Eğitmenler en fazla bir ay önceki tarihe kadar rezervasyon düzenleyebilir.");
      return;
    }
    const tournamentConflict = findTournamentMatchConflict(
      calendarTournamentMatches,
      reservationEditForm.court_id,
      startsAt,
      endsAt,
    );

    if (reservationEditForm.status === "confirmed" && tournamentConflict) {
      setStatusMessage(
        `Bu saat ${tournamentConflict.tournament_name} turnuvasındaki bir maçla çakışıyor.`,
      );
      return;
    }

    setIsSaving(true);
    setStatusMessage(null);

    const effectiveOwnerId = isAdminEdit
      ? reservationEditForm.user_id || editingReservation.user_id
      : editingReservation.user_id;
    const reservationNote = isLessonReservationForm && lessonTrainer
      ? buildReservationLessonNote(reservationEditForm, lessonTrainer.full_name || lessonTrainer.email)
      : reservationEditForm.is_custom
        ? customInfo
        : buildReservationMatchNote(reservationEditForm);

    const { error } = await supabase
      .from("reservations")
      .update({
        court_id: reservationEditForm.court_id,
        user_id: effectiveOwnerId,
        trainer_id: isLessonReservationForm ? lessonTrainer?.id : null,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        note: reservationNote,
        status: isAdminEdit
          ? reservationEditForm.status
          : editingReservation.status,
      })
      .eq("id", editingReservation.id)
      .select("id")
      .single();

    setIsSaving(false);

    if (error) {
      setStatusMessage(error.message);
      return;
    }

    setEditingReservation(null);
    setStatusMessage("Rezervasyon güncellendi.");
    await loadData(user);
  }

  async function deleteReservation(reservation: Reservation) {
    if (!supabase || !user || !canDeleteReservation(reservation)) {
      return;
    }

    setStatusMessage(null);
    const { error } = await supabase
      .from("reservations")
      .update({ status: "canceled" })
      .eq("id", reservation.id)
      .select("id")
      .single();

    if (error) {
      setStatusMessage(error.message);
      return;
    }

    setStatusMessage("Rezervasyon silindi.");
    setEditingReservation(null);
    await loadData(user);
  }

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!supabase || !user) {
      return;
    }

    setIsSaving(true);
    setStatusMessage(null);

    const updatedSettings: ClubSettings = {
      ...settingsDraft,
      opening_time: settingsDraft.opening_time,
      closing_time: settingsDraft.closing_time,
      reservation_slot_minutes: Number(settingsDraft.reservation_slot_minutes),
      max_active_reservations: Number(settingsDraft.max_active_reservations),
      default_booking_days_ahead: Number(
        settingsDraft.default_booking_days_ahead,
      ),
      club_member_booking_days_ahead: Number(
        settingsDraft.club_member_booking_days_ahead,
      ),
      cancellation_deadline_hours: Number(
        settingsDraft.cancellation_deadline_hours,
      ),
    };

    const settingsPayload = {
      setting_cancellation_deadline_hours:
        updatedSettings.cancellation_deadline_hours,
      setting_closing_time: updatedSettings.closing_time,
      setting_club_member_booking_days_ahead:
        updatedSettings.club_member_booking_days_ahead,
      setting_default_booking_days_ahead:
        updatedSettings.default_booking_days_ahead,
      setting_max_active_reservations:
        updatedSettings.max_active_reservations,
      setting_opening_time: updatedSettings.opening_time,
      setting_reservation_slot_minutes:
        updatedSettings.reservation_slot_minutes,
    };

    const rpcResult = await supabase.rpc(
      "admin_update_club_settings",
      settingsPayload,
    );
    const updateResult = rpcResult.error
      ? await supabase
          .from("club_settings")
          .update({
            opening_time: updatedSettings.opening_time,
            closing_time: updatedSettings.closing_time,
            reservation_slot_minutes: updatedSettings.reservation_slot_minutes,
            max_active_reservations: updatedSettings.max_active_reservations,
            default_booking_days_ahead:
              updatedSettings.default_booking_days_ahead,
            club_member_booking_days_ahead:
              updatedSettings.club_member_booking_days_ahead,
            cancellation_deadline_hours:
              updatedSettings.cancellation_deadline_hours,
          })
          .eq("id", 1)
      : rpcResult;

    setIsSaving(false);

    if (updateResult.error) {
      setStatusMessage(
        `${updateResult.error.message} Ayarlar kaydolmadıysa Supabase admin ayar SQL'ini çalıştırmak gerekiyor.`,
      );
      return;
    }

    const refreshedSettingsResult = await supabase
      .from("club_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle();

    if (refreshedSettingsResult.error || !refreshedSettingsResult.data) {
      setStatusMessage(
        refreshedSettingsResult.error?.message ??
          "Rezervasyon ayarları kaydedildi ama doğrulama için tekrar okunamadı.",
      );
      return;
    }

    const savedSettings = refreshedSettingsResult.data as ClubSettings;

    if (
      normalizeTime(savedSettings.opening_time) !==
        normalizeTime(updatedSettings.opening_time) ||
      normalizeTime(savedSettings.closing_time) !==
        normalizeTime(updatedSettings.closing_time) ||
      Number(savedSettings.reservation_slot_minutes) !==
        updatedSettings.reservation_slot_minutes ||
      Number(savedSettings.max_active_reservations) !==
        updatedSettings.max_active_reservations ||
      Number(savedSettings.default_booking_days_ahead) !==
        updatedSettings.default_booking_days_ahead ||
      Number(savedSettings.club_member_booking_days_ahead) !==
        updatedSettings.club_member_booking_days_ahead ||
      Number(savedSettings.cancellation_deadline_hours) !==
        updatedSettings.cancellation_deadline_hours
    ) {
      setSettings(savedSettings);
      setSettingsDraft(savedSettings);
      setStatusMessage(
        "Rezervasyon ayarları kaydedilemedi. Supabase admin ayar SQL'ini çalıştırmak gerekiyor.",
      );
      return;
    }

    setSettings(savedSettings);
    setSettingsDraft(savedSettings);
    setStatusMessage("Rezervasyon ayarları güncellendi.");
  }

  async function addCourt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!supabase || !user || !newCourtName.trim()) {
      return;
    }

    const nextDisplayOrder =
      Math.max(0, ...courts.map((court) => Number(court.display_order) || 0)) + 1;
    const insertedCourtDraft = {
      name: newCourtName.trim(),
      display_order: nextDisplayOrder,
      is_active: true,
    };

    const rpcResult = await supabase.rpc("admin_create_court", {
      court_display_order: insertedCourtDraft.display_order,
      court_name: insertedCourtDraft.name,
    });
    const insertResult = rpcResult.error
      ? await supabase.from("courts").insert(insertedCourtDraft).select("*").single()
      : rpcResult;
    const { data, error } = insertResult;

    if (error || !data) {
      setStatusMessage(
        error?.message ??
          "Kort eklenemedi. Supabase admin izin SQL'ini çalıştırmak gerekiyor.",
      );
      return;
    }

    setNewCourtName("");
    setCourts((currentCourts) =>
      [...currentCourts, data as Court].sort(
        (firstCourt, secondCourt) =>
          firstCourt.display_order - secondCourt.display_order,
      ),
    );
    setStatusMessage("Kort eklendi.");
  }

  async function saveCourt(courtId: string) {
    if (!supabase || !user) {
      return;
    }

    const court = courts.find((currentCourt) => currentCourt.id === courtId);

    if (!court) {
      setStatusMessage("Kort bulunamadı.");
      return;
    }

    const updatedCourt: Court = {
      ...court,
      name: court.name,
      display_order: Number(court.display_order),
      is_active: court.is_active,
    };

    const { error } = await supabase
      .from("courts")
      .update({
        name: updatedCourt.name,
        display_order: updatedCourt.display_order,
        is_active: updatedCourt.is_active,
      })
      .eq("id", court.id);

    if (error) {
      setStatusMessage(
        `${error.message} Kort kaydolmadıysa Supabase admin izin SQL'ini çalıştırmak gerekiyor.`,
      );
      return;
    }

    const refreshedCourtResult = await supabase
      .from("courts")
      .select("*")
      .eq("id", court.id)
      .maybeSingle();

    if (refreshedCourtResult.error || !refreshedCourtResult.data) {
      setStatusMessage(
        refreshedCourtResult.error?.message ??
          "Kort güncellendi ama doğrulama için tekrar okunamadı.",
      );
      return;
    }

    const savedCourt = refreshedCourtResult.data as Court;

    if (
      savedCourt.name !== updatedCourt.name ||
      Number(savedCourt.display_order) !== updatedCourt.display_order ||
      savedCourt.is_active !== updatedCourt.is_active
    ) {
      setCourts((currentCourts) =>
        currentCourts
          .map((currentCourt) =>
            currentCourt.id === court.id ? savedCourt : currentCourt,
          )
          .sort(
            (firstCourt, secondCourt) =>
              firstCourt.display_order - secondCourt.display_order,
          ),
      );
      setStatusMessage(
        "Kort ayarı kaydedilemedi. Supabase admin izin SQL'ini çalıştırmak gerekiyor.",
      );
      return;
    }

    setCourts((currentCourts) =>
      currentCourts
        .map((currentCourt) =>
          currentCourt.id === court.id ? savedCourt : currentCourt,
        )
        .sort(
          (firstCourt, secondCourt) =>
            firstCourt.display_order - secondCourt.display_order,
        ),
    );
    setStatusMessage("Kort güncellendi.");
  }

  async function deleteCourt(court: Court) {
    if (!supabase || !user || profile?.app_role !== "super_admin") {
      return;
    }

    const shouldDelete = window.confirm(
      `${court.name} silinsin mi? Bu işlem geri alınamaz.`,
    );

    if (!shouldDelete) {
      return;
    }

    const rpcResult = await supabase.rpc("admin_delete_court", {
      target_court_id: court.id,
    });
    const deleteResult = rpcResult.error
      ? await supabase.from("courts").delete().eq("id", court.id)
      : rpcResult;

    if (deleteResult.error) {
      setStatusMessage(
        `${deleteResult.error.message} Kort silinmediyse Supabase baş admin silme SQL'ini çalıştırmak gerekiyor.`,
      );
      return;
    }

    setCourts((currentCourts) =>
      currentCourts.filter((currentCourt) => currentCourt.id !== court.id),
    );
    setStatusMessage("Kort silindi.");
  }

  async function updateMember(memberId: string, fields: Partial<Profile>) {
    if (!supabase || !user) {
      return;
    }

    const currentMember =
      members.find((member) => member.id === memberId) ??
      (profile?.id === memberId ? profile : null);

    if (!currentMember) {
      setStatusMessage("Üye bulunamadı.");
      return;
    }

    const nextMember: Profile = {
      ...currentMember,
      ...fields,
    };
    const expectedMember: Profile = {
      ...nextMember,
      can_book: Boolean(nextMember.can_book),
      full_name: normalizeNullableFullName(nextMember.full_name),
      is_trainer: Boolean(nextMember.is_trainer),
      reservation_days_ahead: nextMember.reservation_days_ahead ?? null,
      skill_level: nextMember.skill_level ?? "beginner",
    };

    const profileUpdatePayload = {
      profile_app_role: expectedMember.app_role,
      profile_can_book: expectedMember.can_book,
      profile_full_name: expectedMember.full_name,
      profile_id: memberId,
      profile_is_club_member: expectedMember.is_club_member,
      profile_reservation_days_ahead: expectedMember.reservation_days_ahead,
      profile_skill_level: expectedMember.skill_level,
    };
    const rpcResult =
      fields.can_book !== undefined || fields.is_trainer !== undefined
        ? await supabase.rpc("admin_update_profile", {
            ...profileUpdatePayload,
            profile_is_trainer: expectedMember.is_trainer,
          })
        : await supabase.rpc("admin_update_profile", {
            profile_app_role: expectedMember.app_role,
            profile_full_name: expectedMember.full_name,
            profile_id: memberId,
            profile_is_club_member: expectedMember.is_club_member,
            profile_reservation_days_ahead:
              expectedMember.reservation_days_ahead,
            profile_skill_level: expectedMember.skill_level,
          });
    const updateResult = rpcResult.error
      ? await supabase.from("profiles").update(fields).eq("id", memberId)
      : rpcResult;

    if (updateResult.error) {
      setStatusMessage(
        `${updateResult.error.message} Üye kaydolmadıysa Supabase admin ayar SQL'ini çalıştırmak gerekiyor.`,
      );
      return;
    }

    let savedMember = rpcResult.error ? null : (rpcResult.data as Profile | null);

    if (!savedMember) {
      const refreshedMemberResult = await supabase
        .from("profiles")
        .select("*")
        .eq("id", memberId)
        .maybeSingle();

      if (refreshedMemberResult.error || !refreshedMemberResult.data) {
        setStatusMessage(
          refreshedMemberResult.error?.message ??
            "Üye güncellendi ama doğrulama için tekrar okunamadı.",
        );
        return;
      }

      savedMember = refreshedMemberResult.data as Profile;
    }

    if (
      (fields.full_name !== undefined &&
        normalizeNullableFullName(savedMember.full_name) !==
          expectedMember.full_name) ||
      (fields.can_book !== undefined &&
        Boolean(savedMember.can_book) !== Boolean(expectedMember.can_book)) ||
      (fields.skill_level !== undefined &&
        savedMember.skill_level !== expectedMember.skill_level) ||
      (fields.is_club_member !== undefined &&
        savedMember.is_club_member !== expectedMember.is_club_member) ||
      (fields.is_trainer !== undefined &&
        Boolean(savedMember.is_trainer) !== Boolean(expectedMember.is_trainer)) ||
      (fields.reservation_days_ahead !== undefined &&
        (savedMember.reservation_days_ahead ?? null) !==
          expectedMember.reservation_days_ahead) ||
      (fields.app_role !== undefined &&
        savedMember.app_role !== expectedMember.app_role)
    ) {
      setMembers((currentMembers) =>
        currentMembers.map((member) =>
          member.id === memberId ? savedMember : member,
        ),
      );
      if (profile?.id === memberId) {
        setProfile(savedMember);
      }
      setStatusMessage(
        "Üye ayarı kaydedilemedi. Supabase admin ayar SQL'ini çalıştırmak gerekiyor.",
      );
      return;
    }

    setMembers((currentMembers) =>
      currentMembers.map((member) =>
        member.id === memberId ? savedMember : member,
      ),
    );
    if (profile?.id === memberId) {
      setProfile(savedMember);
    }
    setStatusMessage("Üye güncellendi.");
  }

  async function createTournament(draft: TournamentDraft) {
    if (!supabase || !user || !isAdmin(profile)) {
      return false;
    }

    const preparedDraft = prepareTournamentDraft(draft);
    const name = preparedDraft.name;

    if (!name) {
      setStatusMessage("Turnuva adı girilmeli.");
      return false;
    }

    if (
      !Number.isInteger(preparedDraft.match_duration_minutes) ||
      preparedDraft.match_duration_minutes < 15 ||
      preparedDraft.match_duration_minutes > 360
    ) {
      setStatusMessage("Maç süresi 15 ile 360 dakika arasında olmalı.");
      return false;
    }

    if (!preparedDraft.court_ids.length) {
      setStatusMessage("Turnuva için en az bir kort seçilmeli.");
      return false;
    }

    if (
      preparedDraft.group_stage_end_date < preparedDraft.group_stage_start_date ||
      preparedDraft.finals_start_date <= preparedDraft.group_stage_end_date ||
      preparedDraft.finals_end_date < preparedDraft.finals_start_date
    ) {
      setStatusMessage("Turnuva tarih aralıkları sıralı olmalı.");
      return false;
    }

    const scoringRulesError = getTournamentScoringRulesError(preparedDraft);

    if (scoringRulesError) {
      setStatusMessage(scoringRulesError);
      return false;
    }

    const structureError = getTournamentDraftStructureError(preparedDraft);

    if (structureError) {
      setStatusMessage(structureError);
      return false;
    }

    setIsSaving(true);
    setStatusMessage(null);
    let createdTournamentId: string | null = null;

    try {
      const tournamentResult = await supabase
        .from("tournaments")
        .insert({
          color: preparedDraft.color,
          best_of_sets: preparedDraft.best_of_sets,
          created_by: user.id,
          deciding_match_tiebreak_points:
            preparedDraft.deciding_match_tiebreak_points,
          deciding_set_type: preparedDraft.deciding_set_type,
          finals_end_date: preparedDraft.finals_end_date,
          finals_start_date: preparedDraft.finals_start_date,
          group_stage_end_date: preparedDraft.group_stage_end_date,
          group_stage_start_date: preparedDraft.group_stage_start_date,
          is_active: preparedDraft.is_active,
          match_duration_minutes: preparedDraft.match_duration_minutes,
          name,
          set_games_to_win: preparedDraft.set_games_to_win,
          set_tiebreak_points: preparedDraft.set_tiebreak_points,
        })
        .select("*")
        .single();

      if (tournamentResult.error || !tournamentResult.data) {
        throw new Error(
          tournamentResult.error?.message ?? "Turnuva oluşturulamadı.",
        );
      }

      createdTournamentId = (tournamentResult.data as Tournament).id;

      const courtResult = await supabase.from("tournament_courts").insert(
        preparedDraft.court_ids.map((courtId) => ({
          court_id: courtId,
          tournament_id: createdTournamentId,
        })),
      );

      if (courtResult.error) {
        throw new Error(courtResult.error.message);
      }

      const playerResult = await supabase
        .from("tournament_players")
        .insert(
          preparedDraft.players.map((player, playerIndex) => ({
            display_name: player.display_name,
            display_order: playerIndex + 1,
            tournament_id: createdTournamentId,
          })),
        )
        .select("*");

      if (playerResult.error || !playerResult.data) {
        throw new Error(
          playerResult.error?.message ?? "Oyuncular oluşturulamadı.",
        );
      }

      const playerIdsByClientId = new Map(
        preparedDraft.players.map((player, index) => [
          player.client_id,
          (playerResult.data as TournamentPlayer[]).find(
            (savedPlayer) => savedPlayer.display_order === index + 1,
          )?.id ?? "",
        ]),
      );

      for (const [categoryIndex, categoryDraft] of preparedDraft.categories.entries()) {
        const categoryResult = await supabase
          .from("tournament_categories")
          .insert({
            display_order: categoryIndex + 1,
            group_count: categoryDraft.groups.length,
            group_size: categoryDraft.group_size,
            name: categoryDraft.name,
            tournament_id: createdTournamentId,
          })
          .select("*")
          .single();

        if (categoryResult.error || !categoryResult.data) {
          throw new Error(
            categoryResult.error?.message ?? "Kategori oluşturulamadı.",
          );
        }

        const category = categoryResult.data as TournamentCategory;
        const groupResult = await supabase
          .from("tournament_groups")
          .insert(
            categoryDraft.groups.map((group, groupIndex) => ({
              category_id: category.id,
              display_order: groupIndex + 1,
              name: group.name,
            })),
          )
          .select("*");

        if (groupResult.error || !groupResult.data) {
          throw new Error(
            groupResult.error?.message ?? "Turnuva grupları oluşturulamadı.",
          );
        }

        const groupsByClientId = new Map(
          categoryDraft.groups.map((group, index) => [
            group.client_id,
            (groupResult.data as TournamentGroup[]).find(
              (savedGroup) => savedGroup.display_order === index + 1,
            ),
          ]),
        );

        for (const groupDraft of categoryDraft.groups) {
          const group = groupsByClientId.get(groupDraft.client_id);

          if (!group) {
            throw new Error("Turnuva grubu bulunamadı.");
          }

          const entryResult = await supabase
            .from("tournament_entries")
            .insert(
              groupDraft.entries.map((entry, entryIndex) => ({
                category_id: category.id,
                display_order: entryIndex + 1,
                group_id: group.id,
              })),
            )
            .select("*");

          if (entryResult.error || !entryResult.data) {
            throw new Error(
              entryResult.error?.message ?? "Grup katılımcıları oluşturulamadı.",
            );
          }

          const entryPlayerRows = groupDraft.entries.flatMap((entry, entryIndex) => {
            const savedEntry = (entryResult.data as TournamentEntry[]).find(
              (item) => item.display_order === entryIndex + 1,
            );
            const firstPlayerId = playerIdsByClientId.get(
              entry.player1_client_id,
            );
            const secondPlayerId = entry.player2_client_id
              ? playerIdsByClientId.get(entry.player2_client_id)
              : null;

            if (!savedEntry || !firstPlayerId) {
              throw new Error("Katılımcı oyuncu bağlantısı kurulamadı.");
            }

            return [
              {
                entry_id: savedEntry.id,
                player_id: firstPlayerId,
                position: 1,
              },
              ...(secondPlayerId
                ? [
                    {
                      entry_id: savedEntry.id,
                      player_id: secondPlayerId,
                      position: 2,
                    },
                  ]
                : []),
            ];
          });
          const entryPlayersResult = await supabase
            .from("tournament_entry_players")
            .insert(entryPlayerRows);

          if (entryPlayersResult.error) {
            throw new Error(entryPlayersResult.error.message);
          }
        }
      }

      await loadTournamentData();
      setSelectedTournamentId(createdTournamentId);
      setStatusMessage(`${name} turnuvası oluşturuldu.`);
      return true;
    } catch (error) {
      if (createdTournamentId) {
        await supabase.from("tournaments").delete().eq("id", createdTournamentId);
      }

      setStatusMessage(
        error instanceof Error
          ? error.message
          : "Turnuva oluşturulurken bir hata oluştu.",
      );
      return false;
    } finally {
      setIsSaving(false);
    }
  }

  async function updateTournament(
    tournamentId: string,
    draft: TournamentDraft,
  ) {
    if (!supabase || !canManageTournament(tournamentId)) {
      return null;
    }

    const tournament = tournaments.find((item) => item.id === tournamentId);
    const preparedDraft = prepareTournamentDraft(draft);
    const name = preparedDraft.name;

    if (!tournament || !name) {
      setStatusMessage("Düzenlenecek turnuva bulunamadı.");
      return null;
    }

    if (
      !Number.isInteger(preparedDraft.match_duration_minutes) ||
      preparedDraft.match_duration_minutes < 15 ||
      preparedDraft.match_duration_minutes > 360
    ) {
      setStatusMessage("Maç süresi 15 ile 360 dakika arasında olmalı.");
      return null;
    }

    if (!preparedDraft.court_ids.length) {
      setStatusMessage("Turnuva için en az bir kort seçilmeli.");
      return null;
    }

    if (
      preparedDraft.group_stage_end_date <
        preparedDraft.group_stage_start_date ||
      preparedDraft.finals_start_date <=
        preparedDraft.group_stage_end_date ||
      preparedDraft.finals_end_date < preparedDraft.finals_start_date
    ) {
      setStatusMessage("Turnuva tarih aralıkları sıralı olmalı.");
      return null;
    }

    const scoringRulesError = getTournamentScoringRulesError(preparedDraft);

    if (scoringRulesError) {
      setStatusMessage(scoringRulesError);
      return null;
    }

    const structureError = getTournamentDraftStructureError(preparedDraft);

    if (structureError) {
      setStatusMessage(structureError);
      return null;
    }

    const retainedCategoryDraftIds = new Set(
      preparedDraft.categories.flatMap((category) =>
        category.id ? [category.id] : [],
      ),
    );
    const removedCategoryWithMatches = tournament.categories.find(
      (category) =>
        !retainedCategoryDraftIds.has(category.id) &&
        tournament.matches.some((match) => match.category_id === category.id),
    );

    if (removedCategoryWithMatches) {
      setStatusMessage(
        removedCategoryWithMatches.name +
          " kategorisinin maçları olduğu için kategori kaldırılamaz.",
      );
      return null;
    }

    const retainedGroupDraftIds = new Set(
      preparedDraft.categories.flatMap((category) =>
        category.groups.flatMap((group) => (group.id ? [group.id] : [])),
      ),
    );
    const removedGroupWithMatches = tournament.groups.find(
      (group) =>
        !retainedGroupDraftIds.has(group.id) &&
        tournament.matches.some((match) => match.group_id === group.id),
    );

    if (removedGroupWithMatches) {
      setStatusMessage(
        "Grup " +
          removedGroupWithMatches.name +
          " maçları olduğu için kaldırılamaz.",
      );
      return null;
    }

    const retainedEntryDraftIds = new Set(
      preparedDraft.categories.flatMap((category) =>
        category.groups.flatMap((group) =>
          group.entries.flatMap((entry) => (entry.id ? [entry.id] : [])),
        ),
      ),
    );
    const removedEntryWithMatches = tournament.participants.find(
      (participant) =>
        !retainedEntryDraftIds.has(participant.id) &&
        tournament.matches.some(
          (match) =>
            match.player1_entry_id === participant.id ||
            match.player2_entry_id === participant.id,
        ),
    );

    if (removedEntryWithMatches) {
      setStatusMessage(
        removedEntryWithMatches.display_name +
          " maçları olduğu için kaldırılamaz; oyuncularını değiştirebilirsiniz.",
      );
      return null;
    }

    setIsSaving(true);
    setStatusMessage(null);

    try {
      let didChange = false;
      const tournamentUpdates: Partial<
        Pick<
          Tournament,
          | "finals_end_date"
          | "finals_start_date"
          | "best_of_sets"
          | "color"
          | "deciding_match_tiebreak_points"
          | "deciding_set_type"
          | "group_stage_end_date"
          | "group_stage_start_date"
          | "is_active"
          | "match_duration_minutes"
          | "name"
          | "set_games_to_win"
          | "set_tiebreak_points"
        >
      > = {};

      if (tournament.color !== preparedDraft.color) {
        tournamentUpdates.color = preparedDraft.color;
      }
      if (tournament.best_of_sets !== preparedDraft.best_of_sets) {
        tournamentUpdates.best_of_sets = preparedDraft.best_of_sets;
      }
      if (tournament.set_games_to_win !== preparedDraft.set_games_to_win) {
        tournamentUpdates.set_games_to_win = preparedDraft.set_games_to_win;
      }
      if (
        tournament.set_tiebreak_points !== preparedDraft.set_tiebreak_points
      ) {
        tournamentUpdates.set_tiebreak_points =
          preparedDraft.set_tiebreak_points;
      }
      if (tournament.deciding_set_type !== preparedDraft.deciding_set_type) {
        tournamentUpdates.deciding_set_type = preparedDraft.deciding_set_type;
      }
      if (
        tournament.deciding_match_tiebreak_points !==
        preparedDraft.deciding_match_tiebreak_points
      ) {
        tournamentUpdates.deciding_match_tiebreak_points =
          preparedDraft.deciding_match_tiebreak_points;
      }
      if (tournament.name !== name) {
        tournamentUpdates.name = name;
      }
      if (
        tournament.match_duration_minutes !==
        preparedDraft.match_duration_minutes
      ) {
        tournamentUpdates.match_duration_minutes =
          preparedDraft.match_duration_minutes;
      }
      if (
        tournament.group_stage_start_date !==
        preparedDraft.group_stage_start_date
      ) {
        tournamentUpdates.group_stage_start_date =
          preparedDraft.group_stage_start_date;
      }
      if (
        tournament.group_stage_end_date !== preparedDraft.group_stage_end_date
      ) {
        tournamentUpdates.group_stage_end_date =
          preparedDraft.group_stage_end_date;
      }
      if (tournament.finals_start_date !== preparedDraft.finals_start_date) {
        tournamentUpdates.finals_start_date = preparedDraft.finals_start_date;
      }
      if (tournament.finals_end_date !== preparedDraft.finals_end_date) {
        tournamentUpdates.finals_end_date = preparedDraft.finals_end_date;
      }
      if (tournament.is_active !== preparedDraft.is_active) {
        tournamentUpdates.is_active = preparedDraft.is_active;
      }

      if (Object.keys(tournamentUpdates).length) {
        const tournamentResult = await supabase
          .from("tournaments")
          .update(tournamentUpdates)
          .eq("id", tournamentId);

        if (tournamentResult.error) {
          throw new Error(tournamentResult.error.message);
        }
        didChange = true;
      }

      const currentCourtIds = new Set(
        tournament.courts.map((court) => court.court_id),
      );
      const nextCourtIds = new Set(preparedDraft.court_ids);
      const courtIdsToDelete = [...currentCourtIds].filter(
        (courtId) => !nextCourtIds.has(courtId),
      );
      const courtIdsToInsert = preparedDraft.court_ids.filter(
        (courtId) => !currentCourtIds.has(courtId),
      );

      if (courtIdsToDelete.length) {
        const deleteCourtsResult = await supabase
          .from("tournament_courts")
          .delete()
          .eq("tournament_id", tournamentId)
          .in("court_id", courtIdsToDelete);

        if (deleteCourtsResult.error) {
          throw new Error(deleteCourtsResult.error.message);
        }
        didChange = true;
      }

      if (courtIdsToInsert.length) {
        const insertCourtsResult = await supabase
          .from("tournament_courts")
          .insert(
            courtIdsToInsert.map((courtId) => ({
              court_id: courtId,
              tournament_id: tournamentId,
            })),
          );

        if (insertCourtsResult.error) {
          throw new Error(insertCourtsResult.error.message);
        }
        didChange = true;
      }

      const currentPlayersById = new Map(
        tournament.players.map((player) => [player.id, player]),
      );
      const currentCategoriesById = new Map(
        tournament.categories.map((category) => [category.id, category]),
      );
      const currentGroupsById = new Map(
        tournament.groups.map((group) => [group.id, group]),
      );
      const currentEntriesById = new Map(
        tournament.participants.map((participant) => [
          participant.id,
          participant,
        ]),
      );
      const playerIdsByClientId = new Map<string, string>();
      const retainedPlayerIds = new Set<string>();

      for (const [playerIndex, playerDraft] of preparedDraft.players.entries()) {
        if (playerDraft.id) {
          const currentPlayer = currentPlayersById.get(playerDraft.id);

          if (!currentPlayer) {
            throw new Error("Düzenlenecek oyuncu bulunamadı.");
          }

          const playerUpdates: Partial<
            Pick<TournamentPlayer, "display_name" | "display_order">
          > = {};

          if (currentPlayer.display_name !== playerDraft.display_name) {
            playerUpdates.display_name = playerDraft.display_name;
          }
          if (currentPlayer.display_order !== playerIndex + 1) {
            playerUpdates.display_order = playerIndex + 1;
          }

          if (Object.keys(playerUpdates).length) {
            const playerResult = await supabase
              .from("tournament_players")
              .update(playerUpdates)
              .eq("id", playerDraft.id)
              .eq("tournament_id", tournamentId);

            if (playerResult.error) {
              throw new Error(playerResult.error.message);
            }
            didChange = true;
          }

          playerIdsByClientId.set(playerDraft.client_id, playerDraft.id);
          retainedPlayerIds.add(playerDraft.id);
        } else {
          const playerResult = await supabase
            .from("tournament_players")
            .insert({
              display_name: playerDraft.display_name,
              display_order: playerIndex + 1,
              tournament_id: tournamentId,
            })
            .select("*")
            .single();

          if (playerResult.error || !playerResult.data) {
            throw new Error(
              playerResult.error?.message ?? "Oyuncu eklenemedi.",
            );
          }

          const savedPlayer = playerResult.data as TournamentPlayer;
          playerIdsByClientId.set(playerDraft.client_id, savedPlayer.id);
          retainedPlayerIds.add(savedPlayer.id);
          didChange = true;
        }
      }

      const retainedCategoryIds = new Set<string>();
      const retainedGroupIds = new Set<string>();
      const retainedEntryIds = new Set<string>();
      const categoryIdsByClientId = new Map<string, string>();
      const groupIdsByClientId = new Map<string, string>();
      const entryIdsByClientId = new Map<string, string>();

      for (const [
        categoryIndex,
        categoryDraft,
      ] of preparedDraft.categories.entries()) {
        let categoryId = categoryDraft.id ?? null;

        if (categoryDraft.id) {
          const currentCategory = currentCategoriesById.get(categoryDraft.id);

          if (!currentCategory) {
            throw new Error("Düzenlenecek kategori bulunamadı.");
          }

          const categoryUpdates: Partial<
            Pick<
              TournamentCategory,
              "display_order" | "group_count" | "group_size" | "name"
            >
          > = {};

          if (currentCategory.display_order !== categoryIndex + 1) {
            categoryUpdates.display_order = categoryIndex + 1;
          }
          if (currentCategory.group_count !== categoryDraft.groups.length) {
            categoryUpdates.group_count = categoryDraft.groups.length;
          }
          if (currentCategory.group_size !== categoryDraft.group_size) {
            categoryUpdates.group_size = categoryDraft.group_size;
          }
          if (currentCategory.name !== categoryDraft.name) {
            categoryUpdates.name = categoryDraft.name;
          }

          if (Object.keys(categoryUpdates).length) {
            const categoryResult = await supabase
              .from("tournament_categories")
              .update(categoryUpdates)
              .eq("id", categoryDraft.id)
              .eq("tournament_id", tournamentId);

            if (categoryResult.error) {
              throw new Error(categoryResult.error.message);
            }
            didChange = true;
          }
        } else {
          const categoryResult = await supabase
            .from("tournament_categories")
            .insert({
              display_order: categoryIndex + 1,
              group_count: categoryDraft.groups.length,
              group_size: categoryDraft.group_size,
              name: categoryDraft.name,
              tournament_id: tournamentId,
            })
            .select("*")
            .single();

          if (categoryResult.error || !categoryResult.data) {
            throw new Error(
              categoryResult.error?.message ?? "Kategori oluşturulamadı.",
            );
          }

          categoryId = (categoryResult.data as TournamentCategory).id;
          didChange = true;
        }

        if (!categoryId) {
          throw new Error("Kategori kaydı bulunamadı.");
        }
        retainedCategoryIds.add(categoryId);
        categoryIdsByClientId.set(categoryDraft.client_id, categoryId);

        for (const [groupIndex, groupDraft] of categoryDraft.groups.entries()) {
          let groupId = groupDraft.id ?? null;

          if (groupDraft.id) {
            const currentGroup = currentGroupsById.get(groupDraft.id);

            if (!currentGroup) {
              throw new Error("Düzenlenecek turnuva grubu bulunamadı.");
            }

            const groupUpdates: Partial<
              Pick<TournamentGroup, "category_id" | "display_order" | "name">
            > = {};

            if (currentGroup.category_id !== categoryId) {
              groupUpdates.category_id = categoryId;
            }
            if (currentGroup.display_order !== groupIndex + 1) {
              groupUpdates.display_order = groupIndex + 1;
            }
            if (currentGroup.name !== groupDraft.name) {
              groupUpdates.name = groupDraft.name;
            }

            if (Object.keys(groupUpdates).length) {
              const groupResult = await supabase
                .from("tournament_groups")
                .update(groupUpdates)
                .eq("id", groupDraft.id);

              if (groupResult.error) {
                throw new Error(groupResult.error.message);
              }
              didChange = true;
            }
          } else {
            const groupResult = await supabase
              .from("tournament_groups")
              .insert({
                category_id: categoryId,
                display_order: groupIndex + 1,
                name: groupDraft.name,
              })
              .select("*")
              .single();

            if (groupResult.error || !groupResult.data) {
              throw new Error(
                groupResult.error?.message ?? "Turnuva grubu eklenemedi.",
              );
            }

            groupId = (groupResult.data as TournamentGroup).id;
            didChange = true;
          }

          if (!groupId) {
            throw new Error("Turnuva grubu bulunamadı.");
          }
          retainedGroupIds.add(groupId);
          groupIdsByClientId.set(groupDraft.client_id, groupId);

          for (const [entryIndex, entryDraft] of groupDraft.entries.entries()) {
            let entryId = entryDraft.id ?? null;
            let entryWasCreated = false;

            if (entryDraft.id) {
              const currentEntry = currentEntriesById.get(entryDraft.id);

              if (!currentEntry) {
                throw new Error("Düzenlenecek grup katılımcısı bulunamadı.");
              }

              const entryUpdates: Partial<
                Pick<
                  TournamentEntry,
                  "category_id" | "display_order" | "group_id"
                >
              > = {};

              if (currentEntry.category_id !== categoryId) {
                entryUpdates.category_id = categoryId;
              }
              if (currentEntry.display_order !== entryIndex + 1) {
                entryUpdates.display_order = entryIndex + 1;
              }
              if (currentEntry.group_id !== groupId) {
                entryUpdates.group_id = groupId;
              }

              if (Object.keys(entryUpdates).length) {
                const entryResult = await supabase
                  .from("tournament_entries")
                  .update(entryUpdates)
                  .eq("id", entryDraft.id);

                if (entryResult.error) {
                  throw new Error(entryResult.error.message);
                }
                didChange = true;
              }
            } else {
              const entryResult = await supabase
                .from("tournament_entries")
                .insert({
                  category_id: categoryId,
                  display_order: entryIndex + 1,
                  group_id: groupId,
                })
                .select("*")
                .single();

              if (entryResult.error || !entryResult.data) {
                throw new Error(
                  entryResult.error?.message ??
                    "Grup katılımcısı eklenemedi.",
                );
              }

              entryId = (entryResult.data as TournamentEntry).id;
              entryWasCreated = true;
              didChange = true;
            }

            if (!entryId) {
              throw new Error("Grup katılımcısı bulunamadı.");
            }
            retainedEntryIds.add(entryId);
            entryIdsByClientId.set(entryDraft.client_id, entryId);

            const firstPlayerId = playerIdsByClientId.get(
              entryDraft.player1_client_id,
            );
            const secondPlayerId = entryDraft.player2_client_id
              ? playerIdsByClientId.get(entryDraft.player2_client_id)
              : null;

            if (!firstPlayerId) {
              throw new Error("Katılımcının ilk oyuncusu bulunamadı.");
            }

            const nextEntryPlayerIds = [
              firstPlayerId,
              ...(secondPlayerId ? [secondPlayerId] : []),
            ];
            const currentEntryPlayerIds = entryDraft.id
              ? currentEntriesById.get(entryDraft.id)?.player_ids ?? []
              : [];
            const entryPlayersChanged =
              entryWasCreated ||
              currentEntryPlayerIds.length !== nextEntryPlayerIds.length ||
              currentEntryPlayerIds.some(
                (playerId, index) => playerId !== nextEntryPlayerIds[index],
              );

            if (entryPlayersChanged) {
              if (!entryWasCreated) {
                const deleteEntryPlayersResult = await supabase
                  .from("tournament_entry_players")
                  .delete()
                  .eq("entry_id", entryId);

                if (deleteEntryPlayersResult.error) {
                  throw new Error(deleteEntryPlayersResult.error.message);
                }
              }

              const entryPlayersResult = await supabase
                .from("tournament_entry_players")
                .insert(
                  nextEntryPlayerIds.map((playerId, index) => ({
                    entry_id: entryId,
                    player_id: playerId,
                    position: index + 1,
                  })),
                );

              if (entryPlayersResult.error) {
                throw new Error(entryPlayersResult.error.message);
              }
              didChange = true;
            }
          }
        }
      }

      const entryIdsToDelete = tournament.participants
        .filter((participant) => !retainedEntryIds.has(participant.id))
        .map((participant) => participant.id);

      if (entryIdsToDelete.length) {
        const deleteEntriesResult = await supabase
          .from("tournament_entries")
          .delete()
          .in("id", entryIdsToDelete);

        if (deleteEntriesResult.error) {
          throw new Error(deleteEntriesResult.error.message);
        }
        didChange = true;
      }

      const groupIdsToDelete = tournament.groups
        .filter((group) => !retainedGroupIds.has(group.id))
        .map((group) => group.id);

      if (groupIdsToDelete.length) {
        const deleteGroupsResult = await supabase
          .from("tournament_groups")
          .delete()
          .in("id", groupIdsToDelete);

        if (deleteGroupsResult.error) {
          throw new Error(deleteGroupsResult.error.message);
        }
        didChange = true;
      }

      const categoryIdsToDelete = tournament.categories
        .filter((category) => !retainedCategoryIds.has(category.id))
        .map((category) => category.id);

      if (categoryIdsToDelete.length) {
        const deleteCategoriesResult = await supabase
          .from("tournament_categories")
          .delete()
          .in("id", categoryIdsToDelete);

        if (deleteCategoriesResult.error) {
          throw new Error(deleteCategoriesResult.error.message);
        }
        didChange = true;
      }

      const playerIdsToDelete = tournament.players
        .filter((player) => !retainedPlayerIds.has(player.id))
        .map((player) => player.id);

      if (playerIdsToDelete.length) {
        const deletePlayersResult = await supabase
          .from("tournament_players")
          .delete()
          .in("id", playerIdsToDelete);

        if (deletePlayersResult.error) {
          throw new Error(deletePlayersResult.error.message);
        }
        didChange = true;
      }

      const savedDraft: TournamentDraft = {
        ...preparedDraft,
        players: preparedDraft.players.map((player) => ({
          ...player,
          id: playerIdsByClientId.get(player.client_id) ?? player.id,
        })),
        categories: preparedDraft.categories.map((category) => ({
          ...category,
          id: categoryIdsByClientId.get(category.client_id) ?? category.id,
          groups: category.groups.map((group) => ({
            ...group,
            id: groupIdsByClientId.get(group.client_id) ?? group.id,
            entries: group.entries.map((entry) => ({
              ...entry,
              id: entryIdsByClientId.get(entry.client_id) ?? entry.id,
            })),
          })),
        })),
      };

      if (didChange) {
        await loadTournamentData();
        setStatusMessage(name + " turnuvasında değişen bilgiler kaydedildi.");
      } else {
        setStatusMessage("Kaydedilecek bir değişiklik yok.");
      }

      return savedDraft;
    } catch (error) {
      setStatusMessage(
        error instanceof Error
          ? error.message
          : "Turnuva güncellenirken bir hata oluştu.",
      );
      return null;
    } finally {
      setIsSaving(false);
    }
  }

  function openTournamentMatchEditor(match: TournamentMatch) {
    if (!canManageTournament(match.tournament_id)) {
      return;
    }

    const tournament = tournaments.find(
      (item) => item.id === match.tournament_id,
    );

    if (!tournament) {
      setStatusMessage("Turnuva bulunamadı.");
      return;
    }

    const startsAt = new Date(match.starts_at);
    const roundSelection = inferTournamentRoundSelection(tournament, match);
    setEditingTournamentMatch(match);
    setTournamentMatchEditForm({
      category_id: match.category_id,
      court_id: match.court_id ?? "",
      date: dateInputValue(startsAt),
      group_id: match.group_id ?? "",
      phase: roundSelection.phase,
      bracket_match_id: roundSelection.bracketId,
      player1_name: match.player1_name,
      player2_name: match.player2_name,
      start_time: formatTime(startsAt),
      status: match.status,
      score_entered: match.score_entered,
      is_walkover: match.is_walkover,
      is_retired: Boolean(match.is_retired),
      winner_entry_id: match.winner_entry_id ?? "",
      score_sets: initialTournamentScoreSetForms(tournament, match),
    });
  }

  async function updateTournamentMatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!supabase || !editingTournamentMatch || !canManageTournament(editingTournamentMatch.tournament_id)) {
      return;
    }

    const tournament = tournaments.find(
      (item) => item.id === editingTournamentMatch.tournament_id,
    );
    const player1Name = normalizeFullName(tournamentMatchEditForm.player1_name);
    const player2Name = normalizeFullName(tournamentMatchEditForm.player2_name);
    const startsAt = buildLocalDateTime(
      tournamentMatchEditForm.date,
      tournamentMatchEditForm.start_time,
    );
    const category = tournament?.categories.find(
      (item) => item.id === tournamentMatchEditForm.category_id,
    );
    const group = tournament?.groups.find(
      (item) =>
        item.id === tournamentMatchEditForm.group_id &&
        item.category_id === category?.id,
    );
    const allowedCourtIds = new Set(
      tournament?.courts.map((court) => court.court_id) ?? [],
    );
    const availableEntries =
      tournament?.participants.filter(
        (participant) =>
          participant.category_id === category?.id &&
          (!group || participant.group_id === group.id),
      ) ?? [];
    const player1Entry = availableEntries.find(
      (participant) =>
        normalizeFullName(participant.display_name) === player1Name,
    );
    const player2Entry = availableEntries.find(
      (participant) =>
        normalizeFullName(participant.display_name) === player2Name,
    );

    if (
      !tournament ||
      !category ||
      !player1Name ||
      !player2Name ||
      !player1Entry ||
      !player2Entry ||
      player1Entry.id === player2Entry.id
    ) {
      setStatusMessage("Maç bilgileri eksik veya turnuva bulunamadı.");
      return;
    }

    if (!tournamentMatchEditForm.court_id || !allowedCourtIds.has(tournamentMatchEditForm.court_id)) {
      setStatusMessage("Turnuvada kullanılabilen bir kort seçilmeli.");
      return;
    }

    const roundError = validateTournamentRoundSelection(tournament, category.id,
      tournamentMatchEditForm.phase, tournamentMatchEditForm.bracket_match_id,
      [player1Entry.id, player2Entry.id], editingTournamentMatch.id);
    if (tournamentMatchEditForm.status !== "canceled" && roundError) {
      setStatusMessage(roundError);
      return;
    }
    if (tournamentMatchEditForm.phase === "group" && !group) {
      setStatusMessage("Grup seçilmeli.");
      return;
    }

    const endsAt = addMinutes(startsAt, tournament.match_duration_minutes);
    const scoreSets: TournamentScoreSet[] = [];
    let winnerEntryId: string | null = null;
    let isWalkover = false;
    let isRetired = false;
    let nextStatus = tournamentMatchEditForm.status;

    if (tournamentMatchEditForm.score_entered) {
      nextStatus = "completed";
      isWalkover = tournamentMatchEditForm.is_walkover;
      isRetired = tournamentMatchEditForm.is_retired && !isWalkover;

      if (isWalkover || isRetired) {
        if (
          tournamentMatchEditForm.winner_entry_id !== player1Entry.id &&
          tournamentMatchEditForm.winner_entry_id !== player2Entry.id
        ) {
          setStatusMessage(isRetired
            ? "Terk sonucunda kazanan oyuncu veya takım seçilmeli."
            : "Walk Over kazanan oyuncu veya takım seçilmeli.");
          return;
        }

        winnerEntryId = tournamentMatchEditForm.winner_entry_id;
      }
      if (!isWalkover) {
        const scoreSetForms = tournamentScoreSetFormsForResult(
          tournamentMatchEditForm.score_sets,
          tournament.best_of_sets,
          isRetired,
        );
        for (const [setIndex, scoreSetForm] of scoreSetForms.entries()) {
          const player1Score = parseScoreValue(scoreSetForm.player1_score);
          const player2Score = parseScoreValue(scoreSetForm.player2_score);

          if (player1Score === null || player2Score === null) {
            setStatusMessage(`${setIndex + 1}. set skorları eksik veya geçersiz.`);
            return;
          }

          const player1Tiebreak = parseScoreValue(
            scoreSetForm.player1_tiebreak,
          );
          const player2Tiebreak = parseScoreValue(
            scoreSetForm.player2_tiebreak,
          );

          if (
            (player1Tiebreak === null) !== (player2Tiebreak === null) ||
            (scoreSetForm.player1_tiebreak.trim() !== "" && player1Tiebreak === null) ||
            (scoreSetForm.player2_tiebreak.trim() !== "" && player2Tiebreak === null)
          ) {
            setStatusMessage(
              `${setIndex + 1}. set için iki tie-break puanı da girilmeli.`,
            );
            return;
          }

          scoreSets.push({
            player1_score: player1Score,
            player1_tiebreak: player1Tiebreak,
            player2_score: player2Score,
            player2_tiebreak: player2Tiebreak,
            set_number: setIndex + 1,
            type: tournamentSetType(tournament, setIndex),
          });
        }

        const scoreValidation = validateTournamentScore(tournament, scoreSets, {
          retiredWinnerSide: isRetired
            ? winnerEntryId === player1Entry.id ? 1 : 2
            : undefined,
        });

        if (scoreValidation.error || !scoreValidation.winnerSide) {
          setStatusMessage(
            scoreValidation.error ?? "Maç kazananı skorlarla belirlenemedi.",
          );
          return;
        }

        winnerEntryId =
          scoreValidation.winnerSide === 1
            ? player1Entry.id
            : player2Entry.id;
      }
    }

    if (tournamentOccupancyChanged(editingTournamentMatch, {
      ...editingTournamentMatch,
      court_id: tournamentMatchEditForm.court_id,
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
      status: nextStatus,
    })) {
      const matchConflict = findCourtConflict(
        tournaments.flatMap((item) => item.matches),
        tournamentMatchEditForm.court_id, startsAt, endsAt, editingTournamentMatch.id,
      );
      if (matchConflict) {
        setStatusMessage("Bu kort ve saat aralığı başka bir turnuva maçıyla çakışıyor.");
        return;
      }
      if (tournament.is_active && findCourtConflict(
        reservations.filter((reservation) => reservation.status === "confirmed"),
        tournamentMatchEditForm.court_id, startsAt, endsAt,
      )) {
        setStatusMessage("Bu kort ve saat aralığı mevcut bir rezervasyonla çakışıyor.");
        return;
      }
    }

    setIsSaving(true);
    setStatusMessage(null);
    const matchResult = await supabase
      .from("tournament_matches")
      .update({
        category_id: category.id,
        court_id: tournamentMatchEditForm.court_id,
        ends_at: endsAt.toISOString(),
        group_id: group?.id ?? null,
        phase: tournamentMatchEditForm.phase,
        bracket_match_id: tournamentMatchEditForm.bracket_match_id || null,
        round_label: tournamentMatchEditForm.phase === "group" ? null : TOURNAMENT_ROUND_LABELS[tournamentMatchEditForm.phase],
        player1_name: player1Name,
        player1_entry_id: player1Entry.id,
        player2_name: player2Name,
        player2_entry_id: player2Entry.id,
        starts_at: startsAt.toISOString(),
        status: nextStatus,
        score_entered: tournamentMatchEditForm.score_entered,
        score_sets: scoreSets,
        is_walkover: isWalkover,
        is_retired: isRetired,
        winner_entry_id: winnerEntryId,
      })
      .eq("id", editingTournamentMatch.id)
      .eq("tournament_id", editingTournamentMatch.tournament_id);

    if (matchResult.error) {
      setStatusMessage(matchResult.error.message);
      setIsSaving(false);
      return;
    }

    await loadTournamentData();
    setEditingTournamentMatch(null);
    setIsSaving(false);
    setStatusMessage("Turnuva maçı güncellendi.");
  }

  async function deleteTournamentMatch(match: TournamentMatch) {
    if (!supabase || !canManageTournament(match.tournament_id)) {
      return;
    }

    setIsSaving(true);
    setStatusMessage(null);
    const { error } = await supabase
      .from("tournament_matches")
      .update({
        is_walkover: false,
        is_retired: false,
        score_entered: false,
        score_sets: [],
        status: "canceled",
        winner_entry_id: null,
      })
      .eq("id", match.id)
      .eq("tournament_id", match.tournament_id);

    setIsSaving(false);

    if (error) {
      setStatusMessage(error.message);
      return;
    }

    setEditingTournamentMatch(null);
    setStatusMessage("Turnuva maçı silindi.");
    await loadTournamentData();
  }

  function moveCalendar(direction: -1 | 1) {
    setSelectedDate((current) => {
      const nextDate =
        calendarView === "day"
          ? addDays(current, direction)
          : calendarView === "week"
            ? addWeeks(current, direction)
            : addMonths(current, direction);

      if (minimumCalendarDate && startOfDay(nextDate) < minimumCalendarDate) {
        return minimumCalendarDate;
      }

      if (calendarView === "day") {
        return nextDate;
      }

      if (calendarView === "week") {
        return nextDate;
      }

      return nextDate;
    });
  }

  function refreshCalendar() {
    if (isGuest) {
      void loadGuestData();
      return;
    }

    if (!user) {
      return;
    }

    void loadData(user);
  }

  function refreshMessages() {
    if (!user) {
      return;
    }

    void loadUserNotifications(user);
  }

  if (!supabase) {
    return (
      <main
        className={`${themeClassName} min-h-screen w-full overflow-x-hidden bg-[#f7f6f1] px-4 py-6 text-[#17211c] sm:px-8`}
      >
        <LandingShell
          onContinueAsGuest={continueAsGuest}
          onToggleTheme={toggleTheme}
          statusMessage="Supabase bilgileri henüz .env.local dosyasına eklenmemiş."
          theme={theme}
          onSignIn={signIn}
          signingInProvider={signingInProvider}
          showPageRefresh
          isAuthDisabled
        />
      </main>
    );
  }

  if (!user && !isGuest) {
    return (
      <main
        className={`${themeClassName} min-h-screen w-full overflow-x-hidden bg-[#f7f6f1] px-4 py-6 text-[#17211c] sm:px-8`}
      >
        <LandingShell
          onContinueAsGuest={continueAsGuest}
          onToggleTheme={toggleTheme}
          statusMessage={statusMessage}
          theme={theme}
          onSignIn={signIn}
          signingInProvider={signingInProvider}
          showPageRefresh
        />
      </main>
    );
  }

  const visibleActiveTab = mustCompleteProfile
    ? "profile"
    : isGuest && activeTab !== "calendar" && activeTab !== "tournaments"
      ? "calendar"
      : ((activeTab === "league" && (!canManageLeague || profile?.id !== user?.id)) || (activeTab === "defilig" && (!canManageDefilig || profile?.id !== user?.id)) || (activeTab === "admin" && !canAccessAdmin))
        ? "calendar"
        : activeTab;
  const isTournamentView = visibleActiveTab === "tournaments" || visibleActiveTab === "league" || visibleActiveTab === "defilig";

  return (
    <main
      className={`${themeClassName} min-h-screen w-full overflow-x-hidden bg-[#f7f6f1] text-[#17211c]`}
    >
      <header className="border-b border-[#ddd7c8] bg-[#fffdf8]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-2 sm:gap-4">
            <ClubMark size="banner" />
            <div className="min-w-0">
              <h1 className="text-sm font-semibold leading-tight tracking-normal min-[380px]:text-base sm:text-xl">
                <span className="block">Ayvalık Çamlık</span>
                <span className="block">Tenis Kulübü</span>
              </h1>
              <div className="mt-0.5 max-w-28 truncate text-[11px] text-[#546257] min-[420px]:max-w-40 sm:mt-1 sm:max-w-none sm:text-sm">
                <span className="font-medium text-[#17211c]">
                  {isGuest ? "Misafir" : getDisplayName(profile, user)}
                </span>
                <span className="hidden sm:inline">
                  {isGuest
                    ? " · Salt okunur"
                    : profile?.is_club_member
                      ? " · Kulüp üyesi"
                      : " · App üyesi"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-end gap-1.5 sm:gap-2">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <ThemeToggle onToggle={toggleTheme} theme={theme} />
              <PageRefreshButton />
              <button
                aria-label={isGuest ? "Giriş ekranına dön" : "Çıkış yap"}
                className="grid size-9 place-items-center rounded-md border border-[#cfc8b8] bg-white text-[#17211c] hover:bg-[#eee9dd] sm:size-10"
                onClick={signOut}
                title={isGuest ? "Giriş ekranına dön" : "Çıkış yap"}
                type="button"
              >
                <LogOut size={16} />
              </button>
            </div>
            {canAccessAdmin ? (
              <button
                className={`h-8 rounded-md px-3 text-xs font-semibold lg:hidden ${
                  visibleActiveTab === "admin"
                    ? "bg-[#237000] text-white"
                    : "border border-[#ddd7c8] bg-[#fffdf8] text-[#546257] hover:bg-[#eee9dd]"
                }`}
                onClick={() => setActiveTab("admin")}
                type="button"
              >
                Admin
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <div
        className={`mx-auto grid w-full max-w-7xl gap-4 px-2.5 py-3 sm:px-6 sm:py-4 lg:gap-6 lg:py-6 ${
          isTournamentView
            ? ""
            : "lg:grid-cols-[200px_minmax(0,1fr)]"
        }`}
      >
        {!isTournamentView ? (
          <aside className="hidden w-full lg:sticky lg:top-6 lg:block lg:self-start">
          <TournamentShortcutButtons
            isManager={isAdmin(profile)}
            onOpen={(tournamentId) => {
              setSelectedTournamentId(tournamentId);
              setActiveTab("tournaments");
            }}
            selectedTournamentId={null}
            tournaments={tournamentShortcuts}
          />
          {canManageLeague ? <LeagueShortcutButton onOpen={() => setActiveTab("league")} name={leagueDraft?.name} /> : null}{canManageDefilig ? <DefiligShortcutButton onOpen={() => setActiveTab("defilig")} /> : null}
          <nav className="grid grid-cols-3 gap-1.5 lg:flex lg:flex-col lg:justify-start lg:gap-2">
            <NavButton
              icon={<CalendarDays size={22} />}
              isActive={visibleActiveTab === "calendar"}
              label="Takvim"
              onClick={() => setActiveTab("calendar")}
            />
            {!isGuest ? (
              <>
                <div className="hidden lg:block lg:w-full">
                  <NavButton
                    icon={<Clock3 size={22} />}
                    isActive={visibleActiveTab === "reservations"}
                    label="Rezervasyonlarım"
                    onClick={() => setActiveTab("reservations")}
                  />
                </div>
                <NavButton
                  icon={<MessageSquare size={22} />}
                  isActive={visibleActiveTab === "messages"}
                  label="Mesajlar"
                  onClick={() => setActiveTab("messages")}
                />
                <NavButton
                  icon={<UserIcon size={22} />}
                  isActive={visibleActiveTab === "profile"}
                  label="Profil"
                  onClick={() => setActiveTab("profile")}
                />
              </>
            ) : null}
            {canAccessAdmin ? (
              <div className="hidden lg:block lg:w-full">
                <NavButton
                  icon={<ShieldCheck size={18} />}
                  isActive={visibleActiveTab === "admin"}
                  label="Admin"
                  onClick={() => setActiveTab("admin")}
                />
              </div>
            ) : null}
          </nav>
          </aside>
        ) : null}

        <section
          className={`mx-auto w-full min-w-0 ${
            isTournamentView ? "max-w-7xl" : "max-w-5xl"
          }`}
        >
          {!isTournamentView ? (
            <>
              <div className="mb-3 lg:hidden">
                <TournamentShortcutButtons
                  isManager={isAdmin(profile)}
                  onOpen={(tournamentId) => {
                    setSelectedTournamentId(tournamentId);
                    setActiveTab("tournaments");
                  }}
                  selectedTournamentId={null}
                  tournaments={tournamentShortcuts}
                />
                {canManageLeague ? <LeagueShortcutButton onOpen={() => setActiveTab("league")} name={leagueDraft?.name} /> : null}{canManageDefilig ? <DefiligShortcutButton onOpen={() => setActiveTab("defilig")} /> : null}
              </div>
              {isGuest && visibleActiveTab !== "calendar" ? (
                <nav className="mb-3 grid grid-cols-1 gap-1.5 lg:hidden">
                  <button
                    className="h-11 min-w-0 rounded-md border border-[#ddd7c8] bg-[#fffdf8] px-3 text-sm font-semibold text-[#546257]"
                    onClick={() => setActiveTab("calendar")}
                    type="button"
                  >
                    Takvim
                  </button>
                </nav>
              ) : !isGuest ? (
                <nav
                  className="mb-3 grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.25fr)_44px_44px] gap-1.5 lg:hidden"
                >
                  <button
                    className={`h-11 min-w-0 rounded-md px-2 text-xs font-semibold min-[380px]:text-sm ${
                      visibleActiveTab === "calendar"
                        ? "bg-[#237000] text-white"
                        : "border border-[#ddd7c8] bg-[#fffdf8] text-[#546257]"
                    }`}
                    onClick={() => setActiveTab("calendar")}
                    type="button"
                  >
                    Takvim
                  </button>
                  <button
                    className={`h-11 min-w-0 truncate rounded-md px-1.5 text-[11px] font-semibold min-[360px]:text-xs ${
                      visibleActiveTab === "reservations"
                        ? "bg-[#237000] text-white"
                        : "border border-[#ddd7c8] bg-[#fffdf8] text-[#546257]"
                    }`}
                    onClick={() => setActiveTab("reservations")}
                    type="button"
                  >
                    Rezervasyonlarım
                  </button>
                  <button
                    aria-label="Mesajlar"
                    className={`grid size-11 place-items-center rounded-md ${
                      visibleActiveTab === "messages"
                        ? "bg-[#237000] text-white"
                        : "border border-[#ddd7c8] bg-[#fffdf8] text-[#546257]"
                    }`}
                    onClick={() => setActiveTab("messages")}
                    title="Mesajlar"
                    type="button"
                  >
                    <MessageSquare size={20} />
                  </button>
                  <button
                    aria-label="Profil"
                    className={`grid size-11 place-items-center rounded-md ${
                      visibleActiveTab === "profile"
                        ? "bg-[#237000] text-white"
                        : "border border-[#ddd7c8] bg-[#fffdf8] text-[#546257]"
                    }`}
                    onClick={() => setActiveTab("profile")}
                    title="Profil"
                    type="button"
                  >
                    <UserIcon size={20} />
                  </button>
                </nav>
              ) : null}
            </>
          ) : null}
          {notificationToast ? (
            <div className="mb-4 flex items-start justify-between gap-3 rounded-md border border-[#9ec596] bg-[#f0f8ef] px-4 py-3 text-sm text-[#1f6500]">
              <div className="min-w-0">
                <p className="font-semibold">Notification</p>
                <p className="mt-1 leading-5">{notificationToast.message}</p>
              </div>
              <button
                aria-label="Notification kapat"
                className="grid size-8 shrink-0 place-items-center rounded-md hover:bg-[#e3f1df]"
                onClick={() => setNotificationToast(null)}
                type="button"
              >
                <X size={16} />
              </button>
            </div>
          ) : null}

          {statusMessage ? (
            <div className="mb-4 rounded-md border border-[#d9c799] bg-[#fff8df] px-4 py-3 text-sm text-[#5f4b19]">
              {statusMessage}
            </div>
          ) : null}

          {isLoading && visibleActiveTab !== "league" ? (
            <div className="flex min-h-[360px] items-center justify-center rounded-md border border-[#ddd7c8] bg-[#fffdf8]">
              <div className="flex items-center gap-2 text-sm text-[#546257]">
                <RefreshCw className="animate-spin" size={18} />
                Yükleniyor
              </div>
            </div>
          ) : null}

          {!isLoading && visibleActiveTab === "tournaments" ? (
            <TournamentDetailPanel
              currentTime={currentTime}
              key={selectedTournamentId ?? "active-tournament"}
              onClose={() => {
                setSelectedTournamentId(null);
                setActiveTab("calendar");
              }}
              onEditMatch={
                canManageTournament(selectedTournamentId ?? activeTournaments[0]?.id ?? "") ? openTournamentMatchEditor : undefined
              }
              selectedTournamentId={selectedTournamentId}
              tournaments={tournaments}
            />
          ) : null}

          {visibleActiveTab === "defilig" && canManageDefilig && user ? (
            <DefiligPanel key={user.id} userId={user.id} admin members={members} onBack={() => setActiveTab("calendar")} />
          ) : null}

          {visibleActiveTab === "league" && canManageLeague ? (
            <LeaguePanel key={user?.id} draft={leagueDraft} isLoading={isLeagueLoading} error={leagueError} onBack={() => setActiveTab("calendar")} />
          ) : null}

          {!isLoading && visibleActiveTab === "calendar" ? (
            <CalendarPanel
              activeCourts={activeCourts}
              bookingWindowDays={effectiveBookingWindowDays}
              calendarView={calendarView}
              canCreateReservation={canCreateReservation}
              canCreatePastReservation={canManageReservations}
              canEditReservation={canEditReservation}
              minimumCalendarDate={minimumCalendarDate}
              courts={courts}
              currentTime={currentTime}
              moveCalendar={moveCalendar}
              onEditReservation={openEditReservation}
              onEditTournamentMatch={
                canManageAnyTournament ? openTournamentMatchEditor : undefined
              }
              onCreateReservation={openReservationForm}
              onRefresh={refreshCalendar}
              reservationDisabledReason={
                isGuest
                  ? GUEST_RESERVATION_MESSAGE
                  : !canCreateReservation
                    ? RESERVATION_PERMISSION_MESSAGE
                    : undefined
              }
              reservations={visibleReservations}
              selectedDate={selectedDate}
              setCalendarView={setCalendarView}
              setSelectedDate={setSelectedDate}
              settings={settings}
              showReservationDetails={canViewCalendarReservationDetails}
              timeSlots={timeSlots}
              tournamentMatches={calendarTournamentMatches}
            />
          ) : null}

          {!isLoading &&
          !isGuest &&
          user &&
          visibleActiveTab === "reservations" ? (
            <ReservationsPanel
              canManageAll={isAdmin(profile)}
              canCreateReservation={canCreateReservation}
              canEditReservation={canEditReservation}
              currentTime={currentTime}
              onEdit={openEditReservation}
              onCancel={cancelReservation}
              onCreateReservation={openReservationForm}
              onShowAllChange={setShowAllReservations}
              reservations={reservations}
              showAll={showAllReservations}
              userId={user.id}
            />
          ) : null}

          {!isLoading && !isGuest && user && visibleActiveTab === "messages" ? (
            <div className="space-y-6">
            <DefiligPanel key={`${user.id}:${profile?.app_role}`} userId={user.id} admin={canManageDefilig} members={members} />
            <MessagesPanel
              currentTime={currentTime}
              notifications={userNotifications}
              onRefresh={refreshMessages}
              userId={user.id}
            />
            </div>
          ) : null}

          {!isLoading && visibleActiveTab === "profile" && profile ? (
            <ProfilePanel
              form={profileForm}
              isRequired={mustCompleteProfile}
              isSaving={isSaving}
              isSchemaReady={isProfileSchemaReady}
              onFormChange={setProfileForm}
              notificationPermission={notificationPermission}
              onNotificationPreferenceChange={saveNotificationPreference}
              onSubmit={saveOwnProfile}
              profile={profile}
            />
          ) : null}

          {!isLoading && visibleActiveTab === "admin" && profile && !isAdmin(profile) && canAccessAdmin ? (
            <ScopedCompetitionDashboard
              league={canManageLeague ? <LeagueAdminPanel draft={leagueDraft} isLoading={isLeagueLoading} error={leagueError} onSave={saveLeagueDraft} onReload={loadLeagueData} onBack={() => setActiveTab("calendar")} /> : undefined}
              defilig={canManageDefilig && user ? <DefiligPanel key={user.id} userId={user.id} admin settingsMode members={members} /> : undefined}
              tournament={competitionAccess?.grants.some(g => g.kind === "tournament") ? <TournamentAdminPanel courts={courts} isSaving={isSaving} canCreate={false} onCreateTournament={createTournament} onSelectedTournamentChange={setSelectedTournamentId} onUpdateTournament={updateTournament} selectedTournamentId={selectedTournamentId} tournaments={tournaments.filter(t => canManageTournament(t.id))} /> : undefined}
            />
          ) : null}

          {!isLoading && visibleActiveTab === "admin" && profile && isAdmin(profile) ? (
            <AdminPanel
              permissionsAdmin={<CompetitionAdminAccess members={members} tournaments={tournaments} leagueId={LEAGUE_DRAFT_ID} leagueName={leagueDraft?.name ?? "Lig"} />}
              leagueAdmin={<LeagueAdminPanel draft={leagueDraft} isLoading={isLeagueLoading} error={leagueError} onSave={saveLeagueDraft} onReload={loadLeagueData} onBack={() => setActiveTab("calendar")} />}
              defiligAdmin={user ? <DefiligPanel key={user.id} userId={user.id} admin settingsMode members={members} /> : null}
              adminNotifications={adminNotifications}
              courts={courts}
              currentProfile={profile}
              currentTime={currentTime}
              isSaving={isSaving}
              members={members}
              newCourtName={newCourtName}
              onAddCourt={addCourt}
              onCourtChange={(courtId, fields) =>
                setCourts((current) =>
                  current.map((court) =>
                    court.id === courtId ? { ...court, ...fields } : court,
                  ),
                )
              }
              onMemberUpdate={updateMember}
              onNewCourtNameChange={setNewCourtName}
              onDeleteCourt={deleteCourt}
              onCancelNotification={cancelAdminNotification}
              onSaveNotification={saveAdminNotification}
              onSaveCourt={saveCourt}
              onSaveSettings={saveSettings}
              onSettingsDraftChange={setSettingsDraft}
              reservations={reservations}
              selectedTournamentId={selectedTournamentId}
              settingsDraft={settingsDraft}
              tournaments={tournaments}
              onCreateTournament={createTournament}
              onSelectedTournamentChange={setSelectedTournamentId}
              onUpdateTournament={updateTournament}
            />
          ) : null}
        </section>
      </div>

      {isNotificationPromptOpen ? (
        <NotificationOptInDialog
          isSaving={isSaving}
          onClose={dismissNotificationPrompt}
          onEnable={enableNotificationsFromPrompt}
        />
      ) : null}

      {isReservationOpen && !isGuest && user ? (
        <ReservationDialog
          activeCourts={activeCourts}
          defaultTrainerId={selfLessonTrainerId}
          bookingWindowDays={effectiveBookingWindowDays}
          canCreatePastReservation={canManageReservations}
          canMarkLesson={canMarkLesson}
          canChooseOwner={canManageReservations}
          canUseTournament={canManageReservations}
          currentTime={currentTime}
          form={reservationForm}
          isSaving={isSaving}
          onClose={() => {
            setIsReservationOpen(false);
            setStatusMessage(null);
          }}
          ownerOptions={reservationOwnerOptions}
          onSubmit={createReservation}
          reservations={reservations}
          setForm={(nextForm) => {
            setStatusMessage(null);
            setReservationForm(nextForm);
          }}
          settings={settings}
          statusMessage={statusMessage}
          timeSlots={timeSlots}
          tournamentMatches={calendarTournamentMatches}
          tournamentTimeSlots={tournamentTimeSlots}
          tournaments={tournaments}
        />
      ) : null}

      {editingReservation && !isGuest && user ? (
        <ReservationEditDialog
          activeCourts={activeCourts}
          defaultTrainerId={selfLessonTrainerId}
          canManageAll={canManageReservations}
          canEditOwn={canTrainerEditOwnReservation(profile, user.id, editingReservation, currentTime)}
          canDelete={canDeleteReservation(editingReservation)}
          minimumDate={minimumCalendarDate}
          canMarkLesson={
            canMarkLesson || Boolean(parseReservationLessonNote(editingReservation.note))
          }
          form={reservationEditForm}
          isSaving={isSaving}
          onClose={() => setEditingReservation(null)}
          onDelete={() => {
            void deleteReservation(editingReservation);
          }}
          ownerOptions={reservationOwnerOptions}
          onSubmit={updateReservation}
          setForm={setReservationEditForm}
          settings={settings}
          timeSlots={timeSlots}
        />
      ) : null}

      {editingTournamentMatch && canManageTournament(editingTournamentMatch.tournament_id) ? (
        <TournamentMatchEditDialog
          courts={courts}
          form={tournamentMatchEditForm}
          isSaving={isSaving}
          match={editingTournamentMatch}
          onClose={() => setEditingTournamentMatch(null)}
          onDelete={() => {
            void deleteTournamentMatch(editingTournamentMatch);
          }}
          onSubmit={updateTournamentMatch}
          setForm={setTournamentMatchEditForm}
          tournaments={tournaments}
        />
      ) : null}
    </main>
  );
}

function LandingShell({
  isAuthDisabled = false,
  onContinueAsGuest,
  onToggleTheme,
  onSignIn,
  showPageRefresh = false,
  signingInProvider,
  statusMessage,
  theme,
}: {
  isAuthDisabled?: boolean;
  onContinueAsGuest: () => void;
  onToggleTheme: () => void;
  onSignIn: (provider: OAuthProvider) => void;
  showPageRefresh?: boolean;
  signingInProvider: OAuthProvider | null;
  statusMessage: string | null;
  theme: ThemeMode;
}) {
  const isSigningIn = Boolean(signingInProvider);
  const loadingLabel = "Google ile bağlanılıyor";
  const isAuthActionDisabled = isAuthDisabled || isSigningIn;

  return (
    <div className="relative mx-auto grid min-h-[calc(100vh-3rem)] max-w-6xl content-start gap-5 pt-20 sm:pt-16 lg:grid-cols-[1fr_420px] lg:content-center lg:gap-10 lg:pt-14">
      <div className="absolute right-4 top-4 flex items-center gap-2 sm:right-8">
        <ThemeToggle onToggle={onToggleTheme} theme={theme} />
        {showPageRefresh ? <PageRefreshButton /> : null}
      </div>
      <section className="mx-auto flex max-w-2xl flex-col items-center text-center">
        <ClubMark size="lg" />
        <div className="mt-5">
          <p className="brand-title text-[2.45rem] font-semibold leading-none tracking-normal sm:text-5xl">
            Ayvalık Çamlık
          </p>
          <p className="brand-title mt-2 text-[2rem] font-semibold leading-none tracking-normal sm:text-4xl">
            Tenis Kulübü
          </p>
        </div>
        <h1 className="mt-5 whitespace-nowrap text-xl font-medium tracking-normal text-[#546257] sm:text-3xl">
          Kort Rezervasyon
        </h1>
      </section>

      <section className="rounded-md border border-[#ddd7c8] bg-[#fffdf8] p-6 shadow-sm">
        <div className="mb-6">
          <h2 className="text-center text-2xl font-semibold">Üye girişi</h2>
        </div>

        <div className="grid gap-3">
          <button
            className="inline-flex h-12 items-center justify-center gap-3 rounded-md border border-[#cfc8b8] bg-white px-4 text-sm font-semibold hover:bg-[#f1ede2] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={isAuthActionDisabled}
            onClick={() => onSignIn("google")}
            type="button"
          >
            <span className="grid size-6 place-items-center rounded-full border border-[#d5d0c3] text-sm font-bold">
              G
            </span>
            Google ile bağlan
          </button>
          <button
            className="inline-flex h-12 items-center justify-center gap-3 rounded-md border border-[#9ec596] bg-[#f0f8ef] px-4 text-sm font-semibold text-[#237000] hover:bg-[#e3f1df] disabled:cursor-not-allowed disabled:opacity-50"
            disabled={isAuthActionDisabled}
            onClick={onContinueAsGuest}
            type="button"
          >
            <Eye size={19} />
            Misafir olarak devam et
          </button>
        </div>

        {statusMessage ? (
          <div className="mt-5 rounded-md border border-[#d9c799] bg-[#fff8df] px-4 py-3 text-sm leading-6 text-[#5f4b19]">
            {statusMessage}
          </div>
        ) : null}
      </section>

      {isSigningIn ? (
        <div
          aria-live="polite"
          className="absolute inset-0 z-10 grid min-h-[calc(100vh-3rem)] place-items-center bg-[#f7f6f1]/90 px-4 backdrop-blur-sm"
        >
          <div className="grid justify-items-center gap-4 rounded-md border border-[#ddd7c8] bg-[#fffdf8] px-8 py-7 text-center shadow-sm">
            <ClubMark size="banner" />
            <RefreshCw className="animate-spin text-[#237000]" size={24} />
            <p className="text-sm font-semibold text-[#17211c]">
              {loadingLabel}
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function CalendarPanel({
  activeCourts,
  bookingWindowDays,
  calendarView,
  canCreateReservation,
  canCreatePastReservation,
  canEditReservation,
  minimumCalendarDate,
  courts,
  currentTime,
  moveCalendar,
  onCreateReservation,
  onEditReservation,
  onEditTournamentMatch,
  onRefresh,
  reservationDisabledReason,
  reservations,
  selectedDate,
  setCalendarView,
  setSelectedDate,
  settings,
  showReservationDetails,
  timeSlots,
  tournamentMatches,
}: {
  activeCourts: Court[];
  bookingWindowDays: number;
  calendarView: CalendarView;
  canCreateReservation: boolean;
  canCreatePastReservation: boolean;
  canEditReservation: (reservation: Reservation) => boolean;
  minimumCalendarDate: Date | null;
  courts: Court[];
  currentTime: Date;
  moveCalendar: (direction: -1 | 1) => void;
  onCreateReservation: (courtId?: string, date?: Date, slot?: string) => void;
  onEditReservation?: (reservation: Reservation) => void;
  onEditTournamentMatch?: (match: TournamentMatch) => void;
  onRefresh: () => void;
  reservationDisabledReason?: string;
  reservations: Reservation[];
  selectedDate: Date;
  setCalendarView: (view: CalendarView) => void;
  setSelectedDate: (date: Date) => void;
  settings: ClubSettings;
  showReservationDetails: boolean;
  timeSlots: string[];
  tournamentMatches: CalendarTournamentMatch[];
}) {
  const [isBookingInfoOpen, setIsBookingInfoOpen] = useState(false);
  const [dayCourtWindowStart, setDayCourtWindowStart] = useState(0);
  const isBackwardDisabled =
    Boolean(minimumCalendarDate && (
      calendarView === "month"
        ? startOfMonth(selectedDate) <= startOfMonth(minimumCalendarDate)
        : calendarView === "week"
          ? startOfWeek(selectedDate, { weekStartsOn: 1 }) <= startOfWeek(minimumCalendarDate, { weekStartsOn: 1 })
          : startOfDay(selectedDate) <= minimumCalendarDate
    ));
  const slotDurationText = formatDurationText(settings.reservation_slot_minutes);
  const cancellationDeadlineText = formatDurationText(
    settings.cancellation_deadline_hours * 60,
  );

  function selectCalendarView(view: CalendarView) {
    if (view === "day") {
      setDayCourtWindowStart(0);
    }

    setCalendarView(view);
  }

  function refreshCalendar() {
    setDayCourtWindowStart(0);
    onRefresh();
  }

  return (
    <div className="mx-auto w-full space-y-3 sm:space-y-4">
      <div className="rounded-md border border-[#ddd7c8] bg-[#fffdf8] p-3 sm:p-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2">
          <div className="grid grid-cols-3 rounded-md border border-[#cfc8b8] bg-white p-1">
            {(Object.keys(viewLabels) as CalendarView[]).map((view) => (
              <button
                className={`h-9 rounded px-2 text-sm font-medium ${
                  calendarView === view
                    ? "bg-[#237000] text-white"
                    : "text-[#546257] hover:bg-[#eee9dd]"
                }`}
                key={view}
                onClick={() => selectCalendarView(view)}
                type="button"
              >
                {viewLabels[view]}
              </button>
            ))}
          </div>
          <div>
            <button
              aria-expanded={isBookingInfoOpen}
              aria-label="Rezervasyon bilgileri"
              className="grid size-10 place-items-center rounded-md border border-[#cfc8b8] bg-white text-[#17211c] hover:bg-[#eee9dd]"
              onClick={() => setIsBookingInfoOpen((current) => !current)}
              title="Rezervasyon bilgileri"
              type="button"
            >
              <Info size={17} />
            </button>
            {isBookingInfoOpen ? (
              <div className="fixed inset-0 z-50 grid place-items-center bg-black/45 py-6 sm:p-6">
                <button
                  aria-label="Rezervasyon bilgilerini kapat"
                  className="absolute inset-0 cursor-default"
                  onClick={() => setIsBookingInfoOpen(false)}
                  type="button"
                />
                <section
                  aria-modal="true"
                  className="relative max-h-[88vh] w-full overflow-y-auto rounded-none border border-[#cfc8b8] bg-white p-4 text-left text-sm leading-6 text-[#34443a] shadow-xl sm:max-w-md sm:rounded-md sm:p-5"
                  role="dialog"
                >
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <p className="text-base font-semibold text-[#17211c]">
                      Rezervasyon bilgileri
                    </p>
                    <button
                      aria-label="Kapat"
                      className="grid size-9 place-items-center rounded border border-[#cfc8b8] hover:bg-[#eee9dd]"
                      onClick={() => setIsBookingInfoOpen(false)}
                      type="button"
                    >
                      <X size={16} />
                    </button>
                  </div>
                  <p>
                    {canCreatePastReservation
                      ? `Admin olarak geçmiş gün ve saatlere kayıt ekleyebilir, gelecek için ${formatBookingWindowText(
                          bookingWindowDays,
                        )} rezervasyon oluşturabilirsiniz.`
                      : canCreateReservation
                      ? `Hesabınızla ${formatBookingWindowText(
                          bookingWindowDays,
                        )} rezervasyon yapabilirsiniz.`
                      : reservationDisabledReason ??
                        "Rezervasyon yapmak için admin onayı bekleniyor; onay verilene kadar takvimi görüntüleyebilirsiniz."}
                  </p>
                  <p className="mt-2">
                    Rezervasyonlar {slotDurationText} sürer ve saatler{" "}
                    {normalizeTime(settings.opening_time)} -{" "}
                    {normalizeTime(settings.closing_time)} arasındadır.
                  </p>
                  <p className="mt-2">
                    Aynı anda en fazla {settings.max_active_reservations} aktif
                    rezervasyonunuz olabilir. İptal sınırı başlangıçtan{" "}
                    {cancellationDeadlineText} öncesidir.
                  </p>
                  <p className="mt-3 border-t border-[#e6dfd2] pt-3">
                    Bilgi almak için{" "}
                    <a
                      className="font-semibold text-[#237000] underline underline-offset-2"
                      href="tel:+905323751175"
                    >
                      0532 375 11 75
                    </a>{" "}
                    numaralı telefonu arayabilirsiniz.
                  </p>
                </section>
              </div>
            ) : null}
          </div>
          <button
            aria-label="Yenile"
            className="grid size-10 shrink-0 place-items-center rounded-md border border-[#cfc8b8] bg-white text-[#17211c] hover:bg-[#eee9dd]"
            onClick={refreshCalendar}
            title="Yenile"
            type="button"
          >
            <RefreshCw size={16} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-[0.6fr_minmax(0,1fr)_0.6fr] gap-2 sm:grid-cols-3">
        <button
          className={`inline-flex h-[60px] items-center justify-center gap-1 rounded-md border border-[#cfc8b8] bg-white px-2 text-sm font-medium sm:h-12 ${
            isBackwardDisabled
              ? "cursor-not-allowed opacity-50"
              : "hover:bg-[#eee9dd]"
          }`}
          disabled={isBackwardDisabled}
          onClick={() => moveCalendar(-1)}
          type="button"
        >
          <ChevronLeft size={18} />
          <span className="sr-only sm:not-sr-only">Önceki</span>
        </button>
        <div className="grid h-[60px] place-items-center rounded-md border border-[#cfc8b8] bg-white px-2 text-center text-[#34443a] sm:h-12">
          <span className="grid min-w-0 gap-0.5">
            <span className="truncate text-sm font-semibold leading-tight">
              {formatCalendarNavDate(selectedDate)}
            </span>
            <span className="truncate text-xs font-medium leading-tight text-[#68756b]">
              {formatWeekdayLong(selectedDate)}
            </span>
          </span>
        </div>
        <button
          className="inline-flex h-[60px] items-center justify-center gap-1 rounded-md border border-[#cfc8b8] bg-white px-2 text-sm font-medium hover:bg-[#eee9dd] sm:h-12"
          onClick={() => moveCalendar(1)}
          type="button"
        >
          <span className="sr-only sm:not-sr-only">Sonraki</span>
          <ChevronRight size={18} />
        </button>
      </div>

      {activeCourts.length === 0 ? (
        <EmptyState
          title="Aktif kort yok"
          text={`Toplam ${courts.length} kort tanımlı. Admin panelden en az bir kortu aktif yapın.`}
        />
      ) : null}

      {activeCourts.length > 0 && calendarView === "day" ? (
        <DayCalendar
          bookingWindowDays={bookingWindowDays}
          canCreateReservation={canCreateReservation}
          canCreatePastReservation={canCreatePastReservation}
          canEditReservation={canEditReservation}
          courts={activeCourts}
          courtWindowStart={dayCourtWindowStart}
          currentTime={currentTime}
          onEditReservation={onEditReservation}
          onEditTournamentMatch={onEditTournamentMatch}
          onCreateReservation={onCreateReservation}
          onCourtWindowStartChange={setDayCourtWindowStart}
          reservations={reservations}
          reservationSlotMinutes={settings.reservation_slot_minutes}
          selectedDate={selectedDate}
          showReservationDetails={showReservationDetails}
          timeSlots={timeSlots}
          tournamentMatches={tournamentMatches}
        />
      ) : null}

      {activeCourts.length > 0 && calendarView === "week" ? (
        <WeekCalendar
          bookingWindowDays={bookingWindowDays}
          minimumCalendarDate={minimumCalendarDate}
          currentTime={currentTime}
          reservations={reservations}
          selectedDate={selectedDate}
          setCalendarView={selectCalendarView}
          setSelectedDate={setSelectedDate}
          timeSlots={timeSlots}
          tournamentMatches={tournamentMatches}
        />
      ) : null}

      {activeCourts.length > 0 && calendarView === "month" ? (
        <MonthCalendar
          bookingWindowDays={bookingWindowDays}
          minimumCalendarDate={minimumCalendarDate}
          currentTime={currentTime}
          reservations={reservations}
          selectedDate={selectedDate}
          setCalendarView={selectCalendarView}
          setSelectedDate={setSelectedDate}
          timeSlots={timeSlots}
          tournamentMatches={tournamentMatches}
        />
      ) : null}
    </div>
  );
}

function DayCalendar({
  bookingWindowDays,
  canCreateReservation,
  canCreatePastReservation,
  canEditReservation,
  courtWindowStart,
  courts,
  currentTime,
  onCourtWindowStartChange,
  onEditReservation,
  onEditTournamentMatch,
  onCreateReservation,
  reservations,
  reservationSlotMinutes,
  selectedDate,
  showReservationDetails,
  timeSlots,
  tournamentMatches,
}: {
  bookingWindowDays: number;
  canCreateReservation: boolean;
  canCreatePastReservation: boolean;
  canEditReservation: (reservation: Reservation) => boolean;
  courtWindowStart: number;
  courts: Court[];
  currentTime: Date;
  onCourtWindowStartChange: (start: number) => void;
  onEditReservation?: (reservation: Reservation) => void;
  onEditTournamentMatch?: (match: TournamentMatch) => void;
  onCreateReservation: (courtId?: string, date?: Date, slot?: string) => void;
  reservations: Reservation[];
  reservationSlotMinutes: number;
  selectedDate: Date;
  showReservationDetails: boolean;
  timeSlots: string[];
  tournamentMatches: CalendarTournamentMatch[];
}) {
  const lastCourtWindowStart = Math.max(
    courts.length - DAY_CALENDAR_COURT_COUNT,
    0,
  );
  const visibleCourtWindowStart = Math.min(
    courtWindowStart,
    lastCourtWindowStart,
  );
  const visibleCourts = courts.slice(
    visibleCourtWindowStart,
    visibleCourtWindowStart + DAY_CALENDAR_COURT_COUNT,
  );
  const dayTournamentMatches = tournamentMatches.filter((match) =>
    isSameDay(new Date(match.starts_at), selectedDate),
  );
  const calendarTimeSlots = [...timeSlots];
  const latestTournamentEnd = dayTournamentMatches.reduce(
    (latest, match) => Math.max(latest, new Date(match.ends_at).getTime()),
    0,
  );

  while (calendarTimeSlots.length && latestTournamentEnd) {
    const lastSlot = calendarTimeSlots[calendarTimeSlots.length - 1];
    const lastSlotStartsAt = buildLocalDateTime(
      dateInputValue(selectedDate),
      lastSlot,
    );
    const lastSlotEndsAt = addMinutes(lastSlotStartsAt, reservationSlotMinutes);

    if (lastSlotEndsAt.getTime() >= latestTournamentEnd) {
      break;
    }

    calendarTimeSlots.push(formatTime(lastSlotEndsAt));
  }
  const gridTemplateColumns = `clamp(48px, 14vw, 96px) repeat(${visibleCourts.length}, minmax(0, 1fr))`;
  const tournamentOverlays = dayTournamentMatches.flatMap((match) => {
    const courtIndex = visibleCourts.findIndex(
      (court) => court.id === match.court_id,
    );

    if (courtIndex < 0) {
      return [];
    }

    const startsAt = new Date(match.starts_at);
    const endsAt = new Date(match.ends_at);
    const baseRowIndex = calendarTimeSlots.findIndex((slot) => {
      const rowStartsAt = buildLocalDateTime(
        dateInputValue(selectedDate),
        slot,
      );
      const rowEndsAt = addMinutes(rowStartsAt, reservationSlotMinutes);
      return startsAt >= rowStartsAt && startsAt < rowEndsAt;
    });

    if (baseRowIndex < 0) {
      return [];
    }

    const baseRowStartsAt = buildLocalDateTime(
      dateInputValue(selectedDate),
      calendarTimeSlots[baseRowIndex],
    );
    const startOffsetMinutes =
      (startsAt.getTime() - baseRowStartsAt.getTime()) / 60_000;
    const durationMinutes = Math.max(
      (endsAt.getTime() - startsAt.getTime()) / 60_000,
      15,
    );

    return [
      {
        baseRowIndex,
        courtIndex,
        durationPercent: (durationMinutes / reservationSlotMinutes) * 100,
        match,
        offsetPercent: (startOffsetMinutes / reservationSlotMinutes) * 100,
      },
    ];
  });

  return (
    <div>
      <div className="w-full overflow-hidden rounded-md border border-[#ddd7c8] bg-[#fffdf8]">
        <div
          className="relative w-full min-w-0"
          style={{
            display: "grid",
            gridTemplateColumns,
          }}
        >
          <div className="grid place-items-center border-b border-r border-[#e6dfd2] bg-[#f3efe5] px-0.5 py-2 text-center text-[8px] font-semibold uppercase text-[#68756b] sm:p-3 sm:text-xs">
            Saat
          </div>
          {visibleCourts.map((court, courtIndex) => (
            <div
              className="relative grid min-w-0 place-items-center break-words border-b border-r border-[#e6dfd2] bg-[#f3efe5] px-8 py-2 text-center text-sm font-bold leading-tight sm:p-3 sm:px-11 sm:text-lg"
              key={court.id}
            >
              {courts.length > DAY_CALENDAR_COURT_COUNT &&
              courtIndex === 0 &&
              visibleCourtWindowStart > 0 ? (
                <button
                  aria-label="Önceki kortları göster"
                  className="absolute left-1 grid size-8 place-items-center rounded-md text-[#17211c] transition hover:bg-[#e3ddcf] sm:left-2 sm:size-9"
                  onClick={() =>
                    onCourtWindowStartChange(visibleCourtWindowStart - 1)
                  }
                  title="Önceki kortlar"
                  type="button"
                >
                  <ChevronLeft size={22} />
                </button>
              ) : null}
              {court.name}
              {courts.length > DAY_CALENDAR_COURT_COUNT &&
              courtIndex === visibleCourts.length - 1 &&
              visibleCourtWindowStart < lastCourtWindowStart ? (
                <button
                  aria-label="Sonraki kortları göster"
                  className="absolute right-1 grid size-8 place-items-center rounded-md text-[#17211c] transition hover:bg-[#e3ddcf] sm:right-2 sm:size-9"
                  onClick={() =>
                    onCourtWindowStartChange(visibleCourtWindowStart + 1)
                  }
                  title="Sonraki kortlar"
                  type="button"
                >
                  <ChevronRight size={22} />
                </button>
              ) : null}
            </div>
          ))}

        {calendarTimeSlots.map((slot, rowIndex) => {
          const slotIsPast = isPastCalendarSlot(selectedDate, slot, currentTime);
          const timeCellClassName = `grid h-16 place-items-center border-r border-t border-[#eee7db] px-0.5 py-2 text-center text-[13px] font-bold leading-none min-[380px]:text-[14px] sm:h-24 sm:p-3 sm:text-xl ${
            slotIsPast
              ? "bg-[#f1eee5] text-[#8b8f86]"
              : "text-[#17211c]"
          }`;

          return (
            <div className="contents" key={slot}>
              <div className={timeCellClassName}>{slot}</div>
              {visibleCourts.map((court, courtIndex) => {
                const isRegularSlot = timeSlots.includes(slot);
                const slotStartsAt = buildLocalDateTime(
                  dateInputValue(selectedDate),
                  slot,
                );
                const slotEndsAt = addMinutes(
                  slotStartsAt,
                  reservationSlotMinutes,
                );
                const tournamentConflict = findTournamentMatchConflict(
                  dayTournamentMatches,
                  court.id,
                  slotStartsAt,
                  slotEndsAt,
                );
                const slotWithinBookingWindow =
                  isRegularSlot &&
                  isBookableStart(
                    dateInputValue(selectedDate),
                    slot,
                    bookingWindowDays,
                    currentTime,
                    canCreatePastReservation,
                  );
                const slotCanOpen =
                  slotWithinBookingWindow && !tournamentConflict;
                const reservation = findReservationAtSlot(
                  reservations,
                  court.id,
                  selectedDate,
                  slot,
                );
                const cellClassName =
                  "h-full w-full min-w-0 overflow-hidden border-r border-t border-[#eee7db] p-0.5 text-center transition min-[380px]:p-1 sm:p-2";
                let cellContent: ReactNode;

                if (reservation) {
                  const reservationLines = showReservationDetails || canEditReservation(reservation)
                    ? getReservationDisplayLines(reservation)
                    : ["Dolu"];
                  const isLesson = isLessonReservation(reservation);
                  const reservedCellClassName = `${cellClassName} flex flex-col items-center justify-center ${
                    slotIsPast
                      ? "past-reservation-cell"
                      : isLesson
                      ? "bg-[#f3b340] !text-black hover:bg-[#e7a530]"
                      : "bg-[#237000] text-white hover:bg-[#1f6500]"
                  }`;
                  const reservedCellContent = (
                    <div
                      className="grid w-full gap-0.5"
                      title={reservationLines.join(" / ")}
                    >
                      {reservationLines.map((line, index) => (
                        <p
                          className="truncate text-[9px] font-semibold leading-tight min-[380px]:text-[10px] sm:text-sm"
                          key={`${line}-${index}`}
                        >
                          {line}
                        </p>
                      ))}
                    </div>
                  );

                  if (
                    onEditReservation &&
                    canEditReservation(reservation)
                  ) {
                    cellContent = (
                      <button
                        className={`${reservedCellClassName} cursor-pointer`}
                        onClick={() => onEditReservation(reservation)}
                        type="button"
                      >
                        {reservedCellContent}
                      </button>
                    );
                  } else {
                    cellContent = (
                      <div className={reservedCellClassName}>
                        {reservedCellContent}
                      </div>
                    );
                  }
                } else {
                  cellContent = (
                    <button
                      className={`${cellClassName} flex items-center justify-center ${
                        tournamentConflict
                          ? "cursor-not-allowed bg-white"
                          : slotIsPast && slotCanOpen && canCreateReservation
                          ? "cursor-pointer bg-[#f1eee5] text-[#68756b] hover:bg-[#e3f1df] hover:text-[#237000]"
                          : slotCanOpen && canCreateReservation
                          ? "cursor-pointer bg-[#f0f8ef] text-[#237000] hover:bg-[#e3f1df]"
                          : slotIsPast
                          ? "cursor-not-allowed bg-[#f1eee5] text-[#8b8f86]"
                          : slotCanOpen
                            ? "cursor-not-allowed bg-[#f0f8ef] text-[#237000]"
                            : "cursor-not-allowed bg-white text-[#8b8f86]"
                      }`}
                      disabled={!slotCanOpen || !canCreateReservation}
                      onClick={() =>
                        onCreateReservation(court.id, selectedDate, slot)
                      }
                      type="button"
                    >
                      {tournamentConflict ? null : (
                        <span className="text-[10px] font-semibold min-[380px]:text-[11px] sm:text-sm">
                          {slotCanOpen ? "Açık" : "Kapalı"}
                        </span>
                      )}
                    </button>
                  );
                }

                const cellTournamentOverlays = tournamentOverlays.filter(
                  (overlay) =>
                    overlay.baseRowIndex === rowIndex &&
                    overlay.courtIndex === courtIndex,
                );

                return (
                  <div
                    className="relative h-16 min-w-0 overflow-visible sm:h-24"
                    key={`${court.id}-${slot}`}
                  >
                    {cellContent}
                    {cellTournamentOverlays.map(
                      ({ durationPercent, match, offsetPercent }) => {
                        const isPastTournamentMatch =
                          new Date(match.ends_at).getTime() < currentTime.getTime();
                        const matchColor =
                          match.tournament_color || DEFAULT_TOURNAMENT_COLOR;
                        const content = (
                          <div
                            className="grid min-h-0 w-full gap-0.5 overflow-hidden px-1 py-0.5 sm:px-2 sm:py-1"
                            title={`${match.tournament_name}: ${match.player1_name} / ${match.player2_name} · ${match.tournament_category_name} · ${match.tournament_group_name ? `Grup ${match.tournament_group_name}` : TOURNAMENT_ROUND_LABELS[match.phase]}`}
                          >
                            <p className="truncate text-[8px] font-bold uppercase leading-tight min-[380px]:text-[9px] sm:text-xs">
                              {match.tournament_name}
                            </p>
                            <p className="truncate text-[8px] font-semibold leading-tight min-[380px]:text-[9px] sm:text-xs">
                              {formatTime(new Date(match.starts_at))}–
                              {formatTime(new Date(match.ends_at))}
                            </p>
                            <p className="truncate text-[9px] font-semibold leading-tight min-[380px]:text-[10px] sm:text-sm">
                              {match.player1_name}
                            </p>
                            <p className="truncate text-[9px] font-semibold leading-tight min-[380px]:text-[10px] sm:text-sm">
                              {match.player2_name}
                            </p>
                            <p className="truncate text-[8px] font-semibold leading-tight opacity-90 min-[380px]:text-[9px] sm:text-xs">
                              {match.tournament_category_name} · {match.tournament_group_name
                                ? `Grup ${match.tournament_group_name}`
                                : TOURNAMENT_ROUND_LABELS[match.phase]}
                            </p>
                          </div>
                        );
                        const overlayClassName = `tournament-match-cell pointer-events-auto absolute z-20 flex min-h-0 items-center justify-center overflow-hidden rounded-sm border text-center shadow-sm ${
                          isPastTournamentMatch ? "opacity-55" : ""
                        }`;
                        const overlayStyle = {
                          backgroundColor: matchColor,
                          borderColor: matchColor,
                          color: getTournamentTextColor(matchColor),
                          height: `calc(${durationPercent}% - 0.25rem)`,
                          left: "0.125rem",
                          right: "0.125rem",
                          top: `calc(${offsetPercent}% + 0.125rem)`,
                        };

                        return onEditTournamentMatch ? (
                          <button
                            className={`${overlayClassName} cursor-pointer`}
                            key={match.id}
                            onClick={() => onEditTournamentMatch(match)}
                            style={overlayStyle}
                            type="button"
                          >
                            {content}
                          </button>
                        ) : (
                          <div
                            className={overlayClassName}
                            key={match.id}
                            style={overlayStyle}
                          >
                            {content}
                          </div>
                        );
                      },
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}

        </div>
      </div>
    </div>
  );
}

function WeekCalendar({
  bookingWindowDays,
  minimumCalendarDate,
  currentTime,
  reservations,
  selectedDate,
  setCalendarView,
  setSelectedDate,
  timeSlots,
  tournamentMatches,
}: {
  bookingWindowDays: number;
  minimumCalendarDate: Date | null;
  currentTime: Date;
  reservations: Reservation[];
  selectedDate: Date;
  setCalendarView: (view: CalendarView) => void;
  setSelectedDate: (date: Date) => void;
  timeSlots: string[];
  tournamentMatches: CalendarTournamentMatch[];
}) {
  const weekStart = startOfWeek(selectedDate, { weekStartsOn: 1 });
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const weekdayLabels = days.map((day) => formatWeekdayTiny(day));

  return (
    <div className="w-full overflow-hidden rounded-md border border-[#ddd7c8] bg-[#fffdf8] p-1">
      <div className="grid w-full grid-cols-7 gap-0.5 min-[380px]:gap-1">
        {weekdayLabels.map((label, index) => (
          <div
            className="min-w-0 px-0.5 py-1 text-center text-[9px] font-semibold uppercase text-[#68756b] min-[380px]:text-[10px] sm:text-xs"
            key={`${label}-${index}`}
          >
            {label}
          </div>
        ))}
      {days.map((day) => {
        const canOpenDay = !minimumCalendarDate || startOfDay(day) >= minimumCalendarDate;
        const dayReservations = reservations.filter(
          (reservation) =>
            isConfirmedReservation(reservation) &&
            isSameDay(new Date(reservation.starts_at), day),
        );
        const visibleReservationCount = canOpenDay ? dayReservations.length : 0;
        const dayTournamentMatches = tournamentMatches.filter((match) =>
          isSameDay(new Date(match.starts_at), day),
        );
        const tournamentMatchCount = dayTournamentMatches.length;
        const tournamentIndicatorColor =
          dayTournamentMatches[0]?.tournament_color;
        const status = visibleDayAvailability(
          day,
          bookingWindowDays,
          currentTime,
          timeSlots,
        );

        return (
          <button
            className={`min-h-20 min-w-0 overflow-hidden rounded border p-0.5 text-left transition min-[380px]:p-1 sm:min-h-32 sm:p-2 ${
              status === "past"
                ? "border-[#eee7db] bg-[#f1eee5] text-[#8b8f86]"
                : status === "bookable"
                ? "border-[#9ec596] bg-[#f0f8ef] hover:bg-[#e3f1df]"
                : "border-[#ddd7c8] bg-[#fffdf8] hover:bg-[#f7f1e5]"
            } ${canOpenDay ? "" : "cursor-not-allowed opacity-70"}`}
            disabled={!canOpenDay}
            key={day.toISOString()}
            onClick={() => {
              setSelectedDate(day);
              setCalendarView("day");
            }}
            type="button"
          >
            <p className="text-center text-xs font-semibold sm:text-sm">
              {format(day, "d")}
            </p>
            <p className="mt-1 truncate text-center text-[9px] text-[#68756b] min-[380px]:text-[10px] sm:text-xs">
              {visibleReservationCount > 0
                ? `${visibleReservationCount} rez.`
                : ""}
            </p>
            {tournamentMatchCount ? (
              <p
                className="mt-0.5 truncate text-center text-[8px] font-bold min-[380px]:text-[9px] sm:text-xs"
                style={{ color: tournamentIndicatorColor }}
              >
                {tournamentMatchCount} turnuva
              </p>
            ) : null}
          </button>
        );
      })}
      </div>
    </div>
  );
}

function MonthCalendar({
  bookingWindowDays,
  minimumCalendarDate,
  currentTime,
  reservations,
  selectedDate,
  setCalendarView,
  setSelectedDate,
  timeSlots,
  tournamentMatches,
}: {
  bookingWindowDays: number;
  minimumCalendarDate: Date | null;
  currentTime: Date;
  reservations: Reservation[];
  selectedDate: Date;
  setCalendarView: (view: CalendarView) => void;
  setSelectedDate: (date: Date) => void;
  timeSlots: string[];
  tournamentMatches: CalendarTournamentMatch[];
}) {
  const monthAnchor = startOfMonth(selectedDate);
  const days = buildMonthDays(monthAnchor);
  const weekdayLabels = Array.from({ length: 7 }, (_, index) =>
    formatWeekdayTiny(addDays(startOfWeek(monthAnchor, { weekStartsOn: 1 }), index)),
  );

  return (
    <div className="w-full overflow-hidden rounded-md border border-[#ddd7c8] bg-[#fffdf8] p-1">
      <div className="grid w-full grid-cols-7 gap-0.5 min-[380px]:gap-1">
        {weekdayLabels.map((label, index) => (
          <div
            className="min-w-0 px-0.5 py-1 text-center text-[9px] font-semibold uppercase text-[#68756b] min-[380px]:text-[10px] sm:text-xs"
            key={`${label}-${index}`}
          >
            {label}
          </div>
        ))}
      {days.map((day) => {
        const canOpenDay = !minimumCalendarDate || startOfDay(day) >= minimumCalendarDate;
        const count = reservations.filter(
          (reservation) =>
            isConfirmedReservation(reservation) &&
            isSameDay(new Date(reservation.starts_at), day),
        ).length;
        const visibleCount = canOpenDay ? count : 0;
        const dayTournamentMatches = tournamentMatches.filter((match) =>
          isSameDay(new Date(match.starts_at), day),
        );
        const tournamentMatchCount = dayTournamentMatches.length;
        const tournamentIndicatorColor =
          dayTournamentMatches[0]?.tournament_color;
        const status = visibleDayAvailability(
          day,
          bookingWindowDays,
          currentTime,
          timeSlots,
        );
        const isMonthDay = isCurrentMonth(day, monthAnchor);

        return (
          <button
            className={`min-h-16 min-w-0 overflow-hidden rounded border p-0.5 text-left transition min-[380px]:p-1 sm:min-h-24 sm:p-2 ${
              status === "past" || !isMonthDay
                ? "border-[#eee7db] bg-[#f1eee5] text-[#8b8f86]"
                : status === "bookable"
                ? "border-[#9ec596] bg-[#f0f8ef] hover:bg-[#e3f1df]"
                : "border-[#ddd7c8] bg-[#fffdf8] hover:bg-[#f7f1e5]"
            } ${canOpenDay ? "" : "cursor-not-allowed opacity-70"}`}
            disabled={!canOpenDay}
            key={day.toISOString()}
            onClick={() => {
              setSelectedDate(day);
              setCalendarView("day");
            }}
            type="button"
          >
            <p className="text-center text-xs font-semibold sm:text-sm">
              {format(day, "d")}
            </p>
            <p className="mt-1 truncate text-center text-[9px] text-[#68756b] min-[380px]:text-[10px] sm:text-xs">
              {visibleCount > 0 ? `${visibleCount} rez.` : ""}
            </p>
            {tournamentMatchCount ? (
              <p
                className="mt-0.5 truncate text-center text-[8px] font-bold min-[380px]:text-[9px] sm:text-xs"
                style={{ color: tournamentIndicatorColor }}
              >
                {tournamentMatchCount} turnuva
              </p>
            ) : null}
          </button>
        );
      })}
      </div>
    </div>
  );
}

function ReservationsPanel({
  canManageAll,
  canCreateReservation,
  canEditReservation,
  currentTime,
  onCancel,
  onCreateReservation,
  onEdit,
  onShowAllChange,
  reservations,
  showAll,
  userId,
}: {
  canManageAll: boolean;
  canCreateReservation: boolean;
  canEditReservation: (reservation: Reservation) => boolean;
  currentTime: Date;
  onCancel: (reservation: Reservation) => void;
  onCreateReservation: () => void;
  onEdit: (reservation: Reservation) => void;
  onShowAllChange: (value: boolean) => void;
  reservations: Reservation[];
  showAll: boolean;
  userId: string;
}) {
  const visibleReservations =
    canManageAll && showAll
      ? reservations
      : reservations.filter((reservation) => reservation.user_id === userId ||
          (reservation.trainer_id === userId && canEditReservation(reservation)));
  const sorted = visibleReservations
    .filter(
      (reservation) =>
        isConfirmedReservation(reservation) &&
        (isFutureReservation(reservation, currentTime) ||
          ((reservation.trainer_id === userId || !canManageAll) && canEditReservation(reservation))),
    )
    .sort(
      (a, b) =>
        new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime(),
    );

  const createReservationButton = canCreateReservation ? (
    <button
      className="inline-flex h-11 w-full items-center justify-center rounded-md bg-[#237000] px-4 text-sm font-semibold text-white hover:bg-[#1f6500]"
      onClick={onCreateReservation}
      type="button"
    >
      Yeni Rezervasyon
    </button>
  ) : null;

  if (sorted.length === 0) {
    return (
      <div className="space-y-3">
        {createReservationButton}
        {canManageAll ? (
          <ReservationListHeader
            onShowAllChange={onShowAllChange}
            showAll={showAll}
          />
        ) : null}
        <EmptyState
          title="Rezervasyon yok"
          text={
            canManageAll && showAll
              ? "Henüz oluşturulmuş rezervasyon bulunmuyor."
              : "Gelecek rezervasyonunuz bulunmuyor."
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {createReservationButton}
      {canManageAll ? (
        <ReservationListHeader
          onShowAllChange={onShowAllChange}
          showAll={showAll}
        />
      ) : null}
      {sorted.map((reservation) => {
        const startsAt = new Date(reservation.starts_at);
        const reservationLines = getReservationDisplayLines(reservation);
        const isMine = reservation.user_id === userId;
        const isFuture = isFutureReservation(reservation, currentTime);
        const canCancel = isMine && isFuture && reservation.status === "confirmed";
        const canManageReservation = canEditReservation(reservation);

        return (
          <div
            className="flex items-center justify-between gap-3 rounded-md border border-[#ddd7c8] bg-[#fffdf8] p-3 sm:p-4"
            key={reservation.id}
          >
            <div className="min-w-0">
              <div className="space-y-0.5">
                {reservationLines.map((line, index) => (
                  <p
                    className="truncate text-sm font-semibold sm:text-base"
                    key={`${line}-${index}`}
                  >
                    {line}
                  </p>
                ))}
              </div>
              <div className="mt-1 space-y-0.5 text-xs leading-5 text-[#68756b] sm:text-sm">
                <p className="truncate">
                  {reservation.courts?.name ?? "Kort"}
                </p>
                <p className="truncate">
                  {format(startsAt, "dd.MM.yyyy")} · {formatWeekdayLong(startsAt)}
                </p>
                <p className="truncate">
                  {formatTime(startsAt)} - {formatTime(new Date(reservation.ends_at))}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {canManageReservation ? (
                <button
                  aria-label="Düzenle"
                  className="grid size-10 place-items-center rounded-md border border-[#cfc8b8] text-[#17211c] hover:bg-[#eee9dd]"
                  onClick={() => onEdit(reservation)}
                  title="Düzenle"
                  type="button"
                >
                  <Pencil size={16} />
                </button>
              ) : null}
              {canCancel ? (
                <button
                  className="inline-flex h-10 items-center justify-center rounded-md border border-[#cfc8b8] px-3 text-sm font-medium hover:bg-[#eee9dd]"
                  onClick={() => onCancel(reservation)}
                  type="button"
                >
                  İptal et
                </button>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function MessagesPanel({
  currentTime,
  notifications,
  onRefresh,
  userId,
}: {
  currentTime: Date;
  notifications: AppNotification[];
  onRefresh: () => void;
  userId: string;
}) {
  const rows = sortUserNotifications(notifications, userId, currentTime)
    .map((notification) => ({
      notification,
      sentAt: getNotificationLastSentAt(notification, currentTime),
    }))
    .filter(
      (
        row,
      ): row is {
        notification: AppNotification;
        sentAt: Date;
      } => Boolean(row.sentAt),
    );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3 rounded-md border border-[#ddd7c8] bg-[#fffdf8] p-3 sm:p-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-md bg-[#e6f0e7] text-[#237000]">
            <MessageSquare size={18} />
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-semibold">Mesajlar</h2>
            <p className="mt-1 text-xs leading-5 text-[#68756b] sm:text-sm">
              Son gönderilen genel ve kişisel bildirimler.
            </p>
          </div>
        </div>
        <button
          aria-label="Mesajları yenile"
          className="grid size-10 shrink-0 place-items-center rounded-md border border-[#cfc8b8] text-[#17211c] hover:bg-[#eee9dd]"
          onClick={onRefresh}
          title="Mesajları yenile"
          type="button"
        >
          <RefreshCw size={16} />
        </button>
      </div>

      {rows.length === 0 ? (
        <EmptyState
          title="Mesaj yok"
          text="Henüz size gönderilmiş bir bildirim bulunmuyor."
        />
      ) : (
        <div className="space-y-3">
          {rows.map(({ notification, sentAt }) => {
            const isPersonal = Boolean(notification.target_user_id);

            return (
              <article
                className="rounded-md border border-[#ddd7c8] bg-[#fffdf8] p-3 sm:p-4"
                key={`${notification.id}-${sentAt.toISOString()}`}
              >
                <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span
                    className={`rounded-full px-2 py-1 ${
                      isPersonal
                        ? "bg-[#fff8df] text-[#5f4b19]"
                        : "bg-[#e6f0e7] text-[#237000]"
                    }`}
                  >
                    {isPersonal ? "Kişisel" : "Genel"}
                  </span>
                  <span className="rounded-full bg-[#f1eee5] px-2 py-1 text-[#546257]">
                    {notificationScheduleTypeLabels[notification.schedule_type]}
                  </span>
                  <span className="text-[#68756b]">
                    {formatMessageSentAt(sentAt)}
                  </span>
                </div>
                <p className="whitespace-pre-wrap text-sm font-medium leading-6 text-[#17211c] sm:text-base">
                  {notification.message}
                </p>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ReservationListHeader({
  onShowAllChange,
  showAll,
}: {
  onShowAllChange: (value: boolean) => void;
  showAll: boolean;
}) {
  return (
    <div className="flex items-center justify-between rounded-md border border-[#ddd7c8] bg-[#fffdf8] p-3">
      <h2 className="text-lg font-semibold">Rezervasyonlar</h2>
      <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#34443a]">
        Tüm
        <input
          checked={showAll}
          className="size-4"
          onChange={(event) => onShowAllChange(event.target.checked)}
          type="checkbox"
        />
      </label>
    </div>
  );
}

function ProfilePanel({
  form,
  isRequired,
  isSaving,
  isSchemaReady,
  notificationPermission,
  onFormChange,
  onNotificationPreferenceChange,
  onSubmit,
  profile,
}: {
  form: { full_name: string; skill_level: SkillLevel };
  isRequired: boolean;
  isSaving: boolean;
  isSchemaReady: boolean;
  notificationPermission: NotificationPermissionState;
  onFormChange: (form: { full_name: string; skill_level: SkillLevel }) => void;
  onNotificationPreferenceChange: (enabled: boolean) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  profile: Profile;
}) {
  const notificationSchemaReady = Object.prototype.hasOwnProperty.call(
    profile,
    "notification_enabled",
  );

  return (
    <section className="rounded-md border border-[#ddd7c8] bg-[#fffdf8] p-4 sm:p-5">
      <div className="mb-5 flex items-start gap-3">
        <div className="grid size-10 shrink-0 place-items-center rounded-md bg-[#e6f0e7] text-[#237000]">
          <UserIcon size={18} />
        </div>
        <div className="min-w-0">
          <p className="text-sm text-[#68756b]">{profile.email}</p>
          <h2 className="text-xl font-semibold">Profil</h2>
          {isRequired ? (
            <p className="mt-1 text-sm font-medium text-[#a0543b]">
              Devam etmek için ad soyad ve seviye girilmeli.
            </p>
          ) : null}
          {!isSchemaReady ? (
            <p className="mt-1 text-sm font-medium text-[#a0543b]">
              {"Profil SQL'i Supabase'de çalıştırılınca aktifleşecek."}
            </p>
          ) : null}
        </div>
      </div>

      <form className="grid gap-4 sm:max-w-lg" onSubmit={onSubmit}>
        <Field label="Ad soyad">
          <input
            className="input"
            disabled={!isSchemaReady}
            minLength={3}
            onChange={(event) =>
              onFormChange({ ...form, full_name: event.target.value })
            }
            placeholder="Ad Soyad"
            required
            value={form.full_name}
          />
        </Field>

        <Field label="Seviye">
          <select
            className="input"
            disabled={!isSchemaReady}
            onChange={(event) =>
              onFormChange({
                ...form,
                skill_level: event.target.value as SkillLevel,
              })
            }
            required
            value={form.skill_level}
          >
            {skillLevels.map((level) => (
              <option key={level} value={level}>
                {skillLevelLabels[level]}
              </option>
            ))}
          </select>
        </Field>

        <button
          className="primary-button"
          disabled={isSaving || !isSchemaReady}
          type="submit"
        >
          Profili kaydet
        </button>
      </form>

      <div className="mt-5 rounded-md border border-[#eee7db] bg-white p-3 sm:max-w-lg">
        <label className="flex items-center justify-between gap-3">
          <span>
            <span className="block text-sm font-semibold">Notificationlar</span>
            <span className="mt-1 block text-xs leading-5 text-[#68756b]">
              Admin duyuruları için tarayıcı bildirimi.
            </span>
          </span>
          <input
            checked={Boolean(profile.notification_enabled)}
            className="size-5"
            disabled={isSaving || !notificationSchemaReady}
            onChange={(event) =>
              onNotificationPreferenceChange(event.target.checked)
            }
            type="checkbox"
          />
        </label>
        {!notificationSchemaReady ? (
          <p className="mt-2 text-xs font-medium text-[#a0543b]">
            {"Notification SQL'i Supabase'de çalıştırılınca aktifleşecek."}
          </p>
        ) : null}
        {notificationSchemaReady && notificationPermission === "denied" ? (
          <p className="mt-2 text-xs font-medium text-[#a0543b]">
            Tarayıcı izni kapalı. Açmak için telefon veya tarayıcı ayarlarından
            izin vermek gerekiyor.
          </p>
        ) : null}
        {notificationSchemaReady && notificationPermission === "unsupported" ? (
          <p className="mt-2 text-xs font-medium text-[#a0543b]">
            Bu tarayıcı notification desteklemiyor.
          </p>
        ) : null}
      </div>
    </section>
  );
}

function AdminPanel({
  permissionsAdmin,
  leagueAdmin,
  defiligAdmin,
  adminNotifications,
  courts,
  currentProfile,
  currentTime,
  isSaving,
  members,
  newCourtName,
  onAddCourt,
  onCancelNotification,
  onCourtChange,
  onDeleteCourt,
  onMemberUpdate,
  onNewCourtNameChange,
  onSaveNotification,
  onSaveCourt,
  onSaveSettings,
  onSettingsDraftChange,
  onCreateTournament,
  onSelectedTournamentChange,
  onUpdateTournament,
  reservations,
  selectedTournamentId,
  settingsDraft,
  tournaments,
}: {
  permissionsAdmin: ReactNode;
  leagueAdmin: ReactNode;
  defiligAdmin: ReactNode;
  adminNotifications: AppNotification[];
  courts: Court[];
  currentProfile: Profile;
  currentTime: Date;
  isSaving: boolean;
  members: Profile[];
  newCourtName: string;
  onAddCourt: (event: FormEvent<HTMLFormElement>) => void;
  onCancelNotification: (notification: AppNotification) => void;
  onCourtChange: (courtId: string, fields: Partial<Court>) => void;
  onDeleteCourt: (court: Court) => void;
  onMemberUpdate: (memberId: string, fields: Partial<Profile>) => void;
  onNewCourtNameChange: (value: string) => void;
  onSaveNotification: (payload: AdminNotificationPayload) => Promise<boolean>;
  onSaveCourt: (courtId: string) => void;
  onSaveSettings: (event: FormEvent<HTMLFormElement>) => void;
  onSettingsDraftChange: (settings: ClubSettings) => void;
  onCreateTournament: (draft: TournamentDraft) => Promise<boolean>;
  onSelectedTournamentChange: (tournamentId: string) => void;
  onUpdateTournament: (
    tournamentId: string,
    draft: TournamentDraft,
  ) => Promise<TournamentDraft | null>;
  reservations: Reservation[];
  selectedTournamentId: string | null;
  settingsDraft: ClubSettings;
  tournaments: TournamentWithDetails[];
}) {
  const canManageRoles = currentProfile.app_role === "super_admin";
  const [adminTab, setAdminTab] = useState<AdminTab>("settings");
  const [memberFiltersOpen, setMemberFiltersOpen] = useState(false);
  const [memberSearch, setMemberSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<AppRole | "all">("all");
  const [skillFilter, setSkillFilter] = useState<SkillLevel | "all">("all");
  const [trainerFilter, setTrainerFilter] = useState<"all" | "yes" | "no">(
    "all",
  );
  const [bookingFilter, setBookingFilter] = useState<"all" | "yes" | "no">(
    "all",
  );
  const normalizedMemberSearch = normalizeFullName(memberSearch).toLocaleLowerCase(
    "tr-TR",
  );
  const visibleMembers = members.filter((member) => {
    const matchesSearch =
      !normalizedMemberSearch ||
      `${member.full_name ?? ""} ${member.email}`
        .toLocaleLowerCase("tr-TR")
        .includes(normalizedMemberSearch);
    const matchesRole = roleFilter === "all" || member.app_role === roleFilter;
    const matchesSkill =
      skillFilter === "all" ||
      (member.skill_level ?? "beginner") === skillFilter;
    const matchesTrainer =
      trainerFilter === "all" ||
      Boolean(member.is_trainer) === (trainerFilter === "yes");
    const matchesBooking =
      bookingFilter === "all" ||
      Boolean(member.can_book) === (bookingFilter === "yes");

    return (
      matchesSearch &&
      matchesRole &&
      matchesSkill &&
      matchesTrainer &&
      matchesBooking
    );
  });
  const activeMemberFilterCount =
    Number(Boolean(normalizedMemberSearch)) +
    Number(roleFilter !== "all") +
    Number(skillFilter !== "all") +
    Number(trainerFilter !== "all") +
    Number(bookingFilter !== "all");
  const hasMemberFilters = activeMemberFilterCount > 0;
  const [notificationDraft, setNotificationDraft] = useState(
    defaultNotificationDraft,
  );
  const notificationTargetOptions = uniqueProfiles([currentProfile, ...members]);
  const notificationTargetLabel = (targetUserId: string | null | undefined) => {
    if (!targetUserId) {
      return "Herkes";
    }

    const targetProfile = notificationTargetOptions.find(
      (member) => member.id === targetUserId,
    );

    return targetProfile?.full_name ?? targetProfile?.email ?? "Seçili kullanıcı";
  };
  const scheduledNotifications = adminNotifications.filter((notification) => {
    if (notification.status !== "active") {
      return false;
    }

    if (notification.schedule_type === "recurring") {
      return true;
    }

    return (
      notification.schedule_type === "scheduled" &&
      new Date(notification.starts_at) > new Date()
    );
  });

  async function submitNotification(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const didSave = await onSaveNotification(
      notificationDraftToPayload(notificationDraft),
    );

    if (didSave) {
      setNotificationDraft(defaultNotificationDraft());
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="grid grid-cols-3 rounded-md border border-[#cfc8b8] bg-white p-1 sm:grid-cols-6">
        {(Object.keys(adminTabLabels) as AdminTab[]).map((tab) => (
          <button
            className={`h-10 min-w-0 rounded px-1 text-xs font-semibold min-[380px]:px-2 min-[380px]:text-sm ${
              adminTab === tab
                ? "bg-[#237000] text-white"
                : "text-[#546257] hover:bg-[#eee9dd]"
            }`}
            key={tab}
            onClick={() => setAdminTab(tab)}
            type="button"
          >
            {adminTabLabels[tab]}
          </button>
        ))}
      </div>

      {adminTab === "permissions" ? permissionsAdmin : null}
      {adminTab === "league" ? leagueAdmin : null}
      {adminTab === "defilig" ? defiligAdmin : null}

      {adminTab === "settings" ? (
        <>
      <AdminFoldout icon={<ShieldCheck size={20} />} title="Rezervasyon Ayarları">
        <form className="grid gap-4 md:grid-cols-2" onSubmit={onSaveSettings}>
          <Field label="Açılış saati">
            <select
              className="input"
              onChange={(event) =>
                onSettingsDraftChange({
                  ...settingsDraft,
                  opening_time: event.target.value,
                })
              }
              value={normalizeTime(settingsDraft.opening_time)}
            >
              {openingTimeOptions
                .filter(
                  (time) =>
                    clockTimeToMinutes(time) <
                    clockTimeToMinutes(settingsDraft.closing_time),
                )
                .map((time) => (
                  <option key={time} value={time}>
                    {time}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Kapanış saati">
            <select
              className="input"
              onChange={(event) =>
                onSettingsDraftChange({
                  ...settingsDraft,
                  closing_time: event.target.value,
                })
              }
              value={normalizeTime(settingsDraft.closing_time)}
            >
              {closingTimeOptions
                .filter(
                  (time) =>
                    clockTimeToMinutes(time) >
                    clockTimeToMinutes(settingsDraft.opening_time),
                )
                .map((time) => (
                  <option key={time} value={time}>
                    {time}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Rezervasyon süresi">
            <select
              className="input"
              onChange={(event) =>
                onSettingsDraftChange({
                  ...settingsDraft,
                  reservation_slot_minutes: Number(event.target.value),
                })
              }
              value={settingsDraft.reservation_slot_minutes}
            >
              {[30, 45, 60, 90, 120].map((minutes) => (
                <option key={minutes} value={minutes}>
                  {minutes} dakika
                </option>
              ))}
            </select>
          </Field>
          <Field label="Aktif rezervasyon limiti">
            <input
              className="input"
              min={1}
              onChange={(event) =>
                onSettingsDraftChange({
                  ...settingsDraft,
                  max_active_reservations: Number(event.target.value),
                })
              }
              type="number"
              value={settingsDraft.max_active_reservations}
            />
          </Field>
          <Field label="App üyesi rezervasyon penceresi">
            <input
              className="input"
              min={0}
              onChange={(event) =>
                onSettingsDraftChange({
                  ...settingsDraft,
                  default_booking_days_ahead: Number(event.target.value),
                })
              }
              type="number"
              value={settingsDraft.default_booking_days_ahead}
            />
          </Field>
          <Field label="Kulüp üyesi rezervasyon penceresi">
            <input
              className="input"
              min={0}
              onChange={(event) =>
                onSettingsDraftChange({
                  ...settingsDraft,
                  club_member_booking_days_ahead: Number(event.target.value),
                })
              }
              type="number"
              value={settingsDraft.club_member_booking_days_ahead}
            />
          </Field>
          <Field label="İptal son süresi">
            <input
              className="input"
              min={0}
              onChange={(event) =>
                onSettingsDraftChange({
                  ...settingsDraft,
                  cancellation_deadline_hours: Number(event.target.value),
                })
              }
              type="number"
              value={settingsDraft.cancellation_deadline_hours}
            />
          </Field>

          <div className="md:col-span-2">
            <button className="primary-button" disabled={isSaving} type="submit">
              Ayarları kaydet
            </button>
          </div>
        </form>
      </AdminFoldout>

      <AdminFoldout icon={<Bell size={20} />} title="Bildirimler">
        <form className="grid gap-4" onSubmit={submitNotification}>
          <Field label="Bildirim metni">
            <textarea
              className="input min-h-24 resize-y py-3"
              onChange={(event) =>
                setNotificationDraft({
                  ...notificationDraft,
                  message: event.target.value,
                })
              }
              placeholder="Kullanıcılara gönderilecek metin"
              required
              value={notificationDraft.message}
            />
          </Field>

          <Field label="Alıcı">
            <select
              className="input"
              onChange={(event) =>
                setNotificationDraft({
                  ...notificationDraft,
                  target_user_id: event.target.value,
                })
              }
              value={notificationDraft.target_user_id}
            >
              <option value="">Herkes</option>
              {notificationTargetOptions.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.full_name ?? member.email ?? "İsim yok"}
                </option>
              ))}
            </select>
          </Field>

          <div className="grid grid-cols-3 rounded-md border border-[#cfc8b8] bg-white p-1">
            {(Object.keys(notificationScheduleTypeLabels) as NotificationScheduleType[]).map(
              (scheduleType) => (
                <button
                  className={`h-10 rounded px-2 text-sm font-semibold ${
                    notificationDraft.schedule_type === scheduleType
                      ? "bg-[#237000] text-white"
                      : "text-[#546257] hover:bg-[#eee9dd]"
                  }`}
                  key={scheduleType}
                  onClick={() =>
                    setNotificationDraft({
                      ...notificationDraft,
                      schedule_type: scheduleType,
                    })
                  }
                  type="button"
                >
                  {notificationScheduleTypeLabels[scheduleType]}
                </button>
              ),
            )}
          </div>

          {notificationDraft.schedule_type !== "instant" ? (
            <div className="grid gap-3 md:grid-cols-2">
              <Field
                label={
                  notificationDraft.schedule_type === "recurring"
                    ? "Başlangıç tarihi"
                    : "Gönderim tarihi"
                }
              >
                <input
                  className="input"
                  onChange={(event) =>
                    setNotificationDraft({
                      ...notificationDraft,
                      starts_date: event.target.value,
                    })
                  }
                  required
                  type="date"
                  value={notificationDraft.starts_date}
                />
              </Field>
              <Field
                label={
                  notificationDraft.schedule_type === "recurring"
                    ? "Başlangıç saati"
                    : "Gönderim saati"
                }
              >
                <input
                  className="input"
                  onChange={(event) =>
                    setNotificationDraft({
                      ...notificationDraft,
                      starts_time: event.target.value,
                    })
                  }
                  required
                  type="time"
                  value={notificationDraft.starts_time}
                />
              </Field>
            </div>
          ) : null}

          {notificationDraft.schedule_type === "recurring" ? (
            <div className="grid gap-3 rounded-md border border-[#eee7db] bg-white p-3 md:grid-cols-2">
              <Field label="Aralık">
                <div className="grid grid-cols-[minmax(0,1fr)_100px] gap-2 sm:grid-cols-[1fr_120px]">
                  <input
                    className="input"
                    min={1}
                    onChange={(event) =>
                      setNotificationDraft({
                        ...notificationDraft,
                        interval_count: Number(event.target.value),
                      })
                    }
                    required
                    type="number"
                    value={notificationDraft.interval_count}
                  />
                  <select
                    className="input"
                    onChange={(event) =>
                      setNotificationDraft({
                        ...notificationDraft,
                        interval_unit:
                          event.target.value as NotificationIntervalUnit,
                      })
                    }
                    value={notificationDraft.interval_unit}
                  >
                    {(Object.keys(notificationIntervalUnitLabels) as NotificationIntervalUnit[]).map(
                      (unit) => (
                        <option key={unit} value={unit}>
                          {notificationIntervalUnitLabels[unit]}
                        </option>
                      ),
                    )}
                  </select>
                </div>
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Bitiş tarihi">
                  <input
                    className="input"
                    onChange={(event) =>
                      setNotificationDraft({
                        ...notificationDraft,
                        expires_date: event.target.value,
                      })
                    }
                    type="date"
                    value={notificationDraft.expires_date}
                  />
                </Field>
                <Field label="Bitiş saati">
                  <input
                    className="input"
                    disabled={!notificationDraft.expires_date}
                    onChange={(event) =>
                      setNotificationDraft({
                        ...notificationDraft,
                        expires_time: event.target.value,
                      })
                    }
                    type="time"
                    value={notificationDraft.expires_time}
                  />
                </Field>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <button
              className="primary-button inline-flex items-center gap-2"
              disabled={isSaving}
              type="submit"
            >
              <Send size={16} />
              Gönder
            </button>
            {notificationDraft.id ? (
              <button
                className="secondary-button"
                onClick={() => setNotificationDraft(defaultNotificationDraft())}
                type="button"
              >
                Vazgeç
              </button>
            ) : null}
          </div>
        </form>

        <div className="mt-6">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#34443a]">
            <CalendarClock size={17} />
            Zamanlı / sürekli bildirimler
          </div>

          {scheduledNotifications.length === 0 ? (
            <div className="rounded-md border border-[#eee7db] bg-white p-3 text-sm text-[#68756b]">
              Aktif zamanlı veya sürekli bildirim yok.
            </div>
          ) : (
            <div className="grid gap-2">
              {scheduledNotifications.map((notification) => (
                <div
                  className="flex flex-col gap-3 rounded-md border border-[#eee7db] bg-white p-3 sm:flex-row sm:items-start sm:justify-between"
                  key={notification.id}
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#68756b]">
                      <span>{notificationScheduleTypeLabels[notification.schedule_type]}</span>
                      <span>{notificationTargetLabel(notification.target_user_id)}</span>
                      <span>{formatNotificationDate(notification.starts_at)}</span>
                      {notification.schedule_type === "recurring" ? (
                        <span>
                          Her {formatNotificationInterval(notification.interval_minutes)}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-1 text-sm font-medium leading-5">
                      {notification.message}
                    </p>
                    {notification.expires_at &&
                    notification.schedule_type === "recurring" ? (
                      <p className="mt-1 text-xs text-[#68756b]">
                        Bitiş: {formatNotificationDate(notification.expires_at)}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 justify-end gap-2">
                    <button
                      aria-label="Düzenle"
                      className="grid size-9 place-items-center rounded-md border border-[#cfc8b8] hover:bg-[#eee9dd]"
                      onClick={() =>
                        setNotificationDraft(draftFromNotification(notification))
                      }
                      title="Düzenle"
                      type="button"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      className="h-9 rounded-md border border-[#a0543b] px-3 text-sm font-semibold text-[#a0543b] hover:bg-[#f7ece7]"
                      onClick={() => onCancelNotification(notification)}
                      type="button"
                    >
                      İptal
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </AdminFoldout>

      <AdminFoldout icon={<CalendarDays size={20} />} title="Kortlar">
        <form className="mb-4 flex flex-col gap-2 sm:flex-row" onSubmit={onAddCourt}>
          <input
            className="input"
            onChange={(event) => onNewCourtNameChange(event.target.value)}
            placeholder="Yeni kort adı"
            value={newCourtName}
          />
          <button className="primary-button sm:w-36" type="submit">
            Kort ekle
          </button>
        </form>

        <div className="space-y-3">
          {courts.map((court) => (
            <div
              className={`grid gap-3 rounded-md border border-[#eee7db] bg-white p-3 ${
                canManageRoles
                  ? "md:grid-cols-[1fr_110px_120px_96px_80px]"
                  : "md:grid-cols-[1fr_110px_120px_96px]"
              }`}
              key={court.id}
            >
              <input
                className="input"
                onChange={(event) =>
                  onCourtChange(court.id, { name: event.target.value })
                }
                value={court.name}
              />
              <input
                className="input"
                min={1}
                onChange={(event) =>
                  onCourtChange(court.id, {
                    display_order: Number(event.target.value),
                  })
                }
                type="number"
                value={court.display_order}
              />
              <label className="flex h-11 items-center gap-2 rounded-md border border-[#cfc8b8] px-3 text-sm">
                <input
                  checked={court.is_active}
                  onChange={(event) =>
                    onCourtChange(court.id, { is_active: event.target.checked })
                  }
                  type="checkbox"
                />
                Aktif
              </label>
              <button
                className="secondary-button"
                onClick={() => onSaveCourt(court.id)}
                type="button"
              >
                Kaydet
              </button>
              {canManageRoles ? (
                <button
                  className="secondary-button border-[#a0543b] text-[#a0543b]"
                  onClick={() => onDeleteCourt(court)}
                  type="button"
                >
                  Sil
                </button>
              ) : null}
            </div>
          ))}
        </div>
      </AdminFoldout>
        </>
      ) : null}

      {adminTab === "members" ? (
      <AdminFoldout icon={<Users size={20} />} title="Üyeler">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div className="text-sm font-medium text-[#68756b]">
            {visibleMembers.length} / {members.length} üye
          </div>
          <button
            aria-expanded={memberFiltersOpen}
            className={`inline-flex h-10 items-center justify-center gap-2 rounded-md border px-3 text-sm font-semibold ${
              memberFiltersOpen || hasMemberFilters
                ? "border-[#237000] bg-[#eff7ec] text-[#237000]"
                : "border-[#ddd7c8] bg-white text-[#31382f]"
            }`}
            onClick={() => setMemberFiltersOpen((isOpen) => !isOpen)}
            type="button"
          >
            <SlidersHorizontal size={17} />
            Filtreler
            {hasMemberFilters ? (
              <span className="rounded-full bg-[#237000] px-2 py-0.5 text-xs text-white">
                {activeMemberFilterCount}
              </span>
            ) : null}
          </button>
        </div>

        {memberFiltersOpen ? (
          <div className="mb-4 grid gap-3 rounded-md border border-[#eee7db] bg-white p-3 md:grid-cols-5">
            <input
              className="input input-compact md:col-span-2"
              onChange={(event) => setMemberSearch(event.target.value)}
              placeholder="İsim veya e-posta ara"
              value={memberSearch}
            />
            <select
              className="input input-compact"
              onChange={(event) =>
                setTrainerFilter(event.target.value as "all" | "yes" | "no")
              }
              value={trainerFilter}
            >
              <option value="all">Tüm hocalar</option>
              <option value="yes">Sadece eğitmen</option>
              <option value="no">Eğitmen değil</option>
            </select>
            <select
              className="input input-compact"
              onChange={(event) =>
                setBookingFilter(event.target.value as "all" | "yes" | "no")
              }
              value={bookingFilter}
            >
              <option value="all">Tüm yetkiler</option>
              <option value="yes">Rez. yetkili</option>
              <option value="no">Yetkisiz</option>
            </select>
            <select
              className="input input-compact"
              onChange={(event) =>
                setRoleFilter(event.target.value as AppRole | "all")
              }
              value={roleFilter}
            >
              <option value="all">Tüm roller</option>
              {(Object.keys(roleLabels) as AppRole[]).map((role) => (
                <option key={role} value={role}>
                  {roleLabels[role]}
                </option>
              ))}
            </select>
            <select
              className="input input-compact md:col-start-5"
              onChange={(event) =>
                setSkillFilter(event.target.value as SkillLevel | "all")
              }
              value={skillFilter}
            >
              <option value="all">Tüm seviyeler</option>
              {skillLevels.map((level) => (
                <option key={level} value={level}>
                  {skillLevelLabels[level]}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="grid gap-3 md:hidden">
          {visibleMembers.map((member) => (
            <MemberMobileCard
              canEdit={
                canManageRoles || member.app_role !== "super_admin"
              }
              canManageRoles={canManageRoles}
              key={member.id}
              member={member}
              onMemberUpdate={onMemberUpdate}
            />
          ))}
        </div>

        <div className="hidden overflow-x-auto md:block">
          <table className="min-w-[1160px] w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#e6dfd2] text-left text-[#68756b]">
                <th className="py-3 pr-3 font-medium">Ad soyad</th>
                <th className="py-3 pr-3 font-medium">E-posta</th>
                <th className="py-3 pr-3 font-medium">Seviye</th>
                <th className="py-3 pr-3 font-medium">Kulüp üyesi</th>
                <th className="py-3 pr-3 font-medium">Rez. yetkisi</th>
                <th className="py-3 pr-3 font-medium">Eğitmen</th>
                <th className="py-3 pr-3 font-medium">Gün limiti</th>
                {canManageRoles ? (
                  <th className="py-3 pr-3 font-medium">Rol</th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {visibleMembers.map((member) => {
                const canEditMember =
                  canManageRoles || member.app_role !== "super_admin";

                return (
                  <tr className="border-b border-[#eee7db]" key={member.id}>
                    <td className="py-3 pr-3">
                      <input
                        className="input min-w-44"
                        defaultValue={member.full_name ?? ""}
                        disabled={!canEditMember}
                        onBlur={(event) =>
                          onMemberUpdate(member.id, {
                            full_name:
                              normalizeFullName(event.target.value) || null,
                          })
                        }
                        placeholder="İsim yok"
                      />
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-medium">{member.email}</div>
                      <div className="text-xs text-[#68756b]">
                        {roleLabels[member.app_role]}
                      </div>
                    </td>
                    <td className="py-3 pr-3">
                      <select
                        className="input min-w-36"
                        defaultValue={member.skill_level ?? "beginner"}
                        disabled={!canEditMember}
                        onChange={(event) =>
                          onMemberUpdate(member.id, {
                            skill_level: event.target.value as SkillLevel,
                          })
                        }
                      >
                        {skillLevels.map((level) => (
                          <option key={level} value={level}>
                            {skillLevelLabels[level]}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3 pr-3">
                      <input
                        checked={member.is_club_member}
                        disabled={!canEditMember}
                        onChange={(event) =>
                          onMemberUpdate(member.id, {
                            is_club_member: event.target.checked,
                          })
                        }
                        type="checkbox"
                      />
                    </td>
                    <td className="py-3 pr-3">
                      <input
                        checked={Boolean(member.can_book)}
                        disabled={!canEditMember}
                        onChange={(event) =>
                          onMemberUpdate(member.id, {
                            can_book: event.target.checked,
                          })
                        }
                        type="checkbox"
                      />
                    </td>
                    <td className="py-3 pr-3">
                      <input
                        checked={Boolean(member.is_trainer)}
                        disabled={!canEditMember}
                        onChange={(event) =>
                          onMemberUpdate(member.id, {
                            is_trainer: event.target.checked,
                          })
                        }
                        type="checkbox"
                      />
                    </td>
                    <td className="py-3 pr-3">
                      <input
                        className="input max-w-28"
                        defaultValue={member.reservation_days_ahead ?? ""}
                        disabled={!canEditMember}
                        min={0}
                        onBlur={(event) =>
                          onMemberUpdate(member.id, {
                            reservation_days_ahead: event.target.value
                              ? Number(event.target.value)
                              : null,
                          })
                        }
                        placeholder="Varsayılan"
                        type="number"
                      />
                    </td>
                    {canManageRoles ? (
                      <td className="py-3 pr-3">
                        <select
                          className="input max-w-40"
                          onChange={(event) =>
                            onMemberUpdate(member.id, {
                              app_role: event.target.value as AppRole,
                            })
                          }
                          value={member.app_role}
                        >
                          {(Object.keys(roleLabels) as AppRole[]).map((role) => (
                            <option key={role} value={role}>
                              {roleLabels[role]}
                            </option>
                          ))}
                        </select>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </AdminFoldout>
      ) : null}

      {adminTab === "reports" ? (
        <AdminReportsPanel
          courts={courts}
          currentProfile={currentProfile}
          currentTime={currentTime}
          members={members}
          reservations={reservations}
          settings={settingsDraft}
          tournaments={tournaments}
        />
      ) : null}

      {adminTab === "tournaments" ? (
        <TournamentAdminPanel
          courts={courts}
          isSaving={isSaving}
          onCreateTournament={onCreateTournament}
          onSelectedTournamentChange={onSelectedTournamentChange}
          onUpdateTournament={onUpdateTournament}
          selectedTournamentId={selectedTournamentId}
          tournaments={tournaments}
        />
      ) : null}
    </div>
  );
}

function MemberMobileCard({
  canEdit,
  canManageRoles,
  member,
  onMemberUpdate,
}: {
  canEdit: boolean;
  canManageRoles: boolean;
  member: Profile;
  onMemberUpdate: (memberId: string, fields: Partial<Profile>) => void;
}) {
  return (
    <article className="min-w-0 rounded-md border border-[#eee7db] bg-white p-3">
      <div className="mb-3 min-w-0 border-b border-[#eee7db] pb-3">
        <p className="truncate text-sm font-semibold">
          {member.full_name || "İsim yok"}
        </p>
        <p className="mt-0.5 break-all text-xs text-[#68756b]">{member.email}</p>
      </div>

      <div className="grid gap-3">
        <Field label="Ad soyad">
          <input
            className="input input-compact"
            defaultValue={member.full_name ?? ""}
            disabled={!canEdit}
            onBlur={(event) =>
              onMemberUpdate(member.id, {
                full_name: normalizeFullName(event.target.value) || null,
              })
            }
            placeholder="İsim yok"
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Seviye">
            <select
              className="input input-compact"
              defaultValue={member.skill_level ?? "beginner"}
              disabled={!canEdit}
              onChange={(event) =>
                onMemberUpdate(member.id, {
                  skill_level: event.target.value as SkillLevel,
                })
              }
            >
              {skillLevels.map((level) => (
                <option key={level} value={level}>
                  {skillLevelLabels[level]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Gün limiti">
            <input
              className="input input-compact"
              defaultValue={member.reservation_days_ahead ?? ""}
              disabled={!canEdit}
              min={0}
              onBlur={(event) =>
                onMemberUpdate(member.id, {
                  reservation_days_ahead: event.target.value
                    ? Number(event.target.value)
                    : null,
                })
              }
              placeholder="Varsayılan"
              type="number"
            />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <MemberCheckbox
            checked={member.is_club_member}
            disabled={!canEdit}
            label="Kulüp üyesi"
            onChange={(checked) =>
              onMemberUpdate(member.id, { is_club_member: checked })
            }
          />
          <MemberCheckbox
            checked={Boolean(member.can_book)}
            disabled={!canEdit}
            label="Rez. yetkisi"
            onChange={(checked) =>
              onMemberUpdate(member.id, { can_book: checked })
            }
          />
          <MemberCheckbox
            checked={Boolean(member.is_trainer)}
            disabled={!canEdit}
            label="Eğitmen"
            onChange={(checked) =>
              onMemberUpdate(member.id, { is_trainer: checked })
            }
          />
          <div className="flex min-h-10 items-center rounded-md border border-[#eee7db] px-3 text-xs font-medium text-[#68756b]">
            {roleLabels[member.app_role]}
          </div>
        </div>

        {canManageRoles ? (
          <Field label="Rol">
            <select
              className="input input-compact"
              onChange={(event) =>
                onMemberUpdate(member.id, {
                  app_role: event.target.value as AppRole,
                })
              }
              value={member.app_role}
            >
              {(Object.keys(roleLabels) as AppRole[]).map((role) => (
                <option key={role} value={role}>
                  {roleLabels[role]}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
      </div>
    </article>
  );
}

function MemberCheckbox({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex min-h-10 items-center gap-2 rounded-md border border-[#eee7db] px-3 text-xs font-semibold">
      <input
        checked={checked}
        className="size-4 shrink-0"
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        type="checkbox"
      />
      <span className="min-w-0 leading-tight">{label}</span>
    </label>
  );
}

function AdminReportsPanel({
  courts,
  currentProfile,
  currentTime,
  members,
  reservations,
  settings,
  tournaments,
}: {
  courts: Court[];
  currentProfile: Profile;
  currentTime: Date;
  members: Profile[];
  reservations: Reservation[];
  settings: ClubSettings;
  tournaments: TournamentWithDetails[];
}) {
  const memberOptions = useMemo(
    () => uniqueProfiles([currentProfile, ...members]),
    [currentProfile, members],
  );
  const [selectedMemberId, setSelectedMemberId] = useState("all");
  const [reportRange, setReportRange] =
    useState<AdminReportRange>("this_month");
  const [detailSortField, setDetailSortField] =
    useState<AdminReportSortField>("date");
  const [detailSortDirection, setDetailSortDirection] =
    useState<SortDirection>("asc");
  const [isDownloading, setIsDownloading] = useState(false);
  const [customStartDate, setCustomStartDate] = useState(() =>
    dateInputValue(startOfLocalMonth(new Date())),
  );
  const [customEndDate, setCustomEndDate] = useState(() =>
    dateInputValue(new Date()),
  );
  const reportDateRange = getReportDateRange(
    reportRange,
    customStartDate,
    customEndDate,
    currentTime,
  );
  const isDateRangeValid = reportDateRange.start <= reportDateRange.end;
  const memberMap = useMemo(
    () => new Map(memberOptions.map((member) => [member.id, member])),
    [memberOptions],
  );
  const selectedMember =
    selectedMemberId === "all" ? null : memberMap.get(selectedMemberId) ?? null;
  const reportReservations = useMemo(() => {
    if (!isDateRangeValid) {
      return [];
    }

    return reservations
      .filter((reservation) => {
        const startsAt = new Date(reservation.starts_at);
        return (
          isConfirmedReservation(reservation) &&
          startsAt >= reportDateRange.start &&
          startsAt <= reportDateRange.end &&
          (selectedMemberId === "all" ||
            reservation.user_id === selectedMemberId)
        );
      })
      .sort(
        (first, second) =>
          new Date(first.starts_at).getTime() -
          new Date(second.starts_at).getTime(),
      );
  }, [
    isDateRangeValid,
    reportDateRange.end,
    reportDateRange.start,
    reservations,
    selectedMemberId,
  ]);
  const reportTournamentMatches = useMemo(() => {
    if (!isDateRangeValid) {
      return [];
    }

    const selectedMemberName = normalizeFullName(
      selectedMember?.full_name ?? "",
    ).toLocaleLowerCase("tr-TR");

    return tournaments.flatMap((tournament) =>
      tournament.matches
        .filter((match) => {
          const startsAt = new Date(match.starts_at);
          const players = normalizeFullName(
            `${match.player1_name} ${match.player2_name}`,
          ).toLocaleLowerCase("tr-TR");

          return (
            match.status !== "canceled" &&
            startsAt >= reportDateRange.start &&
            startsAt <= reportDateRange.end &&
            (selectedMemberId === "all" ||
              (selectedMemberName.length > 0 &&
                players.includes(selectedMemberName)))
          );
        })
        .map((match) => ({
          categoryName:
            tournament.categories.find(
              (category) => category.id === match.category_id,
            )?.name ?? "Kategori",
          groupName:
            tournament.groups.find((group) => group.id === match.group_id)
              ?.name ?? null,
          match,
          tournament,
        })),
    );
  }, [
    isDateRangeValid,
    reportDateRange.end,
    reportDateRange.start,
    selectedMember?.full_name,
    selectedMemberId,
    tournaments,
  ]);
  const reportEntries = useMemo<ReportWorkbookEntry[]>(() => {
    const reservationEntries = reportReservations.map((reservation) => {
      const owner = memberMap.get(reservation.user_id);
      const ownerName =
        owner?.full_name ??
        reservation.profiles?.full_name ??
        reservation.profiles?.email ??
        "Bilinmiyor";

      return {
        courtId: reservation.court_id,
        courtName: reservation.courts?.name ?? "Kort",
        createdBy: ownerName,
        details: getReservationReportTypeLabel(reservation),
        endsAt: reservation.ends_at,
        id: reservation.id,
        playerLines: getReservationReportPlayerLines(reservation),
        startsAt: reservation.starts_at,
        type: getReservationReportType(reservation),
        typeLabel: getReservationReportTypeLabel(reservation),
      } satisfies ReportWorkbookEntry;
    });
    const tournamentEntries = reportTournamentMatches.map(
      ({ categoryName, groupName, match, tournament }) => {
        const creator = tournament.created_by
          ? memberMap.get(tournament.created_by)
          : null;
        const details = [
          "Turnuva",
          tournament.name,
          categoryName,
          groupName,
          match.round_label,
        ].filter(Boolean);

        return {
          courtId: match.court_id ?? "tournament-court-unassigned",
          courtName: match.courts?.name ?? "Kort belirlenmedi",
          createdBy:
            creator?.full_name ?? creator?.email ?? "Turnuva yöneticisi",
          details: details.join(" · "),
          endsAt: match.ends_at,
          id: match.id,
          playerLines: [match.player1_name, match.player2_name],
          startsAt: match.starts_at,
          type: "tournament",
          typeLabel: "Turnuva",
        } satisfies ReportWorkbookEntry;
      },
    );

    return [...reservationEntries, ...tournamentEntries].sort(
      (first, second) =>
        new Date(first.startsAt).getTime() - new Date(second.startsAt).getTime(),
    );
  }, [memberMap, reportReservations, reportTournamentMatches]);
  const reportTotals = reportEntries.reduce(
    (totals, entry) => {
      const durationMs =
        new Date(entry.endsAt).getTime() - new Date(entry.startsAt).getTime();
      totals.total += 1;
      totals.hours +=
        durationMs > 0
          ? durationMs / (60 * 60 * 1000)
          : settings.reservation_slot_minutes / 60;

      if (entry.type === "lesson") {
        totals.lessons += 1;
      } else if (entry.type === "singles") {
        totals.singles += 1;
      } else if (entry.type === "doubles") {
        totals.doubles += 1;
      } else if (entry.type === "tournament") {
        totals.tournaments += 1;
      } else {
        totals.other += 1;
      }

      return totals;
    },
    {
      doubles: 0,
      hours: 0,
      lessons: 0,
      other: 0,
      singles: 0,
      total: 0,
      tournaments: 0,
    },
  );
  const summaryRows = useMemo<AdminReportSummaryRow[]>(
    () =>
      memberOptions
        .map((member) => {
          const memberReservations = reportReservations.filter(
            (reservation) => reservation.user_id === member.id,
          );
          const totals = memberReservations.reduce(
            (memberTotals, reservation) => {
              const reservationType = getReservationReportType(reservation);
              memberTotals.total += 1;
              memberTotals.hours += getReservationDurationHours(
                reservation,
                settings.reservation_slot_minutes,
              );

              if (reservationType === "lesson") {
                memberTotals.lessons += 1;
              } else if (reservationType === "singles") {
                memberTotals.singles += 1;
              } else if (reservationType === "doubles") {
                memberTotals.doubles += 1;
              } else {
                memberTotals.other += 1;
              }

              return memberTotals;
            },
            {
              doubles: 0,
              hours: 0,
              lessons: 0,
              other: 0,
              singles: 0,
              total: 0,
            },
          );

          return {
            doubles: totals.doubles,
            email: member.email,
            hours: formatReportHours(totals.hours),
            lessons: totals.lessons,
            memberName: member.full_name || "İsim yok",
            other: totals.other,
            singles: totals.singles,
            total: totals.total,
          };
        })
        .sort((first, second) => {
          if (second.total !== first.total) {
            return second.total - first.total;
          }

          return first.memberName.localeCompare(second.memberName, "tr");
        }),
    [memberOptions, reportReservations, settings.reservation_slot_minutes],
  );
  const detailRows: AdminReportDetailRow[] = [
    ...reportReservations.map((reservation) => {
      const startsAt = new Date(reservation.starts_at);
      const endsAt = new Date(reservation.ends_at);
      const owner = memberMap.get(reservation.user_id);
      const ownerName =
        owner?.full_name ??
        reservation.profiles?.full_name ??
        reservation.profiles?.email ??
        "İsim yok";

      return {
        court: reservation.courts?.name ?? "Kort",
        createdBy: ownerName,
        date: format(startsAt, "dd.MM.yyyy"),
        email: owner?.email ?? reservation.profiles?.email ?? "",
        info: getReservationReportPlayerLines(reservation).join(" / "),
        memberName: ownerName,
        sortDate: startsAt.getTime(),
        sortTime: timeSortValue(startsAt),
        sortWeekday: weekdaySortOrder(startsAt),
        time: `${formatTime(startsAt)} - ${formatTime(endsAt)}`,
        type: getReservationReportTypeLabel(reservation),
        weekday: formatWeekdayLong(startsAt),
      };
    }),
    ...reportTournamentMatches.map(
      ({ categoryName, groupName, match, tournament }) => {
        const startsAt = new Date(match.starts_at);
        const endsAt = new Date(match.ends_at);
        const creator = tournament.created_by
          ? memberMap.get(tournament.created_by)
          : null;

        return {
          court: match.courts?.name ?? "Kort belirlenmedi",
          createdBy:
            creator?.full_name ?? creator?.email ?? "Turnuva yöneticisi",
          date: format(startsAt, "dd.MM.yyyy"),
          email: "",
          info: [
            `${match.player1_name} - ${match.player2_name}`,
            tournament.name,
            categoryName,
            groupName,
            match.round_label,
          ]
            .filter(Boolean)
            .join(" · "),
          memberName: "Turnuva maçı",
          sortDate: startsAt.getTime(),
          sortTime: timeSortValue(startsAt),
          sortWeekday: weekdaySortOrder(startsAt),
          time: `${formatTime(startsAt)} - ${formatTime(endsAt)}`,
          type: "Turnuva",
          weekday: formatWeekdayLong(startsAt),
        };
      },
    ),
  ].sort((first, second) => {
    let comparison = 0;

    if (detailSortField === "date") {
      comparison = first.sortDate - second.sortDate;
    } else if (detailSortField === "weekday") {
      comparison =
        first.sortWeekday - second.sortWeekday ||
        first.sortDate - second.sortDate;
    } else if (detailSortField === "time") {
      comparison =
        first.sortTime - second.sortTime ||
        first.sortDate - second.sortDate;
    } else if (detailSortField === "member") {
      comparison =
        compareText(first.memberName, second.memberName) ||
        first.sortDate - second.sortDate;
    } else if (detailSortField === "court") {
      comparison =
        compareText(first.court, second.court) ||
        first.sortDate - second.sortDate;
    } else if (detailSortField === "type") {
      comparison =
        compareText(first.type, second.type) ||
        first.sortDate - second.sortDate;
    }

    return detailSortDirection === "asc" ? comparison : -comparison;
  });
  const isSingleMemberReport = selectedMemberId !== "all";
  const hasReportRows = detailRows.length > 0;

  async function downloadReport() {
    if (!isDateRangeValid || !hasReportRows || isDownloading) {
      return;
    }

    setIsDownloading(true);

    try {
      await downloadReportWorkbook({
        courts: courts
          .slice()
          .sort((first, second) => first.display_order - second.display_order)
          .map((court) => ({ id: court.id, name: court.name })),
        detailRows,
        endDate: reportDateRange.end,
        entries: reportEntries,
        range: reportRange,
        selectedMemberName:
          selectedMember?.full_name ?? selectedMember?.email ?? null,
        slotMinutes: settings.reservation_slot_minutes,
        startDate: reportDateRange.start,
        summaryRows: isSingleMemberReport
          ? summaryRows.filter(
              (row) => row.email === (selectedMember?.email ?? ""),
            )
          : summaryRows,
        timeSlots: buildTimeSlots(settings),
      });
    } finally {
      setIsDownloading(false);
    }
  }

  return (
    <section className="min-w-0 space-y-4 rounded-md border border-[#ddd7c8] bg-[#fffdf8] p-3 sm:p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold">Raporlar</h2>
          <p className="mt-1 text-sm text-[#68756b]">
            Rezervasyonları, dersleri ve turnuva maçlarını gün gün inceleyin.
          </p>
        </div>
        <button
          className="primary-button inline-flex w-full items-center gap-2 sm:w-auto"
          disabled={!isDateRangeValid || !hasReportRows || isDownloading}
          onClick={() => {
            void downloadReport();
          }}
          type="button"
        >
          <FileSpreadsheet size={16} />
          {isDownloading ? "Hazırlanıyor..." : "Excel çıkar"}
        </button>
      </div>

      <div className="grid gap-3 md:grid-cols-4">
        <Field label="Üye">
          <select
            className="input"
            onChange={(event) => setSelectedMemberId(event.target.value)}
            value={selectedMemberId}
          >
            <option value="all">Tüm üyeler</option>
            {memberOptions.map((member) => (
              <option key={member.id} value={member.id}>
                {member.full_name ?? member.email ?? "İsim yok"}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Dönem">
          <select
            className="input"
            onChange={(event) =>
              setReportRange(event.target.value as AdminReportRange)
            }
            value={reportRange}
          >
            {(Object.keys(reportRangeLabels) as AdminReportRange[]).map(
              (range) => (
                <option key={range} value={range}>
                  {reportRangeLabels[range]}
                </option>
              ),
            )}
          </select>
        </Field>
        <Field label="Başlangıç">
          <input
            className="input"
            disabled={reportRange !== "custom"}
            onChange={(event) => setCustomStartDate(event.target.value)}
            type="date"
            value={
              reportRange === "custom"
                ? customStartDate
                : dateInputValue(reportDateRange.start)
            }
          />
        </Field>
        <Field label="Bitiş">
          <input
            className="input"
            disabled={reportRange !== "custom"}
            onChange={(event) => setCustomEndDate(event.target.value)}
            type="date"
            value={
              reportRange === "custom"
                ? customEndDate
                : dateInputValue(reportDateRange.end)
            }
          />
        </Field>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Detay sıralama">
          <select
            className="input"
            onChange={(event) =>
              setDetailSortField(event.target.value as AdminReportSortField)
            }
            value={detailSortField}
          >
            {(Object.keys(reportSortFieldLabels) as AdminReportSortField[]).map(
              (field) => (
                <option key={field} value={field}>
                  {reportSortFieldLabels[field]}
                </option>
              ),
            )}
          </select>
        </Field>
        <Field label="Sıralama yönü">
          <select
            className="input"
            onChange={(event) =>
              setDetailSortDirection(event.target.value as SortDirection)
            }
            value={detailSortDirection}
          >
            {(Object.keys(sortDirectionLabels) as SortDirection[]).map(
              (direction) => (
                <option key={direction} value={direction}>
                  {sortDirectionLabels[direction]}
                </option>
              ),
            )}
          </select>
        </Field>
      </div>

      {!isDateRangeValid ? (
        <div className="rounded-md border border-[#d9c799] bg-[#fff8df] px-4 py-3 text-sm text-[#5f4b19]">
          Başlangıç tarihi bitiş tarihinden sonra olamaz.
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <ReportMetric label="Toplam" value={reportTotals.total} />
        <ReportMetric
          label="Ders / Turnuva"
          value={`${reportTotals.lessons} / ${reportTotals.tournaments}`}
        />
        <ReportMetric
          label="Tekler / Çiftler"
          value={`${reportTotals.singles} / ${reportTotals.doubles}`}
        />
        <ReportMetric
          label="Toplam saat"
          value={formatReportHours(reportTotals.hours)}
        />
      </div>

      {isSingleMemberReport ? (
        <div className="min-w-0">
          <div className="mb-2 text-sm font-semibold text-[#34443a]">
            {selectedMember?.full_name ?? selectedMember?.email ?? "Seçili üye"}
          </div>
          <ReportDetailCards rows={detailRows} showMember={false} />
          <div className="hidden overflow-x-auto md:block">
            <table className="min-w-[960px] w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#e6dfd2] text-left text-[#68756b]">
                  <th className="py-3 pr-3 font-medium">Tarih</th>
                  <th className="py-3 pr-3 font-medium">Gün</th>
                  <th className="py-3 pr-3 font-medium">Saat</th>
                  <th className="py-3 pr-3 font-medium">Kort</th>
                  <th className="py-3 pr-3 font-medium">Tür</th>
                  <th className="py-3 pr-3 font-medium">Oyuncular / Bilgi</th>
                  <th className="py-3 pr-3 font-medium">Kaydı yapan</th>
                </tr>
              </thead>
              <tbody>
                {detailRows.map((row, index) => (
                  <tr
                    className="border-b border-[#eee7db]"
                    key={`${row.date}-${row.time}-${index}`}
                  >
                    <td className="py-3 pr-3">{row.date}</td>
                    <td className="py-3 pr-3">{row.weekday}</td>
                    <td className="py-3 pr-3">{row.time}</td>
                    <td className="py-3 pr-3">{row.court}</td>
                    <td className="py-3 pr-3">{row.type}</td>
                    <td className="py-3 pr-3">{row.info}</td>
                    <td className="py-3 pr-3 text-xs text-[#68756b]">
                      {row.createdBy}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {detailRows.length === 0 ? (
            <EmptyState
              title="Kayıt yok"
              text="Bu filtrelerle rezervasyon, ders veya turnuva maçı bulunmuyor."
            />
          ) : null}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="min-w-0">
            <div className="mb-2 text-sm font-semibold text-[#34443a]">
              Üye özeti
            </div>
            <ReportSummaryCards rows={summaryRows} />
            <div className="hidden overflow-x-auto md:block">
            <table className="min-w-[820px] w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#e6dfd2] text-left text-[#68756b]">
                  <th className="py-3 pr-3 font-medium">Ad soyad</th>
                  <th className="py-3 pr-3 font-medium">E-posta</th>
                  <th className="py-3 pr-3 font-medium">Toplam</th>
                  <th className="py-3 pr-3 font-medium">Ders</th>
                  <th className="py-3 pr-3 font-medium">Tekler</th>
                  <th className="py-3 pr-3 font-medium">Çiftler</th>
                  <th className="py-3 pr-3 font-medium">Saat</th>
                </tr>
              </thead>
              <tbody>
                {summaryRows.map((row) => (
                  <tr className="border-b border-[#eee7db]" key={row.email}>
                    <td className="py-3 pr-3 font-semibold">{row.memberName}</td>
                    <td className="py-3 pr-3">{row.email}</td>
                    <td className="py-3 pr-3">{row.total}</td>
                    <td className="py-3 pr-3">{row.lessons}</td>
                    <td className="py-3 pr-3">{row.singles}</td>
                    <td className="py-3 pr-3">{row.doubles}</td>
                    <td className="py-3 pr-3">{row.hours}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>

          <div className="min-w-0">
            <div className="mb-2 text-sm font-semibold text-[#34443a]">
              Rezervasyon detayları
            </div>
            <ReportDetailCards rows={detailRows} showMember />
            <div className="hidden overflow-x-auto md:block">
            <table className="min-w-[1120px] w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#e6dfd2] text-left text-[#68756b]">
                  <th className="py-3 pr-3 font-medium">Üye</th>
                  <th className="py-3 pr-3 font-medium">Tarih</th>
                  <th className="py-3 pr-3 font-medium">Gün</th>
                  <th className="py-3 pr-3 font-medium">Saat</th>
                  <th className="py-3 pr-3 font-medium">Kort</th>
                  <th className="py-3 pr-3 font-medium">Tür</th>
                  <th className="py-3 pr-3 font-medium">Oyuncular / Bilgi</th>
                  <th className="py-3 pr-3 font-medium">Kaydı yapan</th>
                </tr>
              </thead>
              <tbody>
                {detailRows.map((row, index) => (
                  <tr
                    className="border-b border-[#eee7db]"
                    key={`${row.email}-${row.date}-${row.time}-${index}`}
                  >
                    <td className="py-3 pr-3">
                      <div className="font-semibold">{row.memberName}</div>
                      <div className="text-xs text-[#68756b]">{row.email}</div>
                    </td>
                    <td className="py-3 pr-3">{row.date}</td>
                    <td className="py-3 pr-3">{row.weekday}</td>
                    <td className="py-3 pr-3">{row.time}</td>
                    <td className="py-3 pr-3">{row.court}</td>
                    <td className="py-3 pr-3">{row.type}</td>
                    <td className="py-3 pr-3">{row.info}</td>
                    <td className="py-3 pr-3 text-xs text-[#68756b]">
                      {row.createdBy}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            {detailRows.length === 0 ? (
              <EmptyState
                title="Kayıt yok"
                text="Bu filtrelerle rezervasyon, ders veya turnuva maçı bulunmuyor."
              />
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}

function ReportSummaryCards({ rows }: { rows: AdminReportSummaryRow[] }) {
  return (
    <div className="grid gap-2 md:hidden">
      {rows.map((row) => (
        <article
          className="min-w-0 rounded-md border border-[#eee7db] bg-white p-3"
          key={row.email}
        >
          <p className="truncate text-sm font-semibold">{row.memberName}</p>
          <p className="mt-0.5 break-all text-xs text-[#68756b]">{row.email}</p>
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
            <ReportCardValue label="Toplam" value={row.total} />
            <ReportCardValue label="Ders" value={row.lessons} />
            <ReportCardValue label="Saat" value={row.hours} />
            <ReportCardValue label="Tekler" value={row.singles} />
            <ReportCardValue label="Çiftler" value={row.doubles} />
            <ReportCardValue label="Diğer" value={row.other} />
          </dl>
        </article>
      ))}
    </div>
  );
}

function ReportDetailCards({
  rows,
  showMember,
}: {
  rows: AdminReportDetailRow[];
  showMember: boolean;
}) {
  return (
    <div className="grid gap-2 md:hidden">
      {rows.map((row, index) => (
        <article
          className="min-w-0 rounded-md border border-[#eee7db] bg-white p-3"
          key={`${row.email}-${row.date}-${row.time}-${index}`}
        >
          {showMember ? (
            <div className="mb-2 min-w-0 border-b border-[#eee7db] pb-2">
              <p className="truncate text-sm font-semibold">{row.memberName}</p>
              <p className="mt-0.5 break-all text-xs text-[#68756b]">
                {row.email}
              </p>
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#68756b]">
            <span className="font-semibold text-[#17211c]">{row.date}</span>
            <span>{row.weekday}</span>
            <span>{row.time}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-semibold">
            <span className="rounded bg-[#e6f0e7] px-2 py-1 text-[#237000]">
              {row.court}
            </span>
            <span className="rounded bg-[#f1eee5] px-2 py-1 text-[#546257]">
              {row.type}
            </span>
          </div>
          <p className="mt-2 break-words text-sm leading-5">{row.info}</p>
          <p className="mt-1 text-[11px] italic text-[#68756b]">
            Kaydı yapan: {row.createdBy}
          </p>
        </article>
      ))}
    </div>
  );
}

function ReportCardValue({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="rounded bg-[#f6f1e7] px-1.5 py-2">
      <dt className="text-[10px] font-semibold uppercase text-[#68756b]">
        {label}
      </dt>
      <dd className="mt-0.5 text-sm font-semibold text-[#17211c]">{value}</dd>
    </div>
  );
}

function ReportMetric({
  label,
  value,
}: {
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-md border border-[#eee7db] bg-white p-2.5 sm:p-3">
      <p className="truncate text-[10px] font-semibold uppercase text-[#68756b] sm:text-xs">
        {label}
      </p>
      <p className="mt-1 text-lg font-semibold text-[#17211c] sm:text-xl">
        {value}
      </p>
    </div>
  );
}

function AdminFoldout({
  children,
  icon,
  title,
}: {
  children: ReactNode;
  icon: ReactNode;
  title: string;
}) {
  return (
    <details className="group rounded-md border border-[#ddd7c8] bg-[#fffdf8]">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-3 sm:p-4 [&::-webkit-details-marker]:hidden">
        <div className="flex min-w-0 items-center gap-2">
          {icon}
          <h2 className="truncate text-base font-semibold sm:text-xl">{title}</h2>
        </div>
        <ChevronRight className="transition group-open:rotate-90" size={18} />
      </summary>
      <div className="min-w-0 border-t border-[#eee7db] p-3 sm:p-4">{children}</div>
    </details>
  );
}

function ReservationModeToggle<T extends ReservationFormState>({
  activeCourts = [],
  defaultTrainerId,
  canUseLesson,
  canUseTournament = false,
  form,
  setForm,
  tournaments = [],
}: {
  activeCourts?: Court[];
  defaultTrainerId?: string;
  canUseLesson: boolean;
  canUseTournament?: boolean;
  form: T;
  setForm: (form: T) => void;
  tournaments?: TournamentWithDetails[];
}) {
  const matchTypes: MatchType[] = [
    "singles",
    "doubles",
    ...(canUseLesson ? (["lesson"] as MatchType[]) : []),
    ...(canUseTournament ? (["tournament"] as MatchType[]) : []),
  ];

  function setMatchType(matchType: MatchType) {
    if (matchType === "tournament") {
      const tournament =
        tournaments.find((item) => item.id === form.tournament_id) ??
        tournaments.find((item) => item.is_active) ??
        tournaments[0] ??
        null;
      const category =
        tournament?.categories.find(
          (item) => item.id === form.tournament_category_id,
        ) ??
        tournament?.categories
          .slice()
          .sort((first, second) => first.display_order - second.display_order)[0] ??
        null;
      const group =
        tournament?.groups.find(
          (item) =>
            item.id === form.tournament_group_id &&
            item.category_id === category?.id,
        ) ??
        tournament?.groups
          .filter((item) => item.category_id === category?.id)
          .sort((first, second) => first.display_order - second.display_order)[0] ??
        null;
      const participants =
        tournament?.participants
          .filter(
            (participant) =>
              participant.category_id === category?.id &&
              (!group || participant.group_id === group.id),
          )
          .sort((first, second) => first.display_order - second.display_order) ??
        [];
      const allowedCourtIds = new Set(
        tournament?.courts.map((court) => court.court_id) ?? [],
      );
      const selectedCourt = activeCourts.find((court) =>
        allowedCourtIds.has(court.id),
      );
      const stageStartDate = group
        ? tournament?.group_stage_start_date
        : tournament?.finals_start_date;
      const stageEndDate = group
        ? tournament?.group_stage_end_date
        : tournament?.finals_end_date;
      const selectedDateIsInStage = Boolean(
        stageStartDate &&
          stageEndDate &&
          form.date >= stageStartDate &&
          form.date <= stageEndDate,
      );

      setForm({
        ...form,
        court_id: selectedCourt?.id ?? form.court_id,
        date:
          selectedDateIsInStage || !stageStartDate
            ? form.date
            : stageStartDate,
        is_custom: false,
        is_lesson: false,
        match_type: matchType,
        student_name: "",
        team1_player1_name: participants[0]?.display_name ?? "",
        team1_player2_name: "",
        team2_player1_name: participants[1]?.display_name ?? "",
        team2_player2_name: "",
        tournament_category_id: category?.id ?? "",
        tournament_group_id: group?.id ?? "",
        tournament_phase: group ? "group" : "final",
        tournament_bracket_match_id: "",
        tournament_id: tournament?.id ?? "",
      });
      return;
    }

    setForm({
      ...form,
      is_lesson: matchType === "lesson",
      trainer_id: matchType === "lesson" ? defaultTrainerId ?? form.trainer_id : form.trainer_id,
      match_type: matchType,
      team1_player2_name:
        matchType === "doubles" ? form.team1_player2_name : "",
      team2_player2_name:
        matchType === "doubles" ? form.team2_player2_name : "",
    });
  }

  return (
    <div
      className="grid rounded-md border border-[#cfc8b8] bg-white p-1"
      style={{ gridTemplateColumns: `repeat(${matchTypes.length}, minmax(0, 1fr))` }}
    >
      {matchTypes.map((matchType) => (
        <button
          className={`h-9 rounded px-2 text-sm font-semibold ${
            form.match_type === matchType
              ? "bg-[#237000] text-white"
              : "text-[#546257] hover:bg-[#eee9dd]"
          }`}
          key={matchType}
          onClick={() => setMatchType(matchType)}
          type="button"
        >
          {matchTypeLabels[matchType]}
        </button>
      ))}
    </div>
  );
}

function MatchSetupFields<T extends ReservationFormState>({
  activeCourts = [],
  defaultTrainerId,
  canEditTrainer,
  canUseLesson,
  canUseTournament = false,
  form,
  listId,
  ownerOptions,
  setForm,
  tournaments = [],
}: {
  activeCourts?: Court[];
  defaultTrainerId?: string;
  canEditTrainer: boolean;
  canUseLesson: boolean;
  canUseTournament?: boolean;
  form: T;
  listId: string;
  ownerOptions: Profile[];
  setForm: (form: T) => void;
  tournaments?: TournamentWithDetails[];
}) {
  const playerOptions = Array.from(
    new Set(
      ownerOptions
        .map((owner) => profileOptionLabel(owner))
        .filter((name) => name !== "İsim yok"),
    ),
  );

  function setPlayerName(key: MatchPlayerKey, value: string) {
    setForm({ ...form, [key]: value });
  }

  function renderPlayerRow(label: string, key: MatchPlayerKey) {
    return (
      <div
        className="grid min-w-0 grid-cols-[54px_minmax(0,1fr)_58px] items-center gap-1.5 min-[380px]:grid-cols-[64px_minmax(0,1fr)_64px] min-[380px]:gap-2 sm:grid-cols-[72px_minmax(0,1fr)_72px]"
        key={key}
      >
        <span className="min-w-0 text-[11px] font-semibold leading-tight text-[#34443a] min-[380px]:text-xs">
          {label}
        </span>
        <input
          className="input input-compact min-w-0"
          list={listId}
          onChange={(event) => setPlayerName(key, event.target.value)}
          placeholder="İsim yaz"
          value={form[key]}
        />
        <select
          aria-label={`${label} seç`}
          className="h-9 min-w-0 rounded-md border border-[#cfc8b8] bg-white px-1 text-[11px] font-semibold text-[#34443a] min-[380px]:px-2 min-[380px]:text-xs"
          onChange={(event) => setPlayerName(key, event.target.value)}
          value=""
        >
          <option value="">Seç</option>
          {playerOptions.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>
    );
  }

  return (
    <div className="grid min-w-0 gap-2 rounded-md border border-[#e6dfd2] bg-[#f6f1e7] p-2 min-[380px]:p-2.5">
      <ReservationModeToggle
        activeCourts={activeCourts}
        defaultTrainerId={defaultTrainerId}
        canUseLesson={canUseLesson}
        canUseTournament={canUseTournament}
        form={form}
        setForm={setForm}
        tournaments={tournaments}
      />

      <datalist id={listId}>
        {playerOptions.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      {form.match_type === "tournament" ? (
        <TournamentSetupFields
          activeCourts={activeCourts}
          form={form}
          setForm={setForm}
          tournaments={tournaments}
        />
      ) : form.match_type === "lesson" ? (
        <LessonSetupFields
          canEditTrainer={canEditTrainer}
          form={form}
          listId={`${listId}-lesson`}
          ownerOptions={ownerOptions}
          setForm={setForm}
        />
      ) : form.match_type === "singles" ? (
        <div className="grid gap-2">
          {renderPlayerRow("Oyuncu", "team1_player1_name")}
          {renderPlayerRow("Rakip", "team2_player1_name")}
        </div>
      ) : (
        <div className="grid gap-2">
          {renderPlayerRow("Takım 1", "team1_player1_name")}
          {renderPlayerRow("Eşi", "team1_player2_name")}
          {renderPlayerRow("Takım 2", "team2_player1_name")}
          {renderPlayerRow("Eşi", "team2_player2_name")}
        </div>
      )}
    </div>
  );
}

function TournamentSetupFields<T extends ReservationFormState>({
  activeCourts,
  form,
  setForm,
  tournaments,
}: {
  activeCourts: Court[];
  form: T;
  setForm: (form: T) => void;
  tournaments: TournamentWithDetails[];
}) {
  const selectedTournament =
    tournaments.find((tournament) => tournament.id === form.tournament_id) ??
    tournaments.find((tournament) => tournament.is_active) ??
    tournaments[0] ??
    null;
  const categories =
    selectedTournament?.categories
      .slice()
      .sort((first, second) => first.display_order - second.display_order) ?? [];
  const selectedCategory =
    categories.find((category) => category.id === form.tournament_category_id) ??
    categories[0] ??
    null;
  const groups =
    selectedTournament?.groups
      .filter((group) => group.category_id === selectedCategory?.id)
      .sort((first, second) => first.display_order - second.display_order) ?? [];
  const selectedGroup =
    groups.find((group) => group.id === form.tournament_group_id) ?? null;
  const participants =
    selectedTournament?.participants
      .filter(
        (participant) =>
          participant.category_id === selectedCategory?.id &&
          (!selectedGroup || participant.group_id === selectedGroup.id),
      )
      .sort((first, second) => first.display_order - second.display_order) ?? [];

  function getTournamentCourtId(tournament: TournamentWithDetails) {
    const allowedCourtIds = new Set(
      tournament.courts.map((court) => court.court_id),
    );
    return (
      activeCourts.find((court) => allowedCourtIds.has(court.id))?.id ??
      form.court_id
    );
  }

  function getStageDate(
    tournament: TournamentWithDetails,
    group: TournamentGroup | null,
  ) {
    const stageStart = group
      ? tournament.group_stage_start_date
      : tournament.finals_start_date;
    const stageEnd = group
      ? tournament.group_stage_end_date
      : tournament.finals_end_date;
    return form.date >= stageStart && form.date <= stageEnd
      ? form.date
      : stageStart;
  }

  function changeTournament(tournamentId: string) {
    const tournament = tournaments.find((item) => item.id === tournamentId);

    if (!tournament) {
      return;
    }

    const category = tournament.categories
      .slice()
      .sort((first, second) => first.display_order - second.display_order)[0];
    const group = tournament.groups
      .filter((item) => item.category_id === category?.id)
      .sort((first, second) => first.display_order - second.display_order)[0];
    const nextParticipants = tournament.participants
      .filter(
        (participant) =>
          participant.category_id === category?.id &&
          (!group || participant.group_id === group.id),
      )
      .sort((first, second) => first.display_order - second.display_order);

    setForm({
      ...form,
      court_id: getTournamentCourtId(tournament),
      date: getStageDate(tournament, group ?? null),
      team1_player1_name: nextParticipants[0]?.display_name ?? "",
      team2_player1_name: nextParticipants[1]?.display_name ?? "",
      tournament_category_id: category?.id ?? "",
      tournament_group_id: group?.id ?? "",
      tournament_phase: group ? "group" : "final",
      tournament_bracket_match_id: "",
      tournament_id: tournament.id,
    });
  }

  function changeCategory(categoryId: string) {
    if (!selectedTournament) {
      return;
    }

    const group = selectedTournament.groups
      .filter((item) => item.category_id === categoryId)
      .sort((first, second) => first.display_order - second.display_order)[0];
    const nextParticipants = selectedTournament.participants
      .filter(
        (participant) =>
          participant.category_id === categoryId &&
          (!group || participant.group_id === group.id),
      )
      .sort((first, second) => first.display_order - second.display_order);

    setForm({
      ...form,
      date: getStageDate(selectedTournament, group ?? null),
      team1_player1_name: nextParticipants[0]?.display_name ?? "",
      team2_player1_name: nextParticipants[1]?.display_name ?? "",
      tournament_category_id: categoryId,
      tournament_group_id: group?.id ?? "",
      tournament_phase: group ? "group" : "final",
      tournament_bracket_match_id: "",
    });
  }

  function changeGroup(groupId: string, phase: TournamentMatchPhase, bracketId: string, playerNames?: [string, string]) {
    if (!selectedTournament || !selectedCategory) {
      return;
    }

    const group = groups.find((item) => item.id === groupId) ?? null;
    const nextParticipants = selectedTournament.participants
      .filter(
        (participant) =>
          participant.category_id === selectedCategory.id &&
          (!group || participant.group_id === group.id),
      )
      .sort((first, second) => first.display_order - second.display_order);

    setForm({
      ...form,
      date: getStageDate(selectedTournament, group),
      team1_player1_name: playerNames?.[0] ?? (group ? nextParticipants[0]?.display_name ?? "" : ""),
      team2_player1_name: playerNames?.[1] ?? (group ? nextParticipants[1]?.display_name ?? "" : ""),
      tournament_group_id: group?.id ?? "",
      tournament_phase: phase,
      tournament_bracket_match_id: bracketId,
    });
  }

  if (!selectedTournament) {
    return (
      <p className="rounded-md border border-[#e6dfd2] bg-white p-3 text-sm text-[#68756b]">
        Önce bir turnuva oluşturulmalı.
      </p>
    );
  }

  return (
    <div className="grid min-w-0 gap-2 rounded-md border border-[#e6dfd2] bg-[#eef6eb] p-2 min-[380px]:p-2.5">
      <Field label="Turnuva">
        <select
          className="input input-compact"
          onChange={(event) => changeTournament(event.target.value)}
          required
          value={selectedTournament.id}
        >
          {tournaments.map((tournament) => (
            <option key={tournament.id} value={tournament.id}>
              {tournament.name}{tournament.is_active ? "" : " (pasif)"}
            </option>
          ))}
        </select>
      </Field>

      <div className="grid grid-cols-2 gap-2">
        <Field label="Kategori">
          <select
            className="input input-compact"
            onChange={(event) => changeCategory(event.target.value)}
            required
            value={selectedCategory?.id ?? ""}
          >
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <TournamentRoundFields tournament={selectedTournament} categoryId={selectedCategory?.id ?? ""}
        groupId={selectedGroup?.id ?? ""} phase={selectedGroup ? "group" : form.tournament_phase ?? "final"}
        bracketId={form.tournament_bracket_match_id ?? ""}
        onChange={(selection) => changeGroup(selection.groupId, selection.phase, selection.bracketId, selection.playerNames)} />

      <div className="grid grid-cols-2 gap-2">
        <Field label="1. Oyuncu">
          <select
            className="input input-compact"
            onChange={(event) =>
              setForm({ ...form, team1_player1_name: event.target.value })
            }
            required
            value={form.team1_player1_name}
          >
            <option value="">Oyuncu seçin</option>
            {participants.map((participant) => (
              <option key={participant.id} value={participant.display_name}>
                {participant.display_name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="2. Oyuncu">
          <select
            className="input input-compact"
            onChange={(event) =>
              setForm({ ...form, team2_player1_name: event.target.value })
            }
            required
            value={form.team2_player1_name}
          >
            <option value="">Oyuncu seçin</option>
            {participants.map((participant) => (
              <option key={participant.id} value={participant.display_name}>
                {participant.display_name}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </div>
  );
}

function LessonSetupFields<T extends ReservationFormState>({
  canEditTrainer,
  form,
  listId,
  ownerOptions,
  setForm,
}: {
  canEditTrainer: boolean;
  form: T;
  listId: string;
  ownerOptions: Profile[];
  setForm: (form: T) => void;
}) {
  const playerOptions = Array.from(
    new Set(
      ownerOptions
        .map((owner) => profileOptionLabel(owner))
        .filter((name) => name !== "İsim yok"),
    ),
  );
  const trainerOptions = ownerOptions.filter((owner) => owner.is_trainer);

  return (
    <div className="grid min-w-0 gap-2 rounded-md border border-[#e6dfd2] bg-[#fff8df] p-2 min-[380px]:p-2.5">
      <datalist id={listId}>
        {playerOptions.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <div className="grid min-w-0 grid-cols-[64px_minmax(0,1fr)] items-center gap-2">
        <span className="min-w-0 text-[11px] font-semibold leading-tight text-[#34443a] min-[380px]:text-xs">Eğitmen</span>
        <select
          aria-label="Eğitmen seç"
          className="input input-compact min-w-0"
          disabled={!canEditTrainer}
          onChange={(event) => {
            const trainer = registeredTrainer(ownerOptions, event.target.value);
            setForm({ ...form, trainer_id: trainer?.id ?? "",
              team1_player1_name: trainer?.full_name || trainer?.email || "" });
          }}
          required
          value={form.trainer_id}
        >
          <option value="">Eğitmen seçin</option>
          {trainerOptions.map((trainer) => {
            const name = trainer.full_name || trainer.email;
            const duplicateName = trainerOptions.some((other) => other.id !== trainer.id && other.full_name === trainer.full_name);
            return <option key={trainer.id} value={trainer.id}>
              {duplicateName ? `${name} (${trainer.email})` : name}
            </option>;
          })}
        </select>
      </div>
      {trainerOptions.length === 0 ? <p className="text-xs text-[#a0543b]">Ders eklemek için önce admin panelinden bir kullanıcı eğitmen olarak işaretlenmeli.</p> : null}
      <div className="grid min-w-0 grid-cols-[54px_minmax(0,1fr)_58px] items-center gap-1.5 min-[380px]:grid-cols-[64px_minmax(0,1fr)_64px] min-[380px]:gap-2 sm:grid-cols-[72px_minmax(0,1fr)_72px]">
        <span className="min-w-0 text-[11px] font-semibold leading-tight text-[#34443a] min-[380px]:text-xs">Öğrenci</span>
        <input
          className="input input-compact min-w-0"
          list={listId}
          onChange={(event) =>
            setForm({ ...form, student_name: event.target.value })
          }
          placeholder="Öğrenci adı"
          value={form.student_name}
        />
        <select
          aria-label="Öğrenci seç"
          className="h-9 min-w-0 rounded-md border border-[#cfc8b8] bg-white px-1 text-[11px] font-semibold text-[#34443a] min-[380px]:px-2 min-[380px]:text-xs"
          onChange={(event) =>
            setForm({ ...form, student_name: event.target.value })
          }
          value=""
        >
          <option value="">Seç</option>
          {playerOptions.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function NotificationOptInDialog({
  isSaving,
  onClose,
  onEnable,
}: {
  isSaving: boolean;
  onClose: () => void;
  onEnable: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/30 p-0 sm:items-center sm:justify-center sm:p-6">
      <section className="w-full rounded-t-lg bg-[#fffdf8] p-4 shadow-xl sm:max-w-md sm:rounded-lg">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="flex min-w-0 gap-3">
            <div className="grid size-10 shrink-0 place-items-center rounded-md bg-[#e6f0e7] text-[#237000]">
              <Bell size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-[#68756b]">Notificationlar</p>
              <h2 className="text-xl font-semibold">Duyuruları aç</h2>
            </div>
          </div>
          <button
            aria-label="Kapat"
            className="grid size-10 shrink-0 place-items-center rounded-md border border-[#cfc8b8] hover:bg-[#eee9dd]"
            onClick={onClose}
            title="Kapat"
            type="button"
          >
            <X size={18} />
          </button>
        </div>

        <p className="text-sm leading-6 text-[#546257]">
          Kulüp duyurularını ve önemli bilgilendirmeleri almak için
          notificationları açabilirsiniz.
        </p>

        <div className="mt-5 grid gap-2 sm:grid-cols-2">
          <button
            className="secondary-button"
            disabled={isSaving}
            onClick={onClose}
            type="button"
          >
            Şimdilik hayır
          </button>
          <button
            className="primary-button"
            disabled={isSaving}
            onClick={onEnable}
            type="button"
          >
            Aç
          </button>
        </div>
      </section>
    </div>
  );
}

function ReservationDialog({
  activeCourts,
  defaultTrainerId,
  bookingWindowDays,
  canCreatePastReservation,
  canMarkLesson,
  canChooseOwner,
  canUseTournament,
  currentTime,
  form,
  isSaving,
  onClose,
  ownerOptions,
  onSubmit,
  reservations,
  setForm,
  settings,
  statusMessage,
  timeSlots,
  tournamentMatches,
  tournamentTimeSlots,
  tournaments,
}: {
  activeCourts: Court[];
  defaultTrainerId?: string;
  bookingWindowDays: number;
  canCreatePastReservation: boolean;
  canMarkLesson: boolean;
  canChooseOwner: boolean;
  canUseTournament: boolean;
  currentTime: Date;
  form: ReservationFormState;
  isSaving: boolean;
  onClose: () => void;
  ownerOptions: Profile[];
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  reservations: Reservation[];
  setForm: (form: ReservationFormState) => void;
  settings: ClubSettings;
  statusMessage: string | null;
  timeSlots: string[];
  tournamentMatches: CalendarTournamentMatch[];
  tournamentTimeSlots: string[];
  tournaments: TournamentWithDetails[];
}) {
  const isTournamentForm =
    canUseTournament && form.match_type === "tournament";
  const selectedTournament = tournaments.find(
    (tournament) => tournament.id === form.tournament_id,
  );
  const selectedTournamentGroup = selectedTournament?.groups.find(
    (group) => group.id === form.tournament_group_id,
  );
  const tournamentClosingTime = buildLocalDateTime(
    form.date,
    settings.closing_time,
  );
  const availableTournamentTimeSlots = selectedTournament
    ? tournamentTimeSlots.filter(
        (slot) =>
          addMinutes(
            buildLocalDateTime(form.date, slot),
            selectedTournament.match_duration_minutes,
          ) <= tournamentClosingTime,
      )
    : tournamentTimeSlots;
  const availableTimeSlots = isTournamentForm
    ? availableTournamentTimeSlots
    : timeSlots;
  const selectedTournamentCourtIds = new Set(
    selectedTournament?.courts.map((court) => court.court_id) ?? [],
  );
  const selectableCourts = isTournamentForm
    ? activeCourts.filter((court) => selectedTournamentCourtIds.has(court.id))
    : activeCourts;
  function slotUnavailableReason(
    dateValue: string,
    slot: string,
    courtId = form.court_id,
  ) {
    if (
      !isBookableStart(
        dateValue,
        slot,
        bookingWindowDays,
        currentTime,
        canCreatePastReservation,
      )
    ) {
      return "Bu saat için rezervasyon yapılamaz.";
    }

    const startsAt = buildLocalDateTime(dateValue, slot);
    const endsAt =
      isTournamentForm && selectedTournament
        ? addMinutes(startsAt, selectedTournament.match_duration_minutes)
        : addSlotDuration(startsAt, settings);
    const closingTime = buildLocalDateTime(dateValue, settings.closing_time);

    if (isTournamentForm && endsAt > closingTime) {
      return "Maç kulübün kapanış saatinden önce bitmeli.";
    }

    if (findCourtConflict(tournamentMatches, courtId, startsAt, endsAt)) {
      return "Bu kort ve saat bir turnuva maçı için ayrılmış.";
    }

    if (findCourtConflict(reservations, courtId, startsAt, endsAt)) {
      return "Bu kort ve saat dolu.";
    }

    return null;
  }

  const selectedStart = buildLocalDateTime(form.date, form.start_time);
  const selectedEnd =
    isTournamentForm && selectedTournament
      ? addMinutes(selectedStart, selectedTournament.match_duration_minutes)
      : addSlotDuration(selectedStart, settings);
  const selectedSlotUnavailableReason = slotUnavailableReason(
    form.date,
    form.start_time,
  );
  const selectedSlotBookable = !selectedSlotUnavailableReason;
  const canUseLesson = canMarkLesson;
  const generalMaxBookingDate = dateInputValue(
    addDays(currentTime, bookingWindowDays),
  );
  const generalMinBookingDate = canCreatePastReservation
    ? undefined
    : dateInputValue(currentTime);
  const tournamentMinDate = selectedTournamentGroup
    ? selectedTournament?.group_stage_start_date
    : selectedTournament?.finals_start_date;
  const tournamentMaxDate = selectedTournamentGroup
    ? selectedTournament?.group_stage_end_date
    : selectedTournament?.finals_end_date;
  const minBookingDate = isTournamentForm
    ? [generalMinBookingDate, tournamentMinDate]
        .filter((value): value is string => Boolean(value))
        .sort()
        .at(-1)
    : generalMinBookingDate;
  const maxBookingDate =
    isTournamentForm && tournamentMaxDate
      ? [generalMaxBookingDate, tournamentMaxDate].sort()[0]
      : generalMaxBookingDate;

  function handleDateChange(dateValue: string) {
    setForm({
      ...form,
      date: dateValue,
      start_time:
        availableTimeSlots.find(
          (slot) => !slotUnavailableReason(dateValue, slot),
        ) ??
        availableTimeSlots[0] ??
        form.start_time,
    });
  }

  return (
    <div className="reservation-modal-backdrop fixed inset-0 z-50 flex items-stretch p-0 sm:items-center sm:justify-center sm:p-6">
      <section className="flex h-[100dvh] max-h-none w-full min-w-0 flex-col overflow-x-hidden overflow-y-auto rounded-none bg-[#fffdf8] px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] shadow-xl min-[380px]:px-4 sm:h-auto sm:max-h-[92vh] sm:max-w-xl sm:rounded-lg sm:p-4">
        <div className="mb-3 flex shrink-0 items-center justify-between">
          <div>
            <p className="text-sm text-[#68756b]">Yeni rezervasyon</p>
            <h2 className="text-xl font-semibold">Kort ve saat seç</h2>
          </div>
          <button
            aria-label="Kapat"
            className="orange-close-button grid size-10 place-items-center rounded-md border border-[#d89a2f] hover:bg-[#e7a530]"
            onClick={onClose}
            title="Kapat"
            type="button"
          >
            <X size={18} />
          </button>
        </div>

        <form
          className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 sm:flex-none"
          onSubmit={onSubmit}
        >
          {canChooseOwner ? (
            <div className="grid min-w-0 gap-2 rounded-md border border-[#e6dfd2] bg-[#f6f1e7] p-2 min-[380px]:p-2.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-[#34443a]">
                  Rezervasyon Bilgisi
                </span>
                <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#34443a]">
                  Özel
                  <input
                    checked={form.is_custom}
                    className="size-4"
                    onChange={(event) =>
                      setForm({ ...form, is_custom: event.target.checked })
                    }
                    type="checkbox"
                  />
                </label>
              </div>
              {form.is_custom ? (
                <>
                  <ReservationModeToggle
                    canUseLesson={canUseLesson}
                    canUseTournament={canUseTournament}
                    activeCourts={activeCourts}
                    form={form}
                    setForm={setForm}
                    tournaments={tournaments}
                  />
                  {isLessonForm(form) ? (
                    <LessonSetupFields
                      canEditTrainer
                      form={form}
                      listId="reservation-student-options"
                      ownerOptions={ownerOptions}
                      setForm={setForm}
                    />
                  ) : (
                    <input
                      className="input input-compact"
                      onChange={(event) =>
                        setForm({ ...form, custom_info: event.target.value })
                      }
                      placeholder="Örn. Turnuva, antrenman, misafir"
                      required
                      value={form.custom_info}
                    />
                  )}
                </>
              ) : (
                <>
                  <MatchSetupFields
                    activeCourts={activeCourts}
                    canEditTrainer
                    canUseLesson={canUseLesson}
                    canUseTournament={canUseTournament}
                    form={form}
                    listId="reservation-player-options"
                    ownerOptions={ownerOptions}
                    setForm={setForm}
                    tournaments={tournaments}
                  />
                </>
              )}
            </div>
          ) : (
            <div className="grid gap-2">
              <MatchSetupFields
                canEditTrainer={false}
                defaultTrainerId={defaultTrainerId}
                canUseLesson={canUseLesson}
                canUseTournament={canUseTournament}
                activeCourts={activeCourts}
                form={form}
                listId="reservation-player-options"
                ownerOptions={ownerOptions}
                setForm={setForm}
                tournaments={tournaments}
              />
            </div>
          )}

          <div className="grid min-w-0 gap-3 sm:grid-cols-3">
            <Field label="Kort">
              <select
                className="input"
                onChange={(event) => {
                  const courtId = event.target.value;
                  const firstAvailableSlot = availableTimeSlots.find(
                    (slot) =>
                      !slotUnavailableReason(form.date, slot, courtId),
                  );
                  setForm({
                    ...form,
                    court_id: courtId,
                    start_time: firstAvailableSlot ?? form.start_time,
                  });
                }}
                required
                value={form.court_id}
              >
                {selectableCourts.map((court) => (
                  <option key={court.id} value={court.id}>
                    {court.name}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Tarih">
              <input
                className="input reservation-date-input"
                max={maxBookingDate}
                min={minBookingDate}
                onChange={(event) => handleDateChange(event.target.value)}
                required
                type="date"
                value={form.date}
              />
            </Field>

            <Field label="Başlangıç saati">
              <select
                className="input"
                onChange={(event) =>
                  setForm({ ...form, start_time: event.target.value })
                }
                required
                value={form.start_time}
              >
                {isTournamentForm &&
                !availableTimeSlots.includes(form.start_time) ? (
                  <option disabled value={form.start_time}>
                    {form.start_time} - maç kapanış saatini aşıyor
                  </option>
                ) : null}
                {availableTimeSlots.map((slot) => {
                  const unavailableReason = slotUnavailableReason(
                    form.date,
                    slot,
                  );

                  return (
                    <option disabled={Boolean(unavailableReason)} key={slot} value={slot}>
                      {slot}
                      {unavailableReason ? ` - ${unavailableReason}` : ""}
                    </option>
                  );
                })}
              </select>
            </Field>
          </div>

          <div className="rounded-md border border-[#e6dfd2] bg-[#f6f1e7] p-2.5 text-xs text-[#546257] sm:text-sm">
            Seçilen aralık: {formatDateTitle(parseDateInput(form.date))},{" "}
            {formatTime(selectedStart)} - {formatTime(selectedEnd)}
            {selectedSlotUnavailableReason ? (
              <span className="mt-2 block font-medium text-[#a0543b]">
                {selectedSlotUnavailableReason}
              </span>
            ) : null}
          </div>

          {statusMessage ? (
            <p
              className="rounded-md border border-[#d9bd76] bg-[#fff4d6] px-3 py-2 text-sm font-medium text-[#75551d]"
              role="alert"
            >
              {statusMessage}
            </p>
          ) : null}

          <button
            className="primary-button mt-auto sm:mt-0"
            disabled={isSaving || !selectedSlotBookable}
            type="submit"
          >
            Kaydet
          </button>
        </form>
      </section>
    </div>
  );
}

function ReservationEditDialog({
  activeCourts,
  defaultTrainerId,
  canManageAll,
  canEditOwn,
  canDelete,
  canMarkLesson,
  minimumDate,
  form,
  isSaving,
  onClose,
  onDelete,
  ownerOptions,
  onSubmit,
  setForm,
  settings,
  timeSlots,
}: {
  activeCourts: Court[];
  defaultTrainerId?: string;
  canManageAll: boolean;
  canEditOwn: boolean;
  canDelete: boolean;
  canMarkLesson: boolean;
  minimumDate: Date | null;
  form: ReservationEditFormState;
  isSaving: boolean;
  onClose: () => void;
  onDelete: () => void;
  ownerOptions: Profile[];
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  setForm: (form: ReservationEditFormState) => void;
  settings: ClubSettings;
  timeSlots: string[];
}) {
  const selectedStart = buildLocalDateTime(form.date, form.start_time);
  const selectedEnd = addSlotDuration(selectedStart, settings);
  const canUseLesson = canMarkLesson;

  function handleDateChange(dateValue: string) {
    setForm({
      ...form,
      date: dateValue,
    });
  }

  function handleOwnerChange(ownerId: string) {
    const currentOwnerName =
      ownerOptions.find((owner) => owner.id === form.user_id)?.full_name ?? "";
    const nextOwnerName =
      ownerOptions.find((owner) => owner.id === ownerId)?.full_name ?? "";
    const firstPlayer = normalizePlayerName(form.team1_player1_name);
    const shouldReplaceFirstPlayer =
      !firstPlayer ||
      (currentOwnerName && firstPlayer === normalizePlayerName(currentOwnerName));

    setForm({
      ...form,
      user_id: ownerId,
      team1_player1_name: shouldReplaceFirstPlayer
        ? nextOwnerName
        : form.team1_player1_name,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/30 p-0 sm:items-center sm:justify-center sm:p-6">
      <section className="max-h-[92vh] w-full overflow-y-auto rounded-t-lg bg-[#fffdf8] p-4 shadow-xl sm:max-w-xl sm:rounded-lg">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <p className="text-sm text-[#68756b]">
              {canManageAll ? "Admin düzenleme" : "Eğitmen düzenleme"}
            </p>
            <h2 className="text-xl font-semibold">Rezervasyonu düzenle</h2>
          </div>
          <button
            className="grid size-10 place-items-center rounded-md border border-[#cfc8b8] hover:bg-[#eee9dd]"
            onClick={onClose}
            title="Kapat"
            type="button"
          >
            <X size={18} />
          </button>
        </div>

        <form className="grid gap-3" onSubmit={onSubmit}>
          <div className="grid gap-2 rounded-md border border-[#e6dfd2] bg-[#f6f1e7] p-2.5">
            {canManageAll ? (
              <>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-[#34443a]">
                    Rezervasyon Bilgisi
                  </span>
                  <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#34443a]">
                    Özel
                    <input
                      checked={form.is_custom}
                      className="size-4"
                      onChange={(event) =>
                        setForm({ ...form, is_custom: event.target.checked })
                      }
                      type="checkbox"
                    />
                  </label>
                </div>
                {form.is_custom ? (
                  <>
                    <ReservationModeToggle
                      canUseLesson={canUseLesson}
                      form={form}
                      setForm={setForm}
                    />
                    {isLessonForm(form) ? (
                      <LessonSetupFields
                        canEditTrainer
                        form={form}
                        listId="reservation-edit-student-options"
                        ownerOptions={ownerOptions}
                        setForm={setForm}
                      />
                    ) : (
                      <input
                        className="input input-compact"
                        onChange={(event) =>
                          setForm({ ...form, custom_info: event.target.value })
                        }
                        placeholder="Örn. Turnuva, antrenman, misafir"
                        required
                        value={form.custom_info}
                      />
                    )}
                  </>
                ) : (
                  <>
                    {!isLessonForm(form) ? (
                      <div className="grid grid-cols-[82px_minmax(0,1fr)] items-center gap-2">
                        <span className="text-xs font-semibold text-[#34443a]">
                          Bağlı üye
                        </span>
                        <select
                          className="input input-compact"
                          onChange={(event) =>
                            handleOwnerChange(event.target.value)
                          }
                          required
                          value={form.user_id}
                        >
                          {ownerOptions.map((owner) => (
                            <option key={owner.id} value={owner.id}>
                              {profileOptionLabel(owner)}
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : null}
                    <MatchSetupFields
                      canEditTrainer
                      canUseLesson={canUseLesson}
                      form={form}
                      listId="reservation-edit-player-options"
                      ownerOptions={ownerOptions}
                      setForm={setForm}
                    />
                  </>
                )}
              </>
            ) : canEditOwn ? (
              <>
                <span className="text-sm font-semibold text-[#34443a]">
                  Rezervasyon bilgisi
                </span>
                {form.is_custom && !isLessonForm(form) ? (
                  <input
                    className="input input-compact"
                    onChange={(event) => setForm({ ...form, custom_info: event.target.value })}
                    placeholder="Rezervasyon bilgisi"
                    required
                    value={form.custom_info}
                  />
                ) : (
                  <MatchSetupFields
                    canEditTrainer={false}
                    defaultTrainerId={defaultTrainerId}
                    canUseLesson={canUseLesson}
                    form={form}
                    listId="trainer-own-reservation-edit-player-options"
                    ownerOptions={ownerOptions}
                    setForm={setForm}
                  />
                )}
              </>
            ) : (
              <>
                <span className="text-sm font-semibold text-[#34443a]">
                  Ders bilgisi
                </span>
                <LessonSetupFields
                  canEditTrainer={false}
                  form={form}
                  listId="trainer-reservation-edit-student-options"
                  ownerOptions={ownerOptions}
                  setForm={setForm}
                />
              </>
            )}
          </div>

          <div className="grid gap-3">
            <Field label="Kort">
              <select
                className="input"
                onChange={(event) =>
                  setForm({ ...form, court_id: event.target.value })
                }
                required
                value={form.court_id}
              >
                {activeCourts.map((court) => (
                  <option key={court.id} value={court.id}>
                    {court.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Tarih">
              <input
                className="input"
                min={minimumDate ? dateInputValue(minimumDate) : undefined}
                onChange={(event) => handleDateChange(event.target.value)}
                required
                type="date"
                value={form.date}
              />
            </Field>

            <Field label="Başlangıç saati">
              <select
                className="input"
                onChange={(event) =>
                  setForm({ ...form, start_time: event.target.value })
                }
                required
                value={form.start_time}
              >
                {timeSlots.map((slot) => (
                  <option key={slot} value={slot}>
                    {slot}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <div className="rounded-md border border-[#e6dfd2] bg-[#f6f1e7] p-2.5 text-xs text-[#546257] sm:text-sm">
            Seçilen aralık: {formatDateTitle(parseDateInput(form.date))},{" "}
            {formatTime(selectedStart)} - {formatTime(selectedEnd)}
          </div>

          <div className={`grid gap-2 ${canDelete ? "sm:grid-cols-2" : ""}`}>
            <button
              className="primary-button"
              disabled={isSaving}
              type="submit"
            >
              Değişiklikleri kaydet
            </button>
            {canDelete ? <button
              className="secondary-button border-[#a0543b] text-[#a0543b]"
              disabled={isSaving}
              onClick={onDelete}
              type="button"
            >
              Sil
            </button> : null}
          </div>
        </form>
      </section>
    </div>
  );
}

function TournamentMatchEditDialog({
  courts,
  form,
  isSaving,
  match,
  onClose,
  onDelete,
  onSubmit,
  setForm,
  tournaments,
}: {
  courts: Court[];
  form: TournamentMatchEditFormState;
  isSaving: boolean;
  match: TournamentMatch;
  onClose: () => void;
  onDelete: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  setForm: (form: TournamentMatchEditFormState) => void;
  tournaments: TournamentWithDetails[];
}) {
  const tournament = tournaments.find((item) => item.id === match.tournament_id);

  if (!tournament) {
    return null;
  }
  const scoringTournament = tournament;

  const allowedCourtIds = new Set(
    tournament.courts.map((tournamentCourt) => tournamentCourt.court_id),
  );
  const allowedCourts = courts.filter((court) => allowedCourtIds.has(court.id));
  const tournamentGroups = tournament.groups;
  const playerOptions = Array.from(
    new Set(
      tournament.participants.filter((participant) => participant.category_id === form.category_id &&
        (form.phase !== "group" || participant.group_id === form.group_id)).map((participant) => participant.display_name),
    ),
  ).sort((first, second) => first.localeCompare(second, "tr"));
  const availableParticipants = tournament.participants.filter(
    (participant) =>
      participant.category_id === form.category_id &&
      (form.phase !== "group" || participant.group_id === form.group_id),
  );
  const firstEntry = availableParticipants.find(
    (participant) =>
      normalizeFullName(participant.display_name) ===
      normalizeFullName(form.player1_name),
  );
  const secondEntry = availableParticipants.find(
    (participant) =>
      normalizeFullName(participant.display_name) ===
      normalizeFullName(form.player2_name),
  );
  const selectedMatchEnd =
    form.date && form.start_time
      ? addMinutes(
          buildLocalDateTime(form.date, form.start_time),
          tournament.match_duration_minutes,
        )
      : null;
  const matchEndTime =
    selectedMatchEnd
      ? formatTime(selectedMatchEnd)
      : "—";

  function changeCategory(categoryId: string) {
    const firstGroup = tournamentGroups
      .filter((group) => group.category_id === categoryId)
      .sort((first, second) => first.display_order - second.display_order)[0];
    setForm({
      ...form,
      category_id: categoryId,
      group_id: firstGroup?.id ?? "",
      phase: firstGroup ? "group" : "final",
      bracket_match_id: "",
      score_entered: false,
      is_walkover: false,
      is_retired: false,
      winner_entry_id: "",
      score_sets: initialTournamentScoreSetForms(scoringTournament),
    });
  }

  function updateScoreSet(
    setIndex: number,
    fields: Partial<TournamentScoreSetFormState>,
  ) {
    setForm({
      ...form,
      score_sets: form.score_sets.map((scoreSet, index) =>
        index === setIndex ? { ...scoreSet, ...fields } : scoreSet,
      ),
    });
  }

  return (
    <div className="reservation-modal-backdrop fixed inset-0 z-50 flex items-end p-0 sm:items-center sm:justify-center sm:p-6">
      <section className="max-h-[94vh] w-full overflow-y-auto rounded-t-lg bg-[#fffdf8] p-4 shadow-xl sm:max-w-xl sm:rounded-lg">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-sm text-[#2563eb]">{tournament.name}</p>
            <h2 className="text-xl font-semibold">Turnuva maçını düzenle</h2>
          </div>
          <button
            aria-label="Kapat"
            className="grid size-10 place-items-center rounded-md border border-[#cfc8b8] hover:bg-[#eee9dd]"
            onClick={onClose}
            type="button"
          >
            <X size={18} />
          </button>
        </div>

        <form className="grid gap-4" onSubmit={onSubmit}>
          <datalist id="tournament-match-player-options">
            {playerOptions.map((player) => (
              <option key={player} value={player} />
            ))}
          </datalist>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="1. oyuncu / takım">
              <input
                className="input"
                list="tournament-match-player-options"
                onChange={(event) =>
                  setForm({ ...form, player1_name: event.target.value })
                }
                required
                value={form.player1_name}
              />
            </Field>
            <Field label="2. oyuncu / takım">
              <input
                className="input"
                list="tournament-match-player-options"
                onChange={(event) =>
                  setForm({ ...form, player2_name: event.target.value })
                }
                required
                value={form.player2_name}
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Kategori">
              <select
                className="input"
                onChange={(event) => changeCategory(event.target.value)}
                required
                value={form.category_id}
              >
                {tournament.categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </Field>
            <TournamentRoundFields tournament={tournament} categoryId={form.category_id}
              groupId={form.group_id} phase={form.phase} bracketId={form.bracket_match_id} editingId={match.id}
              onChange={(selection) => setForm({ ...form,
                phase: selection.phase, group_id: selection.groupId, bracket_match_id: selection.bracketId,
                player1_name: selection.playerNames?.[0] ?? form.player1_name,
                player2_name: selection.playerNames?.[1] ?? form.player2_name,
                score_entered: false, is_walkover: false, is_retired: false, winner_entry_id: "",
                status: form.status === "canceled" ? "canceled" : "scheduled",
                score_sets: initialTournamentScoreSetForms(scoringTournament),
              })} />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Kort">
              <select
                className="input"
                onChange={(event) =>
                  setForm({ ...form, court_id: event.target.value })
                }
                required
                value={form.court_id}
              >
                {allowedCourts.map((court) => (
                  <option key={court.id} value={court.id}>
                    {court.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Durum">
              <select
                className="input"
                disabled={form.score_entered}
                onChange={(event) =>
                  setForm({
                    ...form,
                    status: event.target.value as TournamentMatch["status"],
                  })
                }
                value={form.status}
              >
                <option value="scheduled">Planlandı</option>
                <option value="completed">Tamamlandı</option>
                <option value="canceled">İptal</option>
              </select>
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Tarih">
              <input
                className="input reservation-date-input"
                max={tournament.finals_end_date}
                min={tournament.group_stage_start_date}
                onChange={(event) => setForm({ ...form, date: event.target.value })}
                required
                type="date"
                value={form.date}
              />
            </Field>
            <Field label="Başlangıç">
              <input
                className="input"
                onChange={(event) =>
                  setForm({ ...form, start_time: event.target.value })
                }
                required
                step={900}
                type="time"
                value={form.start_time}
              />
            </Field>
            <Field label="Süre / bitiş">
              <div className="input flex items-center text-sm">
                {formatDurationText(tournament.match_duration_minutes)} ·{" "}
                {matchEndTime}
              </div>
            </Field>
          </div>

          <section className="rounded-md border border-[#ddd7c8] bg-[#f6f1e7] p-3 sm:p-4">
            <label className="flex items-start gap-3">
              <input
                checked={form.score_entered}
                className="mt-0.5 size-4 accent-[#237000]"
                onChange={(event) =>
                  setForm({
                    ...form,
                    score_entered: event.target.checked,
                    is_walkover: false,
                    is_retired: false,
                    score_sets: event.target.checked
                      ? form.score_sets.length
                        ? form.score_sets
                        : initialTournamentScoreSetForms(scoringTournament)
                      : [],
                    status: event.target.checked ? "completed" : "scheduled",
                    winner_entry_id: "",
                  })
                }
                type="checkbox"
              />
              <span>
                <span className="block text-sm font-semibold text-[#34443a]">
                  Puan ekle
                </span>
                <span className="mt-1 block text-xs leading-5 text-[#68756b]">
                  {`${tournament.best_of_sets} set üzerinden; ${setsNeededToWin(tournament.best_of_sets)} set alan kazanır. Maç saatini beklemeden sonuç girebilirsiniz.`}
                </span>
              </span>
            </label>

            {form.score_entered ? (
              <div className="mt-4 grid gap-4 border-t border-[#ddd7c8] pt-4">
                <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#34443a]">
                  <input
                    checked={form.is_walkover}
                    className="size-4 accent-[#a0543b]"
                    onChange={(event) =>
                      setForm({
                        ...form,
                        is_walkover: event.target.checked,
                        is_retired: false,
                        score_sets: event.target.checked
                          ? []
                          : initialTournamentScoreSetForms(scoringTournament),
                        winner_entry_id: "",
                      })
                    }
                    type="checkbox"
                  />
                  Walk Over
                </label>

                <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#34443a]">
                  <input
                    checked={form.is_retired}
                    className="size-4 accent-[#a0543b]"
                    onChange={(event) =>
                      setForm({
                        ...form,
                        is_retired: event.target.checked,
                        is_walkover: false,
                        score_sets: tournamentScoreSetFormsForResult(
                          form.score_sets,
                          tournament.best_of_sets,
                          event.target.checked,
                        ),
                        winner_entry_id: "",
                      })
                    }
                    type="checkbox"
                  />
                  Terk (Ret)
                </label>

                {form.is_retired ? (
                  <p className="text-xs leading-5 text-[#68756b]">
                    Terk etmeyen oyuncu/takımı kazanan seçin. Yalnızca oynanan setleri,
                    son set yarım kaldıysa o ana kadarki skorunu girin. İlk sette de terk
                    kaydedilebilir; sondaki boş setler otomatik olarak kayda alınmaz.
                  </p>
                ) : null}

                {form.is_walkover || form.is_retired ? (
                  <Field label={form.is_retired ? "Terk sonucunda kazanan" : "Walk Over kazananı"}>
                    <select
                      className="input"
                      onChange={(event) =>
                        setForm({
                          ...form,
                          winner_entry_id: event.target.value,
                        })
                      }
                      required
                      value={form.winner_entry_id}
                    >
                      <option value="">Kazananı seçin</option>
                      {firstEntry ? (
                        <option value={firstEntry.id}>{form.player1_name}</option>
                      ) : null}
                      {secondEntry ? (
                        <option value={secondEntry.id}>{form.player2_name}</option>
                      ) : null}
                    </select>
                  </Field>
                ) : null}

                {!form.is_walkover ? (
                  <div className="grid gap-3">
                    {form.score_sets.map((scoreSet, setIndex) => {
                      const setType = tournamentSetType(
                        scoringTournament,
                        setIndex,
                      );
                      const player1Score = parseScoreValue(
                        scoreSet.player1_score,
                      );
                      const player2Score = parseScoreValue(
                        scoreSet.player2_score,
                      );
                      const isSetTiebreak =
                        setType === "regular" &&
                        (isRegularSetTiebreakScore(
                          tournament.set_games_to_win,
                          player1Score,
                          player2Score,
                        ) || (form.is_retired &&
                          player1Score === tournament.set_games_to_win &&
                          player2Score === tournament.set_games_to_win));
                      const isCompletedSetTiebreak = isRegularSetTiebreakScore(
                        tournament.set_games_to_win, player1Score, player2Score,
                      );
                      const isScoreRequired = !form.is_retired || setIndex <
                        tournamentScoreSetFormsForResult(
                          form.score_sets, tournament.best_of_sets, true,
                        ).length;

                      return (
                        <div
                          className="rounded-md border border-[#ddd7c8] bg-white p-3"
                          key={setIndex}
                        >
                          <div className="mb-3 flex items-center justify-between gap-3">
                            <p className="text-sm font-bold">
                              {setIndex + 1}. set
                            </p>
                            <span className="text-xs font-semibold text-[#68756b]">
                              {setType === "match_tiebreak"
                                ? `${tournament.deciding_match_tiebreak_points} puanlık maç tie-breaki`
                                : `${tournament.set_games_to_win} oyunluk normal set`}
                            </span>
                          </div>
                          <div className="grid gap-3 sm:grid-cols-2">
                            <Field label={form.player1_name || "1. oyuncu / takım"}>
                              <input
                                className="input"
                                min={0}
                                onChange={(event) =>
                                  updateScoreSet(setIndex, {
                                    player1_score: event.target.value,
                                    player1_tiebreak: "",
                                    player2_tiebreak: "",
                                  })
                                }
                                required={isScoreRequired}
                                type="number"
                                value={scoreSet.player1_score}
                              />
                            </Field>
                            <Field label={form.player2_name || "2. oyuncu / takım"}>
                              <input
                                className="input"
                                min={0}
                                onChange={(event) =>
                                  updateScoreSet(setIndex, {
                                    player2_score: event.target.value,
                                    player1_tiebreak: "",
                                    player2_tiebreak: "",
                                  })
                                }
                                required={isScoreRequired}
                                type="number"
                                value={scoreSet.player2_score}
                              />
                            </Field>
                          </div>
                          {isSetTiebreak ? (
                            <div className="mt-3 grid gap-3 border-t border-[#eee7db] pt-3 sm:grid-cols-2">
                              <Field label={`${form.player1_name || "1. oyuncu"} tie-break`}>
                                <input
                                  className="input"
                                  min={0}
                                  onChange={(event) =>
                                    updateScoreSet(setIndex, {
                                      player1_tiebreak: event.target.value,
                                    })
                                  }
                                  required={isCompletedSetTiebreak}
                                  type="number"
                                  value={scoreSet.player1_tiebreak}
                                />
                              </Field>
                              <Field label={`${form.player2_name || "2. oyuncu"} tie-break`}>
                                <input
                                  className="input"
                                  min={0}
                                  onChange={(event) =>
                                    updateScoreSet(setIndex, {
                                      player2_tiebreak: event.target.value,
                                    })
                                  }
                                  required={isCompletedSetTiebreak}
                                  type="number"
                                  value={scoreSet.player2_tiebreak}
                                />
                              </Field>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}

                    <div className="flex flex-wrap gap-2">
                      {form.score_sets.length < tournament.best_of_sets ? (
                        <button
                          className="secondary-button"
                          onClick={() =>
                            setForm({
                              ...form,
                              score_sets: [
                                ...form.score_sets,
                                emptyTournamentScoreSetForm(),
                              ],
                            })
                          }
                          type="button"
                        >
                          Set ekle
                        </button>
                      ) : null}
                      {form.score_sets.length >
                      (form.is_retired ? 1 : setsNeededToWin(tournament.best_of_sets)) ? (
                        <button
                          className="secondary-button"
                          onClick={() =>
                            setForm({
                              ...form,
                              score_sets: form.score_sets.slice(0, -1),
                            })
                          }
                          type="button"
                        >
                          Son seti çıkar
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                <p className="text-xs leading-5 text-[#68756b]">
                  Normal ve terk sonucunda kazanan 3, kaybeden 1 puan; Walk Over sonucunda kazanan 3, kaybeden 0 puan alır.
                </p>
              </div>
            ) : null}
          </section>

          <div className="grid gap-2 sm:grid-cols-2">
            <button className="primary-button" disabled={isSaving} type="submit">
              {isSaving ? "Kaydediliyor" : "Maçı kaydet"}
            </button>
            <button
              className="secondary-button border-[#a0543b] text-[#a0543b]"
              disabled={isSaving}
              onClick={onDelete}
              type="button"
            >
              Maçı sil
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function DefiligShortcutButton({ onOpen }: { onOpen: () => void }) {
  return <button type="button" onClick={onOpen} className="tournament-shortcut-button mb-3 flex min-h-28 w-full min-w-0 items-center gap-3 overflow-hidden rounded-lg border px-3 py-3 text-left font-semibold text-white transition hover:opacity-90 lg:min-h-14 lg:py-2" style={{ backgroundColor: DEFILIG_COLOR, borderColor: DEFILIG_COLOR, "--tournament-button-depth": darkenHexColor(DEFILIG_COLOR) } as CSSProperties}>
    <LeaguePodiumIcon accent={DEFILIG_COLOR} className="size-16 shrink-0 lg:size-9" /><span className="flex min-w-0 flex-1 flex-col gap-2 lg:gap-0.5"><span className="text-xl font-extrabold min-[380px]:text-2xl lg:text-sm">Defilig</span><span className="text-xs font-medium opacity-90 lg:text-[10px]">Sıralama ve maç teklifleri</span></span>
  </button>;
}

function LeagueShortcutButton({ onOpen, name }: { onOpen: () => void; name?: string }) {
  return (
    <button
      className="tournament-shortcut-button mb-3 flex min-h-28 w-full min-w-0 items-center gap-3 overflow-hidden rounded-lg border px-3 py-3 text-left font-semibold text-white transition hover:opacity-90 lg:min-h-14 lg:py-2"
      onClick={onOpen}
      style={{ backgroundColor: LEAGUE_COLOR, borderColor: LEAGUE_COLOR, "--tournament-button-depth": darkenHexColor(LEAGUE_COLOR) } as CSSProperties}
      type="button"
    >
      <LeaguePodiumIcon accent={LEAGUE_COLOR} className="size-16 shrink-0 lg:size-9" />
      <span className="flex min-w-0 flex-1 flex-col gap-2 lg:gap-0.5">
        <span className="text-xl font-extrabold min-[380px]:text-2xl lg:text-sm">Lig</span>
        <span className="text-xs font-medium opacity-90 lg:text-[10px]">{name ?? "12 aylık lig taslağı"}</span>
      </span>
    </button>
  );
}

function TournamentShortcutButtons({
  isManager,
  onOpen,
  selectedTournamentId,
  tournaments,
}: {
  isManager: boolean;
  onOpen: (tournamentId: string) => void;
  selectedTournamentId: string | null;
  tournaments: TournamentWithDetails[];
}) {
  if (!tournaments.length) {
    return null;
  }

  return (
    <div className="mb-3 grid gap-2 border-b border-[#ddd7c8] pb-3 lg:border-b-0 lg:pb-0">
      {tournaments.map((tournament) => {
        const tournamentColor =
          tournament.color || DEFAULT_TOURNAMENT_COLOR;
        const tournamentButtonDepthColor = darkenHexColor(tournamentColor);
        const tournamentDateRange = formatTournamentShortcutDateRange(
          tournament.group_stage_start_date,
          tournament.finals_end_date,
        );

        return (
          <button
            aria-pressed={selectedTournamentId === tournament.id}
            className={`tournament-shortcut-button flex min-h-28 w-full min-w-0 items-center justify-between gap-3 overflow-hidden rounded-lg border px-3 py-3 text-left font-semibold transition hover:opacity-90 lg:min-h-14 lg:py-2 ${
              tournament.is_active ? "" : "opacity-70"
            }`}
            key={tournament.id}
            onClick={() => onOpen(tournament.id)}
            style={{
              backgroundColor: tournamentColor,
              borderColor: tournamentColor,
              color: getTournamentTextColor(tournamentColor),
              "--tournament-button-depth": tournamentButtonDepthColor,
            } as CSSProperties}
            type="button"
          >
            <span className="hidden min-w-0 flex-1 items-center gap-3 lg:flex">
              <Image
                alt=""
                aria-hidden="true"
                className="size-9 shrink-0 object-contain"
                height={36}
                src="/icons/tournament-trophy.png"
                width={36}
              />
              <span className="min-w-0 flex-1 truncate text-sm font-bold">
                {tournament.name}
              </span>
            </span>
            <span className="flex min-h-[84px] min-w-0 flex-1 items-center gap-3 lg:hidden">
              <Image
                alt=""
                aria-hidden="true"
                className="size-16 shrink-0 object-contain"
                height={64}
                src="/icons/tournament-trophy.png"
                width={64}
              />
              <span className="flex h-16 min-w-0 flex-1 flex-col justify-between py-0.5">
                <span className="block truncate text-xl font-extrabold leading-tight min-[380px]:text-2xl">
                  {tournament.name}
                </span>
                <span className="block truncate text-sm font-semibold leading-tight opacity-90 min-[380px]:text-base">
                  {tournamentDateRange} · {tournament.players.length} katılımcı
                </span>
              </span>
            </span>
            {!tournament.is_active && isManager ? (
              <span className="shrink-0 rounded bg-[#f1eee5] px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-[#68756b]">
                Pasif
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function NavButton({
  icon,
  isActive,
  label,
  onClick,
}: {
  icon: ReactNode;
  isActive: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      aria-label={label}
      className={`inline-flex h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-md px-0.5 text-[9px] font-semibold leading-none lg:h-11 lg:w-full lg:flex-row lg:gap-2 lg:px-3 lg:text-sm ${
        isActive
          ? "bg-[#237000] text-white"
          : "border border-[#ddd7c8] bg-[#fffdf8] text-[#546257] hover:bg-[#eee9dd]"
      }`}
      onClick={onClick}
      type="button"
    >
      {icon}
      <span className="max-w-full truncate lg:overflow-visible">{label}</span>
    </button>
  );
}

function ThemeToggle({
  onToggle,
  theme,
}: {
  onToggle: () => void;
  theme: ThemeMode;
}) {
  const isDark = theme === "dark";
  const label = isDark ? "Açık moda geç" : "Koyu moda geç";

  return (
    <button
      aria-label={label}
      className="grid size-9 place-items-center rounded-md border border-[#cfc8b8] bg-white text-[#17211c] hover:bg-[#eee9dd] sm:size-10"
      onClick={onToggle}
      title={label}
      type="button"
    >
      {isDark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  );
}

function PageRefreshButton() {
  return (
    <button
      aria-label="Sayfayı yenile"
      className="grid size-9 place-items-center rounded-md border border-[#cfc8b8] bg-white text-[#17211c] hover:bg-[#eee9dd] sm:size-10"
      onClick={() => window.location.reload()}
      title="Sayfayı yenile"
      type="button"
    >
      <RefreshCw size={16} />
    </button>
  );
}

function Field({
  children,
  label,
}: {
  children: ReactNode;
  label: string;
}) {
  return (
    <label className="grid min-w-0 gap-2 text-sm font-medium text-[#34443a]">
      {label}
      {children}
    </label>
  );
}

function EmptyState({ text, title }: { text: string; title: string }) {
  return (
    <div className="rounded-md border border-[#ddd7c8] bg-[#fffdf8] p-8 text-center">
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#68756b]">
        {text}
      </p>
    </div>
  );
}

function ClubMark({ size }: { size: "sm" | "banner" | "lg" }) {
  const dimensionsBySize = {
    banner: "size-14 sm:size-20",
    lg: "size-64 sm:size-44 lg:size-48",
    sm: "size-12",
  };
  const imageSizeBySize = {
    banner: 80,
    lg: 256,
    sm: 48,
  };

  return (
    <Image
      alt="Ayvalık Çamlık Tenis Kulübü"
      aria-label="Ayvalık Çamlık Tenis Kulübü"
      className={`${dimensionsBySize[size]} rounded-full object-contain shadow-sm`}
      height={imageSizeBySize[size]}
      priority={size !== "sm"}
      src="/tenis-logo.png"
      width={imageSizeBySize[size]}
    />
  );
}
