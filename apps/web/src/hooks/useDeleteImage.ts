import type { DeleteImageRequest, DeleteImageResponse } from "@kridora/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { invalidateProfileCache, loadProfile } from "@/hooks/useProfile";
import { invalidatePublicProfileCache } from "@/hooks/usePublicProfile";
import { API_URL } from "@/lib/api-url";
import { authClient } from "@/lib/auth-client";

export interface UseDeleteImageReturn {
  deleting: boolean;
  error: string | null;
  deleteImage: (
    target: DeleteImageRequest,
  ) => Promise<DeleteImageResponse | null>;
  reset: () => void;
}

/**
 * Deletes an uploaded image from Cloudflare R2 via `DELETE /api/uploads/image`
 * and refreshes session/profile caches when removing an avatar or banner.
 */
export function useDeleteImage(): UseDeleteImageReturn {
  const { data: sessionData, refetch: refetchSession } =
    authClient.useSession();
  const userId =
    sessionData &&
    typeof sessionData === "object" &&
    "user" in sessionData &&
    sessionData.user
      ? sessionData.user.id
      : null;

  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const callIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const reset = useCallback(() => {
    callIdRef.current += 1;
    setDeleting(false);
    setError(null);
  }, []);

  const deleteImage = useCallback(
    async (target: DeleteImageRequest): Promise<DeleteImageResponse | null> => {
      const callId = ++callIdRef.current;
      setDeleting(true);
      setError(null);

      try {
        const res = await fetch(`${API_URL}/api/uploads/image`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify(target),
        });

        const body = (await res.json().catch(() => null)) as
          DeleteImageResponse | { error?: { message?: string } } | null;

        if (!res.ok) {
          const message =
            (body && "error" in body && body.error?.message) ||
            (res.status === 401
              ? "Please sign in first."
              : res.status === 403
                ? "You do not have permission to delete this image."
                : "Failed to delete image.");
          throw new Error(message);
        }

        if (!body || !("ok" in body) || !body.ok) {
          throw new Error("Unexpected response while deleting image.");
        }

        if (
          target.kind === "avatar" ||
          target.kind === "banner" ||
          body.deleted
        ) {
          invalidateProfileCache();
          invalidatePublicProfileCache();
          await Promise.all([
            refetchSession?.().catch(() => undefined),
            userId ? loadProfile(userId, true).catch(() => null) : null,
          ]);
        }

        if (!mountedRef.current || callIdRef.current !== callId) {
          return null;
        }

        setDeleting(false);
        return body;
      } catch (err) {
        if (!mountedRef.current || callIdRef.current !== callId) {
          return null;
        }
        const message =
          err instanceof Error
            ? err.message
            : "Network error while deleting image.";
        setError(message);
        setDeleting(false);
        return null;
      }
    },
    [refetchSession, userId],
  );

  return {
    deleting,
    error,
    deleteImage,
    reset,
  };
}
