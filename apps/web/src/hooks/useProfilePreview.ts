import { createElement, useCallback, useState, type ReactNode } from "react";
import {
  ProfilePreview,
  type ProfilePreviewFallback,
} from "@/components/ProfilePreview";
import { authClient } from "@/lib/auth-client";

export interface UseProfilePreviewOptions {
  /**
   * Optional DOM element to portal the dialog/drawer into.
   * When omitted, `ProfilePreview` automatically targets `document.fullscreenElement`
   * if one is active, so it remains visible inside fullscreen game sections.
   */
  container?: HTMLElement | null;
  /** Called if an unauthenticated visitor attempts to open a player profile preview. */
  onUnauthenticated?: () => void;
  /** Optional custom navigation handler when "View full profile" is clicked. */
  onViewFullProfile?: (numericId: string) => void;
}

export interface UseProfilePreviewResult {
  /** Opens the profile preview for a target player's numericId. Returns false if caller lacks a session or numericId is empty. */
  openProfilePreview: (
    numericId: string,
    fallbackPlayer?: ProfilePreviewFallback,
  ) => boolean;
  /** Closes the currently open profile preview. */
  closeProfilePreview: () => void;
  /** Whether the preview dialog/drawer is currently open. */
  isOpen: boolean;
  /** Currently inspected numeric Player User ID, if any. */
  targetNumericId: string | null;
  /** Whether the current viewer has at least a guest session and may preview profiles. */
  canViewProfiles: boolean;
  /** Ready-to-render modal/drawer node to mount locally in your component or fullscreen section. */
  profilePreview: ReactNode;
}

/**
 * Local hook for opening a player's public `ProfilePreview` dialog/drawer from any
 * player card, leaderboard row, or in-game HUD — without wrapping the entire app
 * at the root (so browser fullscreen sections like Pocket War continue working cleanly).
 */
export function useProfilePreview(
  options: UseProfilePreviewOptions = {},
): UseProfilePreviewResult {
  const { container, onUnauthenticated, onViewFullProfile } = options;
  const { data: rawSession } = authClient.useSession();
  const isAuthenticated = Boolean(
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user,
  );

  const [open, setOpen] = useState(false);
  const [targetNumericId, setTargetNumericId] = useState<string | null>(null);
  const [fallbackPlayer, setFallbackPlayer] =
    useState<ProfilePreviewFallback | null>(null);

  const openProfilePreview = useCallback(
    (numericId: string, hint?: ProfilePreviewFallback): boolean => {
      const cleanId = numericId.trim();
      if (!cleanId) return false;
      if (!isAuthenticated) {
        onUnauthenticated?.();
        return false;
      }
      setTargetNumericId(cleanId);
      setFallbackPlayer(hint ?? null);
      setOpen(true);
      return true;
    },
    [isAuthenticated, onUnauthenticated],
  );

  const closeProfilePreview = useCallback(() => {
    setOpen(false);
  }, []);

  const handleOpenChange = useCallback((nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      setFallbackPlayer(null);
    }
  }, []);

  const isOpen = open && Boolean(targetNumericId) && isAuthenticated;

  const profilePreview = createElement(ProfilePreview, {
    open: isOpen,
    onOpenChange: handleOpenChange,
    numericId: targetNumericId,
    fallbackPlayer,
    container,
    onViewFullProfile,
  });

  return {
    openProfilePreview,
    closeProfilePreview,
    isOpen,
    targetNumericId,
    canViewProfiles: isAuthenticated,
    profilePreview,
  };
}
