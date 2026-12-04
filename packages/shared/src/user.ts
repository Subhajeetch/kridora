import { z } from "zod";

/**
 * Validates a public numeric Player User ID (e.g. "104829").
 * Matches `player_profiles.numeric_id` (6-digit generated IDs, 4–10 digits accepted).
 */
export const numericUserIdSchema = z
  .string()
  .trim()
  .regex(/^[0-9]{4,10}$/, "Player ID must be a 4 to 10 digit numeric ID.");

export interface PublicUserStats {
  level: number | null;
  xp: number | null;
  gamesPlayed: number;
  gamesWon: number;
  winRate: number;
}

export interface PublicUserProfile {
  numericId: string;
  name: string;
  image: string | null;
  isAnonymous: boolean;
  isVerified: boolean;
  memberSince: string;
  stats: PublicUserStats;
  isSelf: boolean;
}

export interface PublicUserProfileResponse {
  user: PublicUserProfile;
}

export const publicUserStatsSchema = z.object({
  level: z.number().int().min(1).nullable(),
  xp: z.number().int().min(0).nullable(),
  gamesPlayed: z.number().int().min(0),
  gamesWon: z.number().int().min(0),
  winRate: z.number().int().min(0).max(100),
});

export const publicUserProfileSchema = z.object({
  numericId: numericUserIdSchema,
  name: z.string().min(1),
  image: z.string().nullable(),
  isAnonymous: z.boolean(),
  isVerified: z.boolean(),
  memberSince: z.string().min(1),
  stats: publicUserStatsSchema,
  isSelf: z.boolean(),
});

export const publicUserProfileResponseSchema = z.object({
  user: publicUserProfileSchema,
});
