import { z } from "zod";

export const IMAGE_UPLOAD_KINDS = ["avatar", "banner", "general"] as const;
export type ImageUploadKind = (typeof IMAGE_UPLOAD_KINDS)[number];

export const imageUploadKindSchema = z.enum(IMAGE_UPLOAD_KINDS);

export const ALLOWED_IMAGE_MIME_TYPES = [
  "image/webp",
  "image/jpeg",
  "image/png",
  "image/avif",
] as const;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export interface ImageUploadPreset {
  maxWidth: number;
  maxHeight: number;
  fit: "cover" | "contain";
  targetQuality: number;
  targetMaxBytes: number;
  serverMaxBytes: number;
  maxPixelWidth: number;
  maxPixelHeight: number;
}

export const IMAGE_UPLOAD_PRESETS: Record<ImageUploadKind, ImageUploadPreset> =
  {
    avatar: {
      maxWidth: 512,
      maxHeight: 512,
      fit: "cover",
      targetQuality: 0.84,
      targetMaxBytes: 256 * 1024,
      serverMaxBytes: 2 * 1024 * 1024,
      maxPixelWidth: 2048,
      maxPixelHeight: 2048,
    },
    banner: {
      maxWidth: 1500,
      maxHeight: 500,
      fit: "cover",
      targetQuality: 0.84,
      targetMaxBytes: 512 * 1024,
      serverMaxBytes: 3 * 1024 * 1024,
      maxPixelWidth: 3840,
      maxPixelHeight: 2160,
    },
    general: {
      maxWidth: 1920,
      maxHeight: 1920,
      fit: "contain",
      targetQuality: 0.84,
      targetMaxBytes: 768 * 1024,
      serverMaxBytes: 5 * 1024 * 1024,
      maxPixelWidth: 4096,
      maxPixelHeight: 4096,
    },
  };

/** Maximum raw client-side file size accepted before client optimization (15 MB). */
export const MAX_RAW_CLIENT_IMAGE_BYTES = 15 * 1024 * 1024;

export interface UploadedImageResponse {
  ok: true;
  kind: ImageUploadKind;
  key: string;
  url: string;
  size: number;
  width: number | null;
  height: number | null;
  contentType: AllowedImageMimeType;
  previousDeleted: boolean;
}

export const deleteImageRequestSchema = z
  .object({
    kind: z.enum(["avatar", "banner"]).optional(),
    key: z.string().trim().min(1).max(512).optional(),
    url: z.string().trim().min(1).max(1024).optional(),
  })
  .refine((data) => Boolean(data.kind || data.key || data.url), {
    message: "Provide a media kind ('avatar' or 'banner'), key, or url.",
  });

export type DeleteImageRequest = z.infer<typeof deleteImageRequestSchema>;

export interface DeleteImageResponse {
  ok: true;
  deleted: boolean;
  key: string | null;
}

export const DEFAULT_AVATAR_CATEGORIES = ["male", "female"] as const;
export type DefaultAvatarCategory = (typeof DEFAULT_AVATAR_CATEGORIES)[number];

export interface DefaultAvatarOption {
  id: string;
  category: DefaultAvatarCategory;
  url: string;
  label: string;
}

const AVATAR_INDICES = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15,
] as const;

export const MALE_DEFAULT_AVATARS: readonly DefaultAvatarOption[] =
  AVATAR_INDICES.map((n) => ({
    id: `male-${n}`,
    category: "male",
    url: `/avatars/male/pfp-${n}.webp`,
    label: `Male avatar ${n}`,
  }));

export const FEMALE_DEFAULT_AVATARS: readonly DefaultAvatarOption[] =
  AVATAR_INDICES.map((n) => ({
    id: `female-${n}`,
    category: "female",
    url: `/avatars/female/pfp-${n}.webp`,
    label: `Female avatar ${n}`,
  }));

export const ALL_DEFAULT_AVATAR_URLS: ReadonlySet<string> = new Set([
  ...MALE_DEFAULT_AVATARS.map((a) => a.url),
  ...FEMALE_DEFAULT_AVATARS.map((a) => a.url),
]);

export function isDefaultAvatarUrl(url: string): boolean {
  return ALL_DEFAULT_AVATAR_URLS.has(url.trim());
}

export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;

export const bannerColorSchema = z
  .string()
  .trim()
  .regex(
    HEX_COLOR_PATTERN,
    "Banner color must be a valid 6-digit hex color (e.g. #ec561a).",
  )
  .transform((val) => val.toLowerCase());

export function sanitizeBannerColor(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return HEX_COLOR_PATTERN.test(trimmed) ? trimmed.toLowerCase() : null;
}

export const BANNER_COLOR_PRESETS = [
  "#ec561a",
  "#f59e0b",
  "#e11d48",
  "#db2777",
  "#8b5cf6",
  "#5865f2",
  "#0284c7",
  "#0d9488",
  "#16a34a",
  "#475569",
  "#27272a",
] as const;

export const defaultAvatarUrlSchema = z
  .string()
  .trim()
  .refine(
    isDefaultAvatarUrl,
    "Choose a valid default avatar from the gallery.",
  );

export const updateProfileAppearanceSchema = z
  .strictObject({
    avatarUrl: defaultAvatarUrlSchema.nullable().optional(),
    bannerColor: bannerColorSchema.nullable().optional(),
    removeBannerImage: z.boolean().optional(),
  })
  .refine(
    (data) =>
      data.avatarUrl !== undefined ||
      data.bannerColor !== undefined ||
      data.removeBannerImage === true,
    {
      message: "Provide at least one profile appearance field to update.",
    },
  );

export type UpdateProfileAppearanceInput = z.infer<
  typeof updateProfileAppearanceSchema
>;

export interface UpdateProfileAppearanceResponse {
  ok: true;
  image: string | null;
  bannerImage: string | null;
  bannerColor: string | null;
}
