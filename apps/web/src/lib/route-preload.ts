let roomPagePreload: Promise<unknown> | null = null;
let notificationsPagePreload: Promise<unknown> | null = null;
let chatsPagePreload: Promise<unknown> | null = null;
let dialogsPreloaded = false;

export const loadRoomPage = () => import("@/pages/RoomPage");
export const loadNotificationsPage = () => import("@/pages/NotificationsPage");
export const loadChatsPage = () => import("@/pages/ChatsPage");
export const loadInviteJoinPage = () => import("@/pages/InviteJoinPage");
export const loadResetPasswordPage = () => import("@/pages/ResetPasswordPage");
export const loadUserProfilePage = () => import("@/pages/UserProfilePage");
export const loadProfilePreview = () =>
  import("@/components/ProfilePreview").then((m) => ({
    default: m.ProfilePreview,
  }));
export const loadSettingsDialog = () =>
  import("@/components/SettingsDialog").then((m) => ({
    default: m.SettingsDialog,
  }));

/** Preloads the RoomPage chunk once so entering a room displays RoomJoiningLoader immediately. */
export function preloadRoomPage(): void {
  if (!roomPagePreload) {
    roomPagePreload = loadRoomPage().catch(() => {
      roomPagePreload = null;
    });
  }
}

/** Preloads the NotificationsPage chunk on hover or idle time. */
export function preloadNotificationsPage(): void {
  if (!notificationsPagePreload) {
    notificationsPagePreload = loadNotificationsPage().catch(() => {
      notificationsPagePreload = null;
    });
  }
}

/** Preloads the ChatsPage chunk on dock hover or idle time. */
export function preloadChatsPage(): void {
  if (!chatsPagePreload) {
    chatsPagePreload = loadChatsPage().catch(() => {
      chatsPagePreload = null;
    });
  }
}

/** Preloads secondary shell dialogs during browser idle time. */
export function preloadShellDialogs(): void {
  if (dialogsPreloaded) return;
  dialogsPreloaded = true;
  void loadProfilePreview().catch(() => {
    dialogsPreloaded = false;
  });
  void loadSettingsDialog().catch(() => {
    dialogsPreloaded = false;
  });
}
