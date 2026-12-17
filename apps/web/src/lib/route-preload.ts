let roomPagePreload: Promise<unknown> | null = null;
let notificationsPagePreload: Promise<unknown> | null = null;
let chatsPagePreload: Promise<unknown> | null = null;
let searchGamesDialogPreload: Promise<unknown> | null = null;
let notificationsDialogPreload: Promise<unknown> | null = null;
let profileDialogPreload: Promise<unknown> | null = null;
let dialogsPreloaded = false;

export const loadRoomPage = () => import("@/pages/RoomPage");
export const loadNotificationsPage = () => import("@/pages/NotificationsPage");
export const loadChatsPage = () => import("@/pages/ChatsPage");
export const loadInviteJoinPage = () => import("@/pages/InviteJoinPage");
export const loadResetPasswordPage = () => import("@/pages/ResetPasswordPage");
export const loadUserProfilePage = () => import("@/pages/UserProfilePage");
export const loadSearchGamesDialog = () =>
  import("@/components/SearchGamesDialog").then((m) => ({
    default: m.SearchGamesDialog,
  }));
export const loadNotificationsDialog = () =>
  import("@/components/notifications/NotificationsDialog").then((m) => ({
    default: m.NotificationsDialog,
  }));
export const loadProfileDialog = () =>
  import("@/components/profile/ProfileDialog").then((m) => ({
    default: m.ProfileDialog,
  }));
export const loadProfilePreview = () =>
  import("@/components/ProfilePreview").then((m) => ({
    default: m.ProfilePreview,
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

/** Preloads the SearchGamesDialog chunk on hover/focus or idle time. */
export function preloadSearchGamesDialog(): void {
  if (!searchGamesDialogPreload) {
    searchGamesDialogPreload = loadSearchGamesDialog().catch(() => {
      searchGamesDialogPreload = null;
    });
  }
}

/** Preloads the NotificationsDialog chunk on hover/focus or idle time. */
export function preloadNotificationsDialog(): void {
  if (!notificationsDialogPreload) {
    notificationsDialogPreload = loadNotificationsDialog().catch(() => {
      notificationsDialogPreload = null;
    });
  }
}

/** Preloads the ProfileDialog chunk on hover/focus or idle time. */
export function preloadProfileDialog(): void {
  if (!profileDialogPreload) {
    profileDialogPreload = loadProfileDialog().catch(() => {
      profileDialogPreload = null;
    });
  }
}

/** Preloads secondary shell dialogs during browser idle time. */
export function preloadShellDialogs(): void {
  if (dialogsPreloaded) return;
  dialogsPreloaded = true;
  preloadSearchGamesDialog();
  preloadNotificationsDialog();
  preloadProfileDialog();
  void loadProfilePreview().catch(() => {
    dialogsPreloaded = false;
  });
}
