import { Suspense } from "react";
import { Route, Routes } from "react-router";
import { SpectatorGame } from "@/components/rooms/SpectatorGame";
import { MatchResult } from "@/components/MatchResult";
import { authClient } from "@/lib/auth-client";
import { AppShell } from "@/components/AppShell";
import { lazyWithRetry } from "@/lib/chunk-reload";
import {
  loadChatsPage,
  loadInviteJoinPage,
  loadNotificationsPage,
  loadResetPasswordPage,
  loadRoomPage,
  loadUserProfilePage,
} from "@/lib/route-preload";
import GameLobbyPage from "@/pages/GameLobbyPage";
import GamesPage from "@/pages/GamesPage";
import HomePage from "@/pages/HomePage";
import NotFoundPage from "@/pages/NotFoundPage";
import ProfilePage from "@/pages/ProfilePage";
import { MatchedGamePage, RestoreMatch } from "@/pages/MatchedGamePage";
import { useRealtime } from "@/providers/realtime-context";
import { RealtimeProvider } from "@/providers/RealtimeProvider";

const RoomPage = lazyWithRetry(loadRoomPage);
const NotificationsPage = lazyWithRetry(loadNotificationsPage);
const ChatsPage = lazyWithRetry(loadChatsPage);
const InviteJoinPage = lazyWithRetry(loadInviteJoinPage);
const ResetPasswordPage = lazyWithRetry(loadResetPasswordPage);
const UserProfilePage = lazyWithRetry(loadUserProfilePage);

/**
 * Routes:
 *   /                      home
 *   /games                 browse games
 *   /chats                 direct messages & 24h status strip
 *   /chats/:chatId         individual direct message thread
 *   /profile               player profile workspace & sidebar menu
 *   /profile/:section      individual profile, social, stats & audio section
 *   /user/:id              public player profile view
 *   /notifs                user notifications inbox
 *   /reset-password        password reset (link from the email)
 *   /join/:token           secure encrypted invite link landing
 *   /:game                 game info, Play and Create room
 *   /:game/play            a live match with automatic matchmaking
 *   /:game/join/:token     alternative game-scoped invite link
 *   /:game/room            the room lobby & live match (state-based, room codes hidden from URL)
 */
function App() {
  return (
    <RealtimeProvider>
      <AppRoutes />
    </RealtimeProvider>
  );
}

function RouteFallback() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading page"
      className="flex min-h-dvh items-center justify-center bg-[#fff6ee]"
    >
      <div className="size-8 animate-spin rounded-full border-2 border-[#ec561a]/25 border-t-primary" />
    </div>
  );
}

function AppRoutes() {
  const { activeRoom, matchResult } = useRealtime();
  const { data: session } = authClient.useSession();
  if (matchResult && !activeRoom?.matchmade)
    return <MatchResult result={matchResult} />;
  if (activeRoom?.watchingFriend && session)
    return <SpectatorGame room={activeRoom} userId={session.user.id} />;
  if (activeRoom?.matchmade)
    return <MatchedGamePage key={activeRoom.matchId} room={activeRoom} />;
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path=":slug/play" element={<RestoreMatch />} />
        <Route element={<AppShell />}>
          <Route index element={<HomePage />} />
          <Route path="games" element={<GamesPage />} />
          <Route path="chats" element={<ChatsPage />} />
          <Route path="chats/:chatId" element={<ChatsPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="profile/:section" element={<ProfilePage />} />
          <Route path="user/:id" element={<UserProfilePage />} />
          <Route path="notifs" element={<NotificationsPage />} />
          <Route path="reset-password" element={<ResetPasswordPage />} />
          <Route path="join/:token" element={<InviteJoinPage />} />
          <Route path=":slug/join/:token" element={<InviteJoinPage />} />
          <Route path=":slug" element={<GameLobbyPage />} />
          <Route path=":slug/room" element={<RoomPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}

export default App;
