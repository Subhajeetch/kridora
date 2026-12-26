import {
  type ImageUploadKind,
  type UploadedImageResponse,
} from "@kridora/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { invalidateProfileCache, loadProfile } from "@/hooks/useProfile";
import { invalidatePublicProfileCache } from "@/hooks/usePublicProfile";
import { API_URL } from "@/lib/api-url";
import { authClient } from "@/lib/auth-client";
import {
  optimizeImageFile,
  validateRawImageFile,
  type OptimizeImageOptions,
} from "@/lib/image-optimize";

export type UploadImagePhase =
  "idle" | "optimizing" | "uploading" | "done" | "error";

export interface UploadImageOptions {
  kind?: ImageUploadKind;
  /** Automatically optimizes/compresses image on the client before uploading (default: true). */
  optimize?: boolean;
  optimizeOptions?: OptimizeImageOptions;
  /** For `general` uploads, optional previous R2 URL owned by the user to delete on success. */
  previousUrl?: string | null;
  onSuccess?: (result: UploadedImageResponse) => void;
}

export interface UseUploadImageReturn {
  phase: UploadImagePhase;
  optimizing: boolean;
  uploading: boolean;
  busy: boolean;
  error: string | null;
  data: UploadedImageResponse | null;
  upload: (
    file: File,
    options?: UploadImageOptions,
  ) => Promise<UploadedImageResponse | null>;
  cancel: () => void;
  reset: () => void;
}

/**
 * Optimizes and uploads an image to Cloudflare R2 via `/api/uploads/image`.
 * When `kind` is `"avatar"` or `"banner"`, the backend replaces the user's profile
 * image and deletes the previous R2 object automatically, and this hook refreshes
 * the session and profile caches.
 */
export function useUploadImage(): UseUploadImageReturn {
  const { data: sessionData, refetch: refetchSession } =
    authClient.useSession();
  const isAnonymous = sessionData?.user?.isAnonymous;
  const userId =
    sessionData &&
    typeof sessionData === "object" &&
    "user" in sessionData &&
    sessionData.user
      ? sessionData.user.id
      : null;

  const [phase, setPhase] = useState<UploadImagePhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<UploadedImageResponse | null>(null);

  const mountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const callIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const cancel = useCallback(() => {
    callIdRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    if (mountedRef.current) {
      setPhase("idle");
    }
  }, []);

  const reset = useCallback(() => {
    callIdRef.current += 1;
    abortRef.current?.abort();
    abortRef.current = null;
    if (mountedRef.current) {
      setPhase("idle");
      setError(null);
      setData(null);
    }
  }, []);

  const upload = useCallback(
    async (
      file: File,
      options: UploadImageOptions = {},
    ): Promise<UploadedImageResponse | null> => {
      const kind = options.kind ?? "general";
      const shouldOptimize = options.optimize ?? true;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const callId = ++callIdRef.current;

      setError(null);

      try {
        if (isAnonymous !== false) {
          throw new Error("Choose a gallery avatar or a banner color instead.");
        }
        validateRawImageFile(file);

        let uploadFile = file;
        if (shouldOptimize) {
          setPhase("optimizing");
          const optimized = await optimizeImageFile(file, {
            preset: kind,
            ...options.optimizeOptions,
          });
          if (
            controller.signal.aborted ||
            !mountedRef.current ||
            callIdRef.current !== callId
          ) {
            return null;
          }
          uploadFile = optimized.file;
        }

        setPhase("uploading");

        const formData = new FormData();
        formData.append("kind", kind);
        formData.append("file", uploadFile);
        if (kind === "general" && options.previousUrl) {
          formData.append("previousUrl", options.previousUrl);
        }

        const res = await fetch(`${API_URL}/api/uploads/image`, {
          method: "POST",
          credentials: "include",
          body: formData,
          signal: controller.signal,
        });

        const body = (await res.json().catch(() => null)) as
          UploadedImageResponse | { error?: { message?: string } } | null;

        if (!res.ok) {
          const message =
            (body && "error" in body && body.error?.message) ||
            (res.status === 401
              ? "Please sign in to upload images."
              : res.status === 429
                ? "Too many uploads. Please wait a moment and try again."
                : "Failed to upload image.");
          throw new Error(message);
        }

        if (!body || !("ok" in body) || !body.ok) {
          throw new Error("Unexpected response from image upload service.");
        }

        if (kind === "avatar" || kind === "banner") {
          invalidateProfileCache();
          invalidatePublicProfileCache();
          await Promise.all([
            kind === "avatar"
              ? refetchSession?.().catch(() => undefined)
              : Promise.resolve(),
            userId ? loadProfile(userId, true).catch(() => null) : null,
          ]);
        }

        if (
          controller.signal.aborted ||
          !mountedRef.current ||
          callIdRef.current !== callId
        ) {
          return null;
        }

        setData(body);
        setPhase("done");
        options.onSuccess?.(body);
        return body;
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return null;
        }
        if (!mountedRef.current || callIdRef.current !== callId) {
          return null;
        }
        const message =
          err instanceof Error
            ? err.message
            : "Network error while uploading image.";
        setError(message);
        setPhase("error");
        return null;
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
      }
    },
    [refetchSession, userId, isAnonymous],
  );

  return {
    phase,
    optimizing: phase === "optimizing",
    uploading: phase === "uploading",
    busy: phase === "optimizing" || phase === "uploading",
    error,
    data,
    upload,
    cancel,
    reset,
  };
}
