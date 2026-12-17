import type {
  DeleteImageResponse,
  UploadedImageResponse,
} from "@kridora/shared";
import { useCallback, useRef, useState } from "react";
import { useDeleteImage } from "@/hooks/useDeleteImage";
import { useUploadImage, type UploadImagePhase } from "@/hooks/useUploadImage";

export type ProfileMediaTarget = "avatar" | "banner";

export interface UseProfileMediaReturn {
  /** Active target currently being optimized, uploaded, or deleted. */
  activeTarget: ProfileMediaTarget | null;
  phase: UploadImagePhase;
  avatarBusy: boolean;
  bannerBusy: boolean;
  busy: boolean;
  error: string | null;
  lastUploaded: UploadedImageResponse | null;
  /** Optimizes, uploads a new profile avatar, updates `user.image`, and deletes the previous R2 avatar. */
  uploadAvatar: (file: File) => Promise<UploadedImageResponse | null>;
  /** Removes the user's current profile avatar and deletes its R2 object if stored in R2. */
  removeAvatar: () => Promise<DeleteImageResponse | null>;
  /** Optimizes, uploads a new profile banner, updates `player_profiles.banner_image`, and deletes the previous R2 banner. */
  uploadBanner: (file: File) => Promise<UploadedImageResponse | null>;
  /** Removes the user's current profile banner and deletes its R2 object if stored in R2. */
  removeBanner: () => Promise<DeleteImageResponse | null>;
  cancel: () => void;
  reset: () => void;
}

/**
 * High-level hook for managing a player's profile photo (`avatar`) and profile banner (`banner`).
 * Automatically optimizes images on the client before uploading to Cloudflare R2 and deletes
 * the previous R2 image once the new upload is saved.
 */
export function useProfileMedia(): UseProfileMediaReturn {
  const {
    phase,
    busy: uploadBusy,
    error: uploadError,
    data: lastUploaded,
    upload: runUpload,
    cancel: cancelUpload,
    reset: resetUpload,
  } = useUploadImage();
  const {
    deleting,
    error: deleteError,
    deleteImage: runDelete,
    reset: resetDelete,
  } = useDeleteImage();

  const [activeTarget, setActiveTarget] = useState<ProfileMediaTarget | null>(
    null,
  );
  const callIdRef = useRef(0);

  const busy = uploadBusy || deleting;
  const avatarBusy = busy && activeTarget === "avatar";
  const bannerBusy = busy && activeTarget === "banner";
  const error = uploadError ?? deleteError;

  const uploadAvatar = useCallback(
    async (file: File) => {
      const id = ++callIdRef.current;
      resetDelete();
      setActiveTarget("avatar");
      try {
        return await runUpload(file, { kind: "avatar", optimize: true });
      } finally {
        if (callIdRef.current === id) {
          setActiveTarget(null);
        }
      }
    },
    [resetDelete, runUpload],
  );

  const removeAvatar = useCallback(async () => {
    const id = ++callIdRef.current;
    resetUpload();
    setActiveTarget("avatar");
    try {
      return await runDelete({ kind: "avatar" });
    } finally {
      if (callIdRef.current === id) {
        setActiveTarget(null);
      }
    }
  }, [resetUpload, runDelete]);

  const uploadBanner = useCallback(
    async (file: File) => {
      const id = ++callIdRef.current;
      resetDelete();
      setActiveTarget("banner");
      try {
        return await runUpload(file, { kind: "banner", optimize: true });
      } finally {
        if (callIdRef.current === id) {
          setActiveTarget(null);
        }
      }
    },
    [resetDelete, runUpload],
  );

  const removeBanner = useCallback(async () => {
    const id = ++callIdRef.current;
    resetUpload();
    setActiveTarget("banner");
    try {
      return await runDelete({ kind: "banner" });
    } finally {
      if (callIdRef.current === id) {
        setActiveTarget(null);
      }
    }
  }, [resetUpload, runDelete]);

  const cancel = useCallback(() => {
    callIdRef.current += 1;
    cancelUpload();
    setActiveTarget(null);
  }, [cancelUpload]);

  const reset = useCallback(() => {
    callIdRef.current += 1;
    resetUpload();
    resetDelete();
    setActiveTarget(null);
  }, [resetDelete, resetUpload]);

  return {
    activeTarget,
    phase,
    avatarBusy,
    bannerBusy,
    busy,
    error,
    lastUploaded,
    uploadAvatar,
    removeAvatar,
    uploadBanner,
    removeBanner,
    cancel,
    reset,
  };
}
