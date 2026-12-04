import { Suspense } from "react";
import { Route, Routes } from "react-router";
import { AppShell } from "@/components/AppShell";
import { lazyWithRetry } from "@/lib/chunk-reload";
import {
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
import { RealtimeProvider } from "@/providers/RealtimeProvider";

const RoomPage = lazyWithRetry(loadRoomPage);
const NotificationsPage = lazyWithRetry(loadNotificationsPage);
const InviteJoinPage = lazyWithRetry(loadInviteJoinPage);
const ResetPasswordPage = lazyWithRetry(loadResetPasswordPage);
const UserProfilePage = lazyWithRetry(loadUserProfilePage);

/**
 * Routes:
 *   /                      home
 *   /games                 browse games
 *   /profile               player profile & sign-in
 *   /user/:id              public player profile view
 *   /notifs                user notifications inbox
 *   /reset-password        password reset (link from the email)
 *   /join/:token           secure encrypted invite link landing
 *   /:game                 a game's front door (join public / create room / join with code)
 *   /:game/join/:token     alternative game-scoped invite link
 *   /:game/room            the room lobby & live match (state-based, room codes hidden from URL)
 */
function App() {
  return (
    <RealtimeProvider>
      <Suspense fallback={null}>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<HomePage />} />
            <Route path="games" element={<GamesPage />} />
            <Route path="profile" element={<ProfilePage />} />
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
    </RealtimeProvider>
  );
}

export default App;
