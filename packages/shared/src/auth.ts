import { z } from "zod";

export const GUEST_CONFLICT_PROVIDERS = ["google", "credential"] as const;
export const guestConflictProviderSchema = z.enum(GUEST_CONFLICT_PROVIDERS);
export type GuestConflictProvider = z.infer<typeof guestConflictProviderSchema>;

export const guestConflictExistingAccountSchema = z.object({
  email: z.string().min(1),
  name: z.string().min(1),
  image: z.string().nullable(),
});
export type GuestConflictExistingAccount = z.infer<
  typeof guestConflictExistingAccountSchema
>;

export const guestConflictProgressSchema = z.object({
  name: z.string().min(1),
  rings: z.number().int().min(0),
  xp: z.number().int().min(0),
  gamesPlayed: z.number().int().min(0),
  gamesWon: z.number().int().min(0),
});
export type GuestConflictProgress = z.infer<typeof guestConflictProgressSchema>;

export const guestAccountConflictSchema = z.object({
  conflictToken: z.string().min(1).optional(),
  provider: guestConflictProviderSchema,
  existingAccount: guestConflictExistingAccountSchema,
  guestProgress: guestConflictProgressSchema,
  expiresAt: z.string().min(1),
});
export type GuestAccountConflictDTO = z.infer<
  typeof guestAccountConflictSchema
>;

export const guestConflictResponseSchema = z.object({
  conflict: guestAccountConflictSchema,
});
export type GuestConflictResponse = z.infer<typeof guestConflictResponseSchema>;

export const guestConflictTokenBodySchema = z.object({
  conflictToken: z.string().trim().min(16).max(256).optional(),
});
export type GuestConflictTokenBody = z.infer<
  typeof guestConflictTokenBodySchema
>;

export const guestConflictConfirmResponseSchema = z.object({
  ok: z.literal(true),
  user: z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    email: z.string().min(1),
    image: z.string().nullable(),
    isAnonymous: z.literal(false),
    emailVerified: z.boolean(),
  }),
});
export type GuestConflictConfirmResponse = z.infer<
  typeof guestConflictConfirmResponseSchema
>;

export const accountDetailsSchema = z.strictObject({
  userId: z.string().min(1),
  email: z.string().min(1),
  emailVerified: z.boolean(),
  providers: z.array(
    z.strictObject({
      providerId: z.string().min(1),
      linkedAt: z.iso.datetime(),
    }),
  ),
});
export type AccountDetails = z.infer<typeof accountDetailsSchema>;

export const activeSessionSchema = z.object({
  id: z.string().min(1),
  isCurrent: z.boolean(),
  createdAt: z.string().min(1),
  expiresAt: z.string().min(1),
  ipAddress: z.string().nullable(),
  userAgent: z.string().nullable(),
});
export type ActiveSessionDTO = z.infer<typeof activeSessionSchema>;

export const activeSessionsResponseSchema = z.object({
  sessions: z.array(activeSessionSchema),
});
export type ActiveSessionsResponse = z.infer<
  typeof activeSessionsResponseSchema
>;
