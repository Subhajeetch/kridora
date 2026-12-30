import type {
  RoomSnapshot,
  MatchmakingState,
  ErrorPayload,
  MatchEndedEvent,
  NotificationDTO,
} from "@kridora/shared";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { loadProfile } from "@/hooks/useProfile";
import { playMatchTimeout } from "@/lib/audio-settings";
import { toast } from "@/lib/toast";
import { authClient, notifySessionChanged } from "@/lib/auth-client";
import { getSocketStatus, socket, subscribeSocketStatus } from "@/lib/socket";
import {
  RealtimeContext,
  type ConnectionState,
} from "@/providers/realtime-context";

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const { data: rawSession } = authClient.useSession();
  const userId =
    rawSession &&
    typeof rawSession === "object" &&
    "user" in rawSession &&
    rawSession.user
      ? rawSession.user.id
      : null;

  const rawSocketStatus = useSyncExternalStore(
    subscribeSocketStatus,
    getSocketStatus,
    () => "idle" as const,
  );

  const connection: ConnectionState = userId ? rawSocketStatus : "idle";

  const [matchResult, setMatchResult] = useState<MatchEndedEvent | null>(null);
  const [roomState, setRoomState] = useState<RoomSnapshot | null>(null);
  const dismissResult = useCallback(() => {
    setMatchResult(null);
    setRoomState((room) =>
      room?.matchmade && room.gameStatus === "ended" ? null : room,
    );
  }, []);
  const [matchmaking, setMatchmaking] = useState<MatchmakingState | null>(null);
  const [clockOffset, setClockOffset] = useState<number>(0);
  const [notice, setNotice] = useState<string | null>(null);

  // Never carry a stale room or notice across a sign-out or account switch.
  const [roomUserId, setRoomUserId] = useState(userId);
  if (roomUserId !== userId) {
    setRoomUserId(userId);
    setRoomState(null);
    setMatchResult(null);
    setMatchmaking(null);
    setClockOffset(0);
    setNotice(null);
  }
  const activeRoom = userId ? roomState : null;

  const setActiveRoom = useCallback((room: RoomSnapshot | null) => {
    setRoomState(room);
    if (room) {
      setMatchResult(null);
      setMatchmaking(null);
      setClockOffset(room.serverTime - Date.now());
    }
  }, []);

  const dismissNotice = useCallback(() => {
    setNotice(null);
  }, []);

  useEffect(() => {
    if (!userId) {
      socket.disconnect();
      return;
    }

    function onConnect(hasRoom?: boolean) {
      // The room may have closed or the player may have been removed while away.
      if (hasRoom === false) setActiveRoom(null);
    }

    function onSearch(state: MatchmakingState | null) {
      setMatchmaking(state);
      if (state) setClockOffset(state.serverTime - Date.now());
    }

    function onSearchError(error: ErrorPayload) {
      setMatchmaking(null);
      toast.error(error.message);
      if (error.code === "MATCHMAKING_TIMEOUT") playMatchTimeout(error.message);
    }

    function onMatchEnded(event: MatchEndedEvent) {
      // Keep the mounted game and its final projection until the player exits.
      // The server has already released the seat and all room controls.
      setRoomState((room) =>
        event.reason === "completed" &&
        room?.matchmade &&
        room.gameSlug === event.gameSlug
          ? { ...room, gameStatus: "ended", status: "lobby" }
          : null,
      );
      if (event.reason !== "left") setMatchResult(event);
    }

    function onStopWatching({ message }: { message: string }) {
      setActiveRoom(null);
      if (message) toast.success(message);
    }

    // The room closes before D1 finishes granting rewards. Refresh only after the award.
    function onNotification({
      notification,
    }: {
      notification: NotificationDTO;
    }) {
      if (userId && notification.referenceType === "match")
        void loadProfile(userId, true);
    }

    function onRoomState(room: RoomSnapshot) {
      setActiveRoom(room);
    }

    function onRoomClosed(payload: { code: string }) {
      setActiveRoom(null);
      setNotice(`Room ${payload.code} was closed because everyone left.`);
    }

    function onRoomKicked(payload: { code: string }) {
      setActiveRoom(null);
      setNotice(
        payload.code
          ? `You were removed from room ${payload.code} by the host.`
          : "The host stopped your viewing session.",
      );
    }

    socket.on("connect", onConnect);
    socket.on("session_expired", notifySessionChanged);
    socket.on("spectating:ended", onStopWatching);
    socket.on("room:state", onRoomState);
    socket.on("matchmaking:state", onSearch);
    socket.on("matchmaking:error", onSearchError);
    socket.on("matchmaking:ended", onMatchEnded);
    socket.on("notification:new", onNotification);
    socket.on("room:closed", onRoomClosed);
    socket.on("room:kicked", onRoomKicked);
    socket.connect();

    return () => {
      socket.off("connect", onConnect);
      socket.off("session_expired", notifySessionChanged);
      socket.off("spectating:ended", onStopWatching);
      socket.off("room:state", onRoomState);
      socket.off("matchmaking:state", onSearch);
      socket.off("matchmaking:error", onSearchError);
      socket.off("matchmaking:ended", onMatchEnded);
      socket.off("notification:new", onNotification);
      socket.off("room:closed", onRoomClosed);
      socket.off("room:kicked", onRoomKicked);
      socket.disconnect();
    };
  }, [userId, setActiveRoom]);

  const contextValue = useMemo(
    () => ({
      socket,
      connection,
      matchResult,
      dismissResult,
      activeRoom,
      matchmaking,
      setActiveRoom,
      clockOffset,
      notice,
      dismissNotice,
    }),
    [
      connection,
      matchResult,
      dismissResult,
      activeRoom,
      matchmaking,
      setActiveRoom,
      clockOffset,
      notice,
      dismissNotice,
    ],
  );

  return (
    <RealtimeContext.Provider value={contextValue}>
      {children}
    </RealtimeContext.Provider>
  );
}
