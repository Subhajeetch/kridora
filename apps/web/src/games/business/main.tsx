import {
  BUSINESS_AUCTION_BONUS,
  BUSINESS_BOARD,
  BUSINESS_START_SALARY,
  computeBusinessTileRent,
  formatBusinessCash,
  formatOrdinalRank,
  getColorGroupProgress,
  getColorGroupTiles,
  isPlayerActive,
  sortBusinessStandings,
  type BusinessActionPayload,
  type BusinessColorGroup,
  type BusinessEventNotice,
  type BusinessPlayer,
  type BusinessState,
  type BusinessUpdateSettingsPayload,
} from "@kridora/shared";
import confetti from "canvas-confetti";
import {
  ArrowLeft,
  ArrowUp,
  Crown,
  MoreVertical,
  Trophy,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useInGameRoom, useRoomChat } from "@/games/hooks";
import { request, socket } from "@/lib/socket";
import { useGameAudio } from "../in-game-context";
import type { GameComponentProps } from "../types";
import { businessAudio } from "./audio";
import styles from "./business.module.css";
import { SpecialTileArtwork } from "./components/BoardArtwork";
import {
  BoardTokenLayer,
  type TokenHopState,
} from "./components/BoardTokenLayer";
import { BusinessChatBar } from "./components/BusinessChatBar";
import {
  CenterBoardConsole,
  type AuctionPickMode,
} from "./components/CenterBoardConsole";
import {
  CenterWebGLDice,
  type CenterDiceRollTrigger,
} from "./components/CenterWebGLDice";
import {
  TileBuyPopup,
  type CashPopupEvent,
  type TileBuyEffect,
} from "./components/CoinPopup";
import { JailTrapPopup, type JailTrapEffect } from "./components/JailTrapPopup";
import { PlayerSeatCard } from "./components/PlayerSeatCard";
import { TilePriceTag } from "./components/TilePriceTag";
import { isSafeAvatarUrl } from "./utils";

function getGridCoords(index: number): { gridRow: number; gridColumn: number } {
  if (index === 0) return { gridRow: 8, gridColumn: 1 };
  if (index >= 1 && index <= 6) return { gridRow: 8 - index, gridColumn: 1 };
  if (index === 7) return { gridRow: 1, gridColumn: 1 };
  if (index >= 8 && index <= 13) return { gridRow: 1, gridColumn: index - 6 };
  if (index === 14) return { gridRow: 1, gridColumn: 8 };
  if (index >= 15 && index <= 20) return { gridRow: index - 13, gridColumn: 8 };
  if (index === 21) return { gridRow: 8, gridColumn: 8 };
  return { gridRow: 8, gridColumn: 29 - index };
}

function arrangeSeats(players: readonly BusinessPlayer[], userId: string) {
  const mePlayer =
    players.find((p) => p.userId === userId) ?? players[0] ?? null;
  const opponents = players.filter((p) => p.userId !== mePlayer?.userId);

  if (opponents.length <= 1) {
    return {
      topLeft: null as BusinessPlayer | null,
      topRight: null as BusinessPlayer | null,
      bottomLeft: opponents[0] ?? null,
      bottomRight: mePlayer,
    };
  }
  if (opponents.length === 2) {
    return {
      topLeft: opponents[1] ?? null,
      topRight: null as BusinessPlayer | null,
      bottomLeft: opponents[0] ?? null,
      bottomRight: mePlayer,
    };
  }
  return {
    topLeft: opponents[1] ?? null,
    topRight: opponents[2] ?? null,
    bottomLeft: opponents[0] ?? null,
    bottomRight: mePlayer,
  };
}

function isSameBusinessState(a: BusinessState, b: BusinessState): boolean {
  if (
    a.phase !== b.phase ||
    a.turnSubPhase !== b.turnSubPhase ||
    a.hostUserId !== b.hostUserId ||
    a.turnIndex !== b.turnIndex ||
    a.turnNumber !== b.turnNumber ||
    a.consecutiveSixes !== b.consecutiveSixes ||
    a.bonusRollPending !== b.bonusRollPending ||
    a.winnerUserId !== b.winnerUserId ||
    a.statusMessage !== b.statusMessage ||
    a.settings.targetNetWorth !== b.settings.targetNetWorth ||
    a.settings.startingCash !== b.settings.startingCash ||
    a.lastRoll?.rollId !== b.lastRoll?.rollId ||
    a.lastTransaction?.timestamp !== b.lastTransaction?.timestamp ||
    a.latestFinisher?.eventId !== b.latestFinisher?.eventId ||
    a.turnNotices.length !== b.turnNotices.length ||
    (a.turnNotices[a.turnNotices.length - 1]?.id ?? null) !==
      (b.turnNotices[b.turnNotices.length - 1]?.id ?? null)
  ) {
    return false;
  }

  if (
    (a.pendingDebt?.creditorId ?? null) !==
      (b.pendingDebt?.creditorId ?? null) ||
    (a.pendingDebt?.amount ?? null) !== (b.pendingDebt?.amount ?? null) ||
    (a.pendingDebt?.reason ?? null) !== (b.pendingDebt?.reason ?? null)
  ) {
    return false;
  }

  if (Boolean(a.auctionTrade) !== Boolean(b.auctionTrade)) return false;
  if (a.auctionTrade && b.auctionTrade) {
    if (
      a.auctionTrade.hostUserId !== b.auctionTrade.hostUserId ||
      a.auctionTrade.hostTileIndex !== b.auctionTrade.hostTileIndex ||
      a.auctionTrade.offers.length !== b.auctionTrade.offers.length ||
      a.auctionTrade.declinedUserIds.length !==
        b.auctionTrade.declinedUserIds.length
    ) {
      return false;
    }
    for (let i = 0; i < a.auctionTrade.offers.length; i++) {
      const ao = a.auctionTrade.offers[i]!;
      const bo = b.auctionTrade.offers[i]!;
      if (
        ao.offerId !== bo.offerId ||
        ao.offeredTileIndex !== bo.offeredTileIndex
      ) {
        return false;
      }
    }
    for (let i = 0; i < a.auctionTrade.declinedUserIds.length; i++) {
      if (
        a.auctionTrade.declinedUserIds[i] !== b.auctionTrade.declinedUserIds[i]
      ) {
        return false;
      }
    }
  }

  if (a.players.length !== b.players.length) return false;
  for (let i = 0; i < a.players.length; i++) {
    const ap = a.players[i]!;
    const bp = b.players[i]!;
    if (
      ap.userId !== bp.userId ||
      ap.username !== bp.username ||
      ap.avatarUrl !== bp.avatarUrl ||
      ap.color !== bp.color ||
      ap.cash !== bp.cash ||
      ap.netWorth !== bp.netWorth ||
      ap.position !== bp.position ||
      ap.inJail !== bp.inJail ||
      ap.jailTurns !== bp.jailTurns ||
      ap.isBankrupt !== bp.isBankrupt ||
      ap.finishRank !== bp.finishRank ||
      ap.isConnected !== bp.isConnected
    ) {
      return false;
    }
  }

  for (const tile of BUSINESS_BOARD) {
    const ap = a.properties[tile.index];
    const bp = b.properties[tile.index];
    if (ap?.ownerId !== bp?.ownerId || ap?.level !== bp?.level) {
      return false;
    }
  }

  return true;
}

const GAME_OVER_MODAL_DELAY_MS = 1200;

export default function BusinessGame({ userId }: GameComponentProps) {
  const { onBackToRoom, onLeaveRoom, isLeaving, roomCode } = useInGameRoom();
  const { isMuted, toggleMute } = useGameAudio();

  const [state, setState] = useState<BusinessState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedTileIndex, setSelectedTileIndex] = useState<number | null>(
    null,
  );
  const [upgradeModalTileIndex, setUpgradeModalTileIndex] = useState<
    number | null
  >(null);
  const [auctionPickMode, setAuctionPickMode] = useState<AuctionPickMode>(null);

  // Smooth animation states
  const [visualPositions, setVisualPositions] = useState<
    Record<string, number>
  >({});
  const [hoppingState, setHoppingState] = useState<TokenHopState | null>(null);
  const [diceTrigger, setDiceTrigger] = useState<CenterDiceRollTrigger | null>(
    null,
  );
  const [isAnimatingTurn, setIsAnimatingTurn] = useState(false);
  const [animatingRollerId, setAnimatingRollerId] = useState<string | null>(
    null,
  );
  const [showGameOverModal, setShowGameOverModal] = useState(false);
  const [activeNotice, setActiveNotice] = useState<BusinessEventNotice | null>(
    null,
  );
  const [cashPopupsByPlayer, setCashPopupsByPlayer] = useState<
    Record<string, CashPopupEvent[]>
  >({});
  const [tileBuyEffects, setTileBuyEffects] = useState<
    Record<number, TileBuyEffect>
  >({});
  const [jailEffects, setJailEffects] = useState<
    Record<number, JailTrapEffect>
  >({});
  const [setCompleteEffects, setSetCompleteEffects] = useState<
    Record<number, number>
  >({});

  /** Latest authoritative snapshot from server (kept separate from rendered display `state` during roll hops). */
  const serverStateRef = useRef<BusinessState | null>(null);
  const effectSeqRef = useRef(0);
  const lastRollIdRef = useRef<string | null>(null);
  const lastNoticeIdRef = useRef<string | null>(null);
  const lastFinisherEventIdRef = useRef<string | null>(null);
  const lastTxTimestampRef = useRef<number | null>(null);
  const isAnimatingTurnRef = useRef(false);
  const isMutedRef = useRef(isMuted);
  const animTimeoutsRef = useRef<number[]>([]);
  const noticeTimeoutsRef = useRef<number[]>([]);
  const effectTimeoutsRef = useRef<number[]>([]);
  const gameOverTimerRef = useRef<number | null>(null);
  const celebratedGameOverRef = useRef(false);

  // Unified ephemeral room chat shared with RoomPage and all games
  const handleIncomingChat = useCallback(
    (msg: { userId: string }) => {
      if (msg.userId !== userId) {
        businessAudio.playChatPop(isMutedRef.current);
      }
    },
    [userId],
  );
  const roomChat = useRoomChat({
    roomCode,
    popupDurationMs: 1000,
    onMessage: handleIncomingChat,
  });

  const playerColors = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of state?.players ?? []) {
      map[p.userId] = p.color;
    }
    return map;
  }, [state?.players]);

  useEffect(() => {
    businessAudio.preload();
    const unlockAudio = () => businessAudio.unlock();
    window.addEventListener("pointerdown", unlockAudio, { passive: true });
    window.addEventListener("keydown", unlockAudio);
    return () => {
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
    };
  }, []);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  const clearEffectTimers = useCallback(() => {
    for (const id of effectTimeoutsRef.current) {
      window.clearTimeout(id);
    }
    effectTimeoutsRef.current = [];
  }, []);

  const scheduleEffectTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      effectTimeoutsRef.current = effectTimeoutsRef.current.filter(
        (t) => t !== id,
      );
      fn();
    }, ms);
    effectTimeoutsRef.current.push(id);
  }, []);

  const nextEffectId = useCallback((prefix: string): string => {
    effectSeqRef.current += 1;
    return `${prefix}_${effectSeqRef.current}`;
  }, []);

  const pushCashPopup = useCallback(
    (playerId: string, amount: number) => {
      if (amount <= 0) return;
      const id = nextEffectId("cash");
      setCashPopupsByPlayer((prev) => ({
        ...prev,
        [playerId]: [...(prev[playerId] ?? []), { id, amount }],
      }));
      scheduleEffectTimeout(() => {
        setCashPopupsByPlayer((prev) => {
          const list = prev[playerId];
          if (!list) return prev;
          const filtered = list.filter((item) => item.id !== id);
          if (filtered.length === 0) {
            const copy = { ...prev };
            delete copy[playerId];
            return copy;
          }
          return { ...prev, [playerId]: filtered };
        });
      }, 1650);
    },
    [nextEffectId, scheduleEffectTimeout],
  );

  const pushTileBuyEffect = useCallback(
    (
      tileIndex: number,
      buyer: BusinessPlayer,
      cost: number,
      options?: { level?: number; variant?: TileBuyEffect["variant"] },
    ) => {
      const id = nextEffectId("buy");
      const effect: TileBuyEffect = {
        id,
        tileIndex,
        buyerName: buyer.username,
        buyerColor: buyer.color,
        avatarUrl: buyer.avatarUrl,
        cost,
        ...(options?.level !== undefined ? { level: options.level } : {}),
        ...(options?.variant !== undefined ? { variant: options.variant } : {}),
      };
      setJailEffects((prev) => {
        if (!(tileIndex in prev)) return prev;
        const copy = { ...prev };
        delete copy[tileIndex];
        return copy;
      });
      setTileBuyEffects((prev) => ({ ...prev, [tileIndex]: effect }));
      scheduleEffectTimeout(() => {
        setTileBuyEffects((prev) => {
          if (prev[tileIndex]?.id !== id) return prev;
          const copy = { ...prev };
          delete copy[tileIndex];
          return copy;
        });
      }, 1550);
    },
    [nextEffectId, scheduleEffectTimeout],
  );

  const pushJailEffect = useCallback(
    (player: BusinessPlayer, tileIndex = 14) => {
      const id = nextEffectId("jail");
      const effect: JailTrapEffect = {
        id,
        tileIndex,
        playerName: player.username,
        playerColor: player.color,
        avatarUrl: player.avatarUrl,
        jailTurns: Math.max(1, player.jailTurns),
      };
      setTileBuyEffects((prev) => {
        if (!(tileIndex in prev)) return prev;
        const copy = { ...prev };
        delete copy[tileIndex];
        return copy;
      });
      setJailEffects((prev) => ({ ...prev, [tileIndex]: effect }));
      scheduleEffectTimeout(() => {
        setJailEffects((prev) => {
          if (prev[tileIndex]?.id !== id) return prev;
          const copy = { ...prev };
          delete copy[tileIndex];
          return copy;
        });
      }, 2650);
    },
    [nextEffectId, scheduleEffectTimeout],
  );

  const triggerSetComplete = useCallback(
    (group: BusinessColorGroup, delayMs = 0) => {
      const tileIndices = getColorGroupTiles(group).map((t) => t.index);
      if (tileIndices.length === 0) return;

      const fire = () => {
        effectSeqRef.current += 1;
        const seq = effectSeqRef.current;
        setSetCompleteEffects((prev) => {
          const updated = { ...prev };
          for (const idx of tileIndices) {
            updated[idx] = seq;
          }
          return updated;
        });
        scheduleEffectTimeout(() => {
          setSetCompleteEffects((prev) => {
            let changed = false;
            const updated = { ...prev };
            for (const idx of tileIndices) {
              if (updated[idx] === seq) {
                delete updated[idx];
                changed = true;
              }
            }
            return changed ? updated : prev;
          });
        }, 1050);
      };

      if (delayMs > 0) {
        scheduleEffectTimeout(fire, delayMs);
      } else {
        fire();
      }
    },
    [scheduleEffectTimeout],
  );

  const clearNoticeTimers = useCallback(() => {
    for (const id of noticeTimeoutsRef.current) {
      window.clearTimeout(id);
    }
    noticeTimeoutsRef.current = [];
  }, []);

  const clearTurnAnimationTimers = useCallback(() => {
    for (const id of animTimeoutsRef.current) {
      window.clearTimeout(id);
    }
    animTimeoutsRef.current = [];
  }, []);

  const clearGameOverTimer = useCallback(() => {
    if (gameOverTimerRef.current !== null) {
      window.clearTimeout(gameOverTimerRef.current);
      gameOverTimerRef.current = null;
    }
  }, []);

  const scheduleGameOverModal = useCallback((delayMs: number) => {
    if (delayMs <= 0) {
      if (gameOverTimerRef.current !== null) {
        window.clearTimeout(gameOverTimerRef.current);
        gameOverTimerRef.current = null;
      }
      setShowGameOverModal(true);
      return;
    }
    if (gameOverTimerRef.current !== null) return;
    gameOverTimerRef.current = window.setTimeout(() => {
      gameOverTimerRef.current = null;
      setShowGameOverModal(true);
    }, delayMs);
  }, []);

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      animTimeoutsRef.current = animTimeoutsRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    animTimeoutsRef.current.push(id);
  }, []);

  const triggerCelebration = useCallback((big: boolean) => {
    businessAudio.playWin(isMutedRef.current);
    void confetti({
      particleCount: big ? 105 : 70,
      spread: big ? 80 : 62,
      origin: { y: 0.58 },
    });
  }, []);

  const playNoticeSequence = useCallback(
    (notices: readonly BusinessEventNotice[]) => {
      if (notices.length === 0) return;
      const newestId = notices[notices.length - 1]?.id ?? null;
      if (!newestId || newestId === lastNoticeIdRef.current) return;
      lastNoticeIdRef.current = newestId;

      clearNoticeTimers();
      notices.forEach((notice, idx) => {
        const id = window.setTimeout(() => {
          setActiveNotice(notice);
        }, idx * 1450);
        noticeTimeoutsRef.current.push(id);
      });
    },
    [clearNoticeTimers],
  );

  const checkCelebrations = useCallback(
    (next: BusinessState) => {
      const fin = next.latestFinisher;
      const hasNewFinisher = Boolean(
        fin && fin.eventId !== lastFinisherEventIdRef.current,
      );

      if (hasNewFinisher && fin) {
        lastFinisherEventIdRef.current = fin.eventId;
        if (next.phase === "game_over") {
          celebratedGameOverRef.current = true;
        }
        triggerCelebration(next.phase === "game_over" || fin.rank === 1);
        return;
      }

      if (next.phase === "game_over" && !celebratedGameOverRef.current) {
        celebratedGameOverRef.current = true;
        triggerCelebration(true);
      }
    },
    [triggerCelebration],
  );

  const applyIncomingState = useCallback(
    (next: BusinessState, isInitialFetch: boolean) => {
      const prev = serverStateRef.current;
      // Ignore duplicate deliveries (e.g. RPC ack arriving right after WS broadcast for the same roll/action)
      if (!isInitialFetch && prev && isSameBusinessState(prev, next)) {
        return;
      }
      serverStateRef.current = next;

      if (next.phase === "setup") {
        clearTurnAnimationTimers();
        clearNoticeTimers();
        clearEffectTimers();
        clearGameOverTimer();
        lastRollIdRef.current = null;
        lastNoticeIdRef.current = null;
        lastFinisherEventIdRef.current = null;
        lastTxTimestampRef.current = null;
        isAnimatingTurnRef.current = false;
        celebratedGameOverRef.current = false;
        setState(next);
        setShowGameOverModal(false);
        setVisualPositions({});
        setHoppingState(null);
        setDiceTrigger(null);
        setIsAnimatingTurn(false);
        setAnimatingRollerId(null);
        setActiveNotice(null);
        setAuctionPickMode(null);
        setUpgradeModalTileIndex(null);
        setCashPopupsByPlayer({});
        setTileBuyEffects({});
        setJailEffects({});
        setSetCompleteEffects({});
        return;
      }

      const roll = next.lastRoll;

      if (isInitialFetch) {
        if (roll) lastRollIdRef.current = roll.rollId;
        if (next.latestFinisher) {
          lastFinisherEventIdRef.current = next.latestFinisher.eventId;
        }
        if (next.lastTransaction) {
          lastTxTimestampRef.current = next.lastTransaction.timestamp;
        }
        if (next.phase === "game_over") {
          celebratedGameOverRef.current = true;
          scheduleGameOverModal(0);
        } else {
          clearGameOverTimer();
          setShowGameOverModal(false);
        }
        const lastN = next.turnNotices[next.turnNotices.length - 1] ?? null;
        if (lastN) {
          lastNoticeIdRef.current = lastN.id;
          setActiveNotice(lastN);
        }
        const snapped: Record<string, number> = {};
        for (const p of next.players) {
          snapped[p.userId] = p.position;
        }
        setVisualPositions(snapped);
        setState(next);
        return;
      }

      // Non-roll update (buy, upgrade, sell, bail, auction, pay-debt, disconnect, etc.)
      if (!roll || roll.rollId === lastRollIdRef.current) {
        // Hold visual updates while a token hop is in flight; finishTurnAnimation commits serverStateRef atomically.
        if (isAnimatingTurnRef.current) {
          return;
        }

        setState(next);
        setVisualPositions((curr) => {
          let changed = false;
          const updated = { ...curr };
          for (const p of next.players) {
            if (updated[p.userId] === undefined) {
              updated[p.userId] = p.position;
              changed = true;
            }
          }
          return changed ? updated : curr;
        });

        // Diff previous vs next properties for authoritative buy, sell, upgrade, and set-complete effects
        if (prev && prev.phase === "playing") {
          const boughtTiles: {
            tileIndex: number;
            buyer: BusinessPlayer;
            cost: number;
          }[] = [];
          const upgradedTiles: {
            tileIndex: number;
            owner: BusinessPlayer;
            cost: number;
            level: number;
          }[] = [];
          const soldByPlayers = new Set<string>();
          const completedGroups = new Set<BusinessColorGroup>();

          for (const tile of BUSINESS_BOARD) {
            const prevProp = prev.properties[tile.index];
            const nextProp = next.properties[tile.index];
            if (!prevProp || !nextProp) continue;

            if (prevProp.ownerId === null && nextProp.ownerId !== null) {
              const buyer = next.players.find(
                (p) => p.userId === nextProp.ownerId,
              );
              if (buyer) {
                boughtTiles.push({
                  tileIndex: tile.index,
                  buyer,
                  cost: tile.cost ?? 0,
                });
              }
            } else if (prevProp.ownerId !== null && nextProp.ownerId === null) {
              soldByPlayers.add(prevProp.ownerId);
            } else if (
              prevProp.ownerId !== null &&
              prevProp.ownerId === nextProp.ownerId &&
              nextProp.level > prevProp.level
            ) {
              const owner = next.players.find(
                (p) => p.userId === nextProp.ownerId,
              );
              if (owner) {
                upgradedTiles.push({
                  tileIndex: tile.index,
                  owner,
                  cost: tile.upgradeCost ?? 0,
                  level: nextProp.level,
                });
              }
            }

            // Detect newly completed color groups (works for both buys AND auction swaps, cities AND slate set!)
            if (
              tile.colorGroup &&
              nextProp.ownerId !== null &&
              prevProp.ownerId !== nextProp.ownerId
            ) {
              const beforeProgress = getColorGroupProgress(
                prev.properties,
                tile.colorGroup,
                nextProp.ownerId,
              );
              const afterProgress = getColorGroupProgress(
                next.properties,
                tile.colorGroup,
                nextProp.ownerId,
              );
              if (!beforeProgress.hasMonopoly && afterProgress.hasMonopoly) {
                completedGroups.add(tile.colorGroup);
              }
            }
          }

          let playedCashSound = false;
          const isAuctionResolution =
            prev.turnSubPhase === "auction_trade" &&
            Boolean(prev.auctionTrade) &&
            next.turnSubPhase !== "auction_trade" &&
            next.auctionTrade === null;

          if (boughtTiles.length > 0) {
            for (const buy of boughtTiles) {
              pushTileBuyEffect(buy.tileIndex, buy.buyer, buy.cost);
            }
            businessAudio.playCashGain(isMutedRef.current);
            playedCashSound = true;
          }

          if (!isAuctionResolution && soldByPlayers.size > 0) {
            for (const sellerId of soldByPlayers) {
              const prevSeller = prev.players.find(
                (p) => p.userId === sellerId,
              );
              const nextSeller = next.players.find(
                (p) => p.userId === sellerId,
              );
              if (
                prevSeller &&
                nextSeller &&
                isPlayerActive(nextSeller) &&
                nextSeller.cash > prevSeller.cash
              ) {
                pushCashPopup(sellerId, nextSeller.cash - prevSeller.cash);
                if (!playedCashSound) {
                  businessAudio.playCashGain(isMutedRef.current);
                  playedCashSound = true;
                }
              }
            }
          }

          // Detect closed Auction -> play the auction gavel sound; if a trade completed, also show +$100 coin popup & money sound
          if (isAuctionResolution) {
            businessAudio.playAuction(isMutedRef.current);
            const traderIds = new Set<string>();
            for (const tile of BUSINESS_BOARD) {
              const prevProp = prev.properties[tile.index];
              const nextProp = next.properties[tile.index];
              if (
                prevProp &&
                nextProp &&
                prevProp.ownerId !== null &&
                nextProp.ownerId !== null &&
                prevProp.ownerId !== nextProp.ownerId
              ) {
                traderIds.add(prevProp.ownerId);
                traderIds.add(nextProp.ownerId);
              }
            }

            // Fallback if both traders hit Target Net Worth on the bonus and released all deeds
            if (traderIds.size === 0) {
              const dualFinishers = next.players.filter((np) => {
                const pp = prev.players.find((p) => p.userId === np.userId);
                return (
                  pp &&
                  pp.finishRank === null &&
                  np.finishRank !== null &&
                  np.cash - pp.cash === BUSINESS_AUCTION_BONUS
                );
              });
              if (dualFinishers.length >= 2) {
                for (const fin of dualFinishers) {
                  traderIds.add(fin.userId);
                }
              }
            }

            if (traderIds.size > 0) {
              let showedTraderBonus = false;
              for (const traderId of traderIds) {
                const prevTrader = prev.players.find(
                  (p) => p.userId === traderId,
                );
                const nextTrader = next.players.find(
                  (p) => p.userId === traderId,
                );
                const bonus =
                  prevTrader && nextTrader
                    ? nextTrader.cash - prevTrader.cash
                    : 0;
                if (bonus > 0) {
                  pushCashPopup(traderId, bonus);
                  showedTraderBonus = true;
                }
              }
              if (showedTraderBonus && !playedCashSound) {
                businessAudio.playCashGain(isMutedRef.current);
                playedCashSound = true;
              }
            }
          }

          // Detect creditor payout from pay-debt resolution
          if (
            next.lastTransaction &&
            next.lastTransaction.timestamp !== lastTxTimestampRef.current
          ) {
            lastTxTimestampRef.current = next.lastTransaction.timestamp;
            pushCashPopup(
              next.lastTransaction.payeeId,
              next.lastTransaction.amount,
            );
            if (!playedCashSound) {
              businessAudio.playCashGain(isMutedRef.current);
              playedCashSound = true;
            }
          }

          if (upgradedTiles.length > 0) {
            for (const upg of upgradedTiles) {
              pushTileBuyEffect(upg.tileIndex, upg.owner, upg.cost, {
                level: upg.level,
                variant: "upgrade",
              });
            }
            if (!playedCashSound) {
              businessAudio.playUpgrade(isMutedRef.current);
              playedCashSound = true;
            }
          }

          // Jail choice resolution: play jail door sound ONLY when staying 3 rounds,
          // or show PFP + coin burst on the Jail tile with money sound when paying bail!
          if (
            prev.turnSubPhase === "jail_choice" &&
            next.turnSubPhase !== "jail_choice"
          ) {
            const prevJailedPlayer = prev.players[prev.turnIndex];
            const nextJailedPlayer = prevJailedPlayer
              ? next.players.find((p) => p.userId === prevJailedPlayer.userId)
              : null;

            if (
              prevJailedPlayer &&
              nextJailedPlayer &&
              isPlayerActive(nextJailedPlayer)
            ) {
              if (
                !nextJailedPlayer.inJail &&
                nextJailedPlayer.cash < prevJailedPlayer.cash
              ) {
                const bailPaid = prevJailedPlayer.cash - nextJailedPlayer.cash;
                pushTileBuyEffect(14, nextJailedPlayer, bailPaid, {
                  variant: "bail",
                });
                if (!playedCashSound) {
                  businessAudio.playCashGain(isMutedRef.current);
                }
              } else if (nextJailedPlayer.inJail) {
                pushJailEffect(nextJailedPlayer, 14);
                businessAudio.playJail(isMutedRef.current);
              }
            }
          }

          if (completedGroups.size > 0) {
            // Slight stagger after a buy stamp so the player reads BUY -> SET POP & SHAKE!
            const delayMs = boughtTiles.length > 0 ? 260 : 80;
            for (const group of completedGroups) {
              triggerSetComplete(group, delayMs);
            }
          }
        }

        if (next.phase === "game_over") {
          scheduleGameOverModal(GAME_OVER_MODAL_DELAY_MS);
        }
        checkCelebrations(next);
        playNoticeSequence(next.turnNotices);
        return;
      }

      // NEW ROLL DETECTED -> Hold displayState at pre-roll snapshot until dice + step-by-step hops finish!
      const animationBaseline = prev;
      if (isAnimatingTurnRef.current && prev) {
        // Flush any interrupted prior turn state cleanly before starting the new roll animation
        setState(prev);
      }

      lastRollIdRef.current = roll.rollId;
      clearTurnAnimationTimers();
      clearNoticeTimers();
      setSelectedTileIndex(null);
      setUpgradeModalTileIndex(null);
      setAuctionPickMode(null);
      setActiveNotice(null);

      // Keep displayState frozen at pre-roll baseline (cash, netWorth, finishRank, inJail, turnIndex, and game_over all wait for landing)
      if (!animationBaseline) {
        setState(next);
      }

      const prevRollerCash =
        animationBaseline?.players.find((p) => p.userId === roll.rollerId)
          ?.cash ?? null;
      const pendingTx = next.lastTransaction;
      const isNewTx = Boolean(
        pendingTx && pendingTx.timestamp !== lastTxTimestampRef.current,
      );
      if (isNewTx && pendingTx) {
        lastTxTimestampRef.current = pendingTx.timestamp;
      }

      setVisualPositions(() => {
        const synced: Record<string, number> = {};
        for (const p of next.players) {
          synced[p.userId] =
            p.userId === roll.rollerId ? roll.fromTile : p.position;
        }
        return synced;
      });

      const roller = next.players.find((p) => p.userId === roll.rollerId);
      const seats = arrangeSeats(next.players, userId);
      const fromSide: "left" | "right" =
        seats.bottomRight?.userId === roll.rollerId ||
        seats.topRight?.userId === roll.rollerId
          ? "right"
          : "left";

      isAnimatingTurnRef.current = true;
      setIsAnimatingTurn(true);
      setAnimatingRollerId(roll.rollerId);
      setHoppingState(null);
      setDiceTrigger({
        rollId: roll.rollId,
        value: roll.value,
        fromSide,
        rollerName:
          roll.rollerId === userId ? "You" : (roller?.username ?? "Player"),
        rollerColor: roller?.color ?? "#1885f2",
        isBonus: roll.isBonusRoll,
        sentToJail: roll.sentToJail,
      });
      businessAudio.playDieRoll(isMutedRef.current);

      const finishTurnAnimation = () => {
        const committed = serverStateRef.current ?? next;
        isAnimatingTurnRef.current = false;
        setHoppingState(null);
        setIsAnimatingTurn(false);
        setAnimatingRollerId(null);

        if (committed.phase === "setup") {
          return;
        }

        // Snap tokens & atomically commit cash, netWorth, rank, jail, turn indicator, and phase!
        const snapped: Record<string, number> = {};
        for (const p of committed.players) {
          snapped[p.userId] = p.position;
        }
        setVisualPositions(snapped);
        setState(committed);

        if (committed.phase === "game_over") {
          scheduleGameOverModal(GAME_OVER_MODAL_DELAY_MS);
        }

        checkCelebrations(committed);
        playNoticeSequence(committed.turnNotices);

        // Skip stale landing effects if another roll superseded this one
        if (committed.lastRoll?.rollId !== roll.rollId) {
          return;
        }

        const landedTile = BUSINESS_BOARD[roll.toTile];
        const rollerBankDelta =
          roller && prevRollerCash !== null && !roller.isBankrupt
            ? roller.cash -
              prevRollerCash -
              (roll.passedStart ? BUSINESS_START_SALARY : 0)
            : 0;

        if (isNewTx && pendingTx) {
          pushCashPopup(pendingTx.payeeId, pendingTx.amount);
          businessAudio.playCashGain(isMutedRef.current);
        } else if (roll.sentToJail || landedTile?.type === "jail") {
          // Wait for the player's Stay (3r) vs Pay Bail decision when jail_choice opens;
          // play jail door animation + sound immediately only if they lacked cash and were jailed automatically.
          if (next.turnSubPhase !== "jail_choice") {
            if (roller && isPlayerActive(roller)) {
              pushJailEffect(roller, roll.toTile);
            }
            businessAudio.playJail(isMutedRef.current);
          }
        } else if (landedTile?.type === "chance") {
          if (rollerBankDelta > 0) {
            pushCashPopup(roll.rollerId, rollerBankDelta);
            businessAudio.playCashGain(isMutedRef.current);
          } else {
            businessAudio.playMystery(isMutedRef.current);
          }
        } else if (landedTile?.type === "auction_tax") {
          if (next.turnSubPhase === "auction_trade") {
            businessAudio.playAuction(isMutedRef.current);
          } else if (rollerBankDelta > 0) {
            pushCashPopup(roll.rollerId, rollerBankDelta);
            businessAudio.playCashGain(isMutedRef.current);
          } else {
            businessAudio.playTrade(isMutedRef.current);
          }
        }
      };

      const HOP_MS = 265;
      const JAIL_LEAP_MS = 620;

      // Begin smooth parabolic hopping right as die finishes its readable hold; clear roll pill so START notice has space
      scheduleTimeout(() => {
        setDiceTrigger((curr) => (curr?.rollId === roll.rollId ? null : curr));

        if (roll.fromTile === roll.toTile) {
          scheduleTimeout(finishTurnAnimation, 260);
          return;
        }

        // High sweeping parabolic arc straight across the board on 3×6 Jail penalty
        if (roll.sentToJail) {
          setVisualPositions((prevPos) => ({
            ...prevPos,
            [roll.rollerId]: roll.toTile,
          }));
          setHoppingState({
            playerId: roll.rollerId,
            stepSeq: 1,
            fromTile: roll.fromTile,
            toTile: roll.toTile,
            durationMs: JAIL_LEAP_MS,
            isJailLeap: true,
          });
          scheduleTimeout(
            () => {
              businessAudio.playHop(isMutedRef.current, 0);
            },
            Math.round(JAIL_LEAP_MS * 0.82),
          );
          scheduleTimeout(finishTurnAnimation, JAIL_LEAP_MS + 140);
          return;
        }

        const path: number[] = [];
        let curr = roll.fromTile;
        while (curr !== roll.toTile) {
          curr = (curr + 1) % BUSINESS_BOARD.length;
          path.push(curr);
        }

        const runStep = (idx: number) => {
          const tileIdx = path[idx];
          if (tileIdx === undefined) {
            scheduleTimeout(finishTurnAnimation, 180);
            return;
          }
          const stepFromTile = idx === 0 ? roll.fromTile : path[idx - 1]!;

          setVisualPositions((prevPos) => ({
            ...prevPos,
            [roll.rollerId]: tileIdx,
          }));
          setHoppingState({
            playerId: roll.rollerId,
            stepSeq: idx + 1,
            fromTile: stepFromTile,
            toTile: tileIdx,
            durationMs: HOP_MS,
            isJailLeap: false,
          });

          const isLastStep = idx === path.length - 1;

          // Passing or landing on START: stop there, coin popup + "$200" + ka-ching sound, then continue!
          if (tileIdx === 0) {
            scheduleTimeout(
              () => {
                businessAudio.playStartSalary(isMutedRef.current);
                pushCashPopup(roll.rollerId, BUSINESS_START_SALARY);
                // Update only the roller's cash & net worth right as they hit START (other outcomes still wait for final landing)
                setState((currState) => {
                  if (!currState || currState.phase !== "playing") {
                    return currState;
                  }
                  return {
                    ...currState,
                    players: currState.players.map((p) =>
                      p.userId === roll.rollerId
                        ? {
                            ...p,
                            cash: p.cash + BUSINESS_START_SALARY,
                            netWorth: p.netWorth + BUSINESS_START_SALARY,
                          }
                        : p,
                    ),
                  };
                });
                setActiveNotice({
                  id: `start_${roll.rollId}`,
                  text: `${roller?.username ?? "Player"} got $${BUSINESS_START_SALARY}`,
                  template: `{actor} got $${BUSINESS_START_SALARY}`,
                  actorId: roll.rollerId,
                  tone: "cash",
                  playerColor: roller?.color,
                  timestamp: Date.now(),
                });
              },
              Math.round(HOP_MS * 0.8),
            );

            if (isLastStep) {
              scheduleTimeout(finishTurnAnimation, HOP_MS + 620);
            } else {
              // Pause smoothly on START so players enjoy the $200 popup before remaining hops
              scheduleTimeout(() => runStep(idx + 1), HOP_MS + 880);
            }
            return;
          }

          scheduleTimeout(
            () => {
              businessAudio.playHop(isMutedRef.current, idx);
            },
            Math.round(HOP_MS * 0.82),
          );

          if (isLastStep) {
            scheduleTimeout(finishTurnAnimation, HOP_MS + 140);
          } else {
            scheduleTimeout(() => runStep(idx + 1), HOP_MS + 15);
          }
        };

        runStep(0);
      }, 1150);
    },
    [
      checkCelebrations,
      clearEffectTimers,
      clearGameOverTimer,
      clearNoticeTimers,
      clearTurnAnimationTimers,
      playNoticeSequence,
      pushCashPopup,
      pushJailEffect,
      pushTileBuyEffect,
      scheduleGameOverModal,
      scheduleTimeout,
      triggerSetComplete,
      userId,
    ],
  );

  useEffect(() => {
    const onState = (next: BusinessState) => applyIncomingState(next, false);
    const onReconnect = () => {
      void request("business:get-state", {})
        .then((fresh) => applyIncomingState(fresh, false))
        .catch(() => undefined);
    };

    void request("business:get-state", {})
      .then((initial) => applyIncomingState(initial, true))
      .catch(() => undefined);

    socket.on("business:state", onState);
    socket.on("connect", onReconnect);

    return () => {
      socket.off("business:state", onState);
      socket.off("connect", onReconnect);
      isAnimatingTurnRef.current = false;
      clearTurnAnimationTimers();
      clearNoticeTimers();
      clearEffectTimers();
      clearGameOverTimer();
    };
  }, [
    applyIncomingState,
    clearEffectTimers,
    clearGameOverTimer,
    clearNoticeTimers,
    clearTurnAnimationTimers,
  ]);

  const sendAction = useCallback(
    (payload: BusinessActionPayload) => {
      void request("business:action", payload)
        .then((next) => {
          if (payload.type !== "send-chat") {
            applyIncomingState(next, false);
          }
        })
        .catch(() => undefined);
    },
    [applyIncomingState],
  );

  const updateSettings = useCallback(
    (patch: BusinessUpdateSettingsPayload) => {
      void request("business:update-settings", patch)
        .then((next) => applyIncomingState(next, false))
        .catch(() => undefined);
    },
    [applyIncomingState],
  );

  const startMatch = useCallback(() => {
    void request("business:start-match", {})
      .then((next) => applyIncomingState(next, false))
      .catch(() => undefined);
  }, [applyIncomingState]);

  const activePlayer = state ? (state.players[state.turnIndex] ?? null) : null;
  const isMyTurn = activePlayer?.userId === userId;
  const me = useMemo(
    () => state?.players.find((p) => p.userId === userId) ?? null,
    [state, userId],
  );

  const effectiveAuctionPickMode: AuctionPickMode =
    state?.phase === "playing" &&
    state.turnSubPhase === "auction_trade" &&
    !isAnimatingTurn
      ? auctionPickMode
      : null;

  const upgradeableTileSet = useMemo(() => {
    const eligible = new Set<number>();
    if (
      !state ||
      state.phase !== "playing" ||
      !isMyTurn ||
      isAnimatingTurn ||
      !me ||
      !isPlayerActive(me) ||
      effectiveAuctionPickMode !== null
    ) {
      return eligible;
    }

    const canPreRoll = state.turnSubPhase === "awaiting_roll";
    const isLandingUpgrade = state.turnSubPhase === "upgrade_or_skip";
    if (!canPreRoll && !isLandingUpgrade) return eligible;

    for (const tile of BUSINESS_BOARD) {
      if (tile.type !== "city" || !tile.colorGroup || !tile.upgradeCost)
        continue;
      if (isLandingUpgrade && tile.index !== me.position) continue;
      const prop = state.properties[tile.index];
      if (!prop || prop.ownerId !== userId || prop.level >= 3) continue;
      if (me.cash < tile.upgradeCost) continue;
      const { hasMonopoly } = getColorGroupProgress(
        state.properties,
        tile.colorGroup,
        userId,
      );
      if (hasMonopoly) {
        eligible.add(tile.index);
      }
    }
    return eligible;
  }, [state, isMyTurn, isAnimatingTurn, me, userId, effectiveAuctionPickMode]);

  const effectiveUpgradeTileIndex =
    state?.turnSubPhase === "awaiting_roll" &&
    upgradeModalTileIndex !== null &&
    upgradeableTileSet.has(upgradeModalTileIndex)
      ? upgradeModalTileIndex
      : null;

  const canRollNow =
    state?.phase === "playing" &&
    isMyTurn &&
    !isAnimatingTurn &&
    Boolean(activePlayer && isPlayerActive(activePlayer)) &&
    !activePlayer?.inJail &&
    state.turnSubPhase === "awaiting_roll";

  const handleRollDie = useCallback(() => {
    if (!canRollNow) return;
    sendAction({ type: "roll-die" });
  }, [canRollNow, sendAction]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== "Space" || !canRollNow) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      handleRollDie();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canRollNow, handleRollDie]);

  const seats = useMemo(() => {
    if (!state) {
      return {
        topLeft: null,
        topRight: null,
        bottomLeft: null,
        bottomRight: null,
      };
    }
    return arrangeSeats(state.players, userId);
  }, [state, userId]);

  if (!state) {
    return (
      <div
        className={`${styles.arenaBg} flex h-dvh w-screen items-center justify-center font-extrabold text-white`}
      >
        Loading Business Board...
      </div>
    );
  }

  // SETUP SCREEN (Host configures; Guests see clean Host PFP waiting card)
  if (state.phase === "setup") {
    const isHost = state.hostUserId === userId;
    const hostPlayer =
      state.players.find((p) => p.userId === state.hostUserId) ??
      state.players[0] ??
      null;
    const hostAvatar = isSafeAvatarUrl(hostPlayer?.avatarUrl)
      ? hostPlayer.avatarUrl
      : null;

    return (
      <div
        className={`${styles.arenaBg} flex min-h-dvh w-full flex-col justify-between text-white`}
      >
        <div className="flex flex-1 items-center justify-center p-4">
          {isHost ? (
            <div className="w-full max-w-md space-y-5 rounded-3xl border border-white/15 bg-[#2a2832]/95 p-6 shadow-2xl backdrop-blur-xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <button
                  type="button"
                  onClick={onBackToRoom}
                  className="flex cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:bg-white/15"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Room</span>
                </button>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  disabled={isLeaving}
                  className="cursor-pointer text-xs font-bold text-rose-300 transition hover:text-rose-200"
                >
                  {isLeaving ? "Leaving…" : "Leave"}
                </button>
              </div>

              <div className="space-y-1 text-center">
                <h1 className="text-2xl font-black tracking-tight text-white">
                  Business Setup
                </h1>
                <p className="text-xs text-slate-300">
                  Choose match goal & starting cash (2–4 players)
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
                  Target Net Worth to Win
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {([3000, 5000, 7000, 10000] as const).map((goal) => (
                    <button
                      key={goal}
                      type="button"
                      onClick={() => updateSettings({ targetNetWorth: goal })}
                      className={`cursor-pointer rounded-2xl border py-2.5 text-xs font-black transition active:scale-95 ${
                        state.settings.targetNetWorth === goal
                          ? "border-[#8ee04e] bg-[#8ee04e]/20 text-[#8ee04e]"
                          : "border-white/10 bg-white/5 text-slate-300 hover:border-white/20"
                      }`}
                    >
                      ${(goal / 1000).toFixed(0)}k
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
                  Starting Cash
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {([1000, 1500, 2000] as const).map((cash) => (
                    <button
                      key={cash}
                      type="button"
                      onClick={() => updateSettings({ startingCash: cash })}
                      className={`cursor-pointer rounded-2xl border py-2.5 text-xs font-black transition active:scale-95 ${
                        state.settings.startingCash === cash
                          ? "border-[#38bdf8] bg-[#1885f2]/25 text-sky-300"
                          : "border-white/10 bg-white/5 text-slate-300 hover:border-white/20"
                      }`}
                    >
                      ${cash.toLocaleString()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
                  Players ({state.players.length}/4)
                </div>
                <div className="space-y-1.5">
                  {state.players.map((p) => (
                    <div
                      key={p.userId}
                      className="flex items-center justify-between rounded-2xl bg-white/8 px-3.5 py-2"
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          style={{ backgroundColor: p.color }}
                          className="h-3.5 w-3.5 rounded-full border-2 border-white shadow"
                        />
                        <span className="text-xs font-bold text-white">
                          {p.username}
                        </span>
                        {p.userId === userId && (
                          <span className="rounded-full bg-[#1885f2]/30 px-2 py-0.5 text-[9px] font-black text-sky-200">
                            YOU
                          </span>
                        )}
                      </div>
                      <span className="text-xs font-extrabold text-[#8ee04e]">
                        ${state.settings.startingCash.toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={startMatch}
                className="w-full cursor-pointer rounded-2xl bg-[#1885f2] py-3.5 text-sm font-black uppercase tracking-wider text-white shadow-[0_4px_0_#1463bd] transition hover:brightness-105 active:translate-y-0.5"
              >
                Start Match
              </button>
            </div>
          ) : (
            <div className="w-full max-w-sm space-y-6 rounded-3xl border border-white/15 bg-[#2a2832]/95 p-6 text-center shadow-2xl backdrop-blur-xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <button
                  type="button"
                  onClick={onBackToRoom}
                  className="flex cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-slate-200 transition hover:bg-white/15"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Room</span>
                </button>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  disabled={isLeaving}
                  className="cursor-pointer text-xs font-bold text-rose-300 transition hover:text-rose-200"
                >
                  {isLeaving ? "Leaving…" : "Leave"}
                </button>
              </div>

              <div className="flex flex-col items-center gap-4 py-4">
                <div className="relative">
                  <div
                    style={{
                      borderColor: hostPlayer?.color ?? "#38bdf8",
                    }}
                    className="h-20 w-20 overflow-hidden rounded-full border-[3px] bg-slate-800 shadow-xl ring-4 ring-white/10 sm:h-24 sm:w-24"
                  >
                    {hostAvatar ? (
                      <img
                        src={hostAvatar}
                        alt={hostPlayer?.username ?? "Host"}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div
                        style={{
                          backgroundColor: hostPlayer?.color ?? "#1885f2",
                        }}
                        className="flex h-full w-full items-center justify-center text-2xl font-black text-white"
                      >
                        {hostPlayer?.username.slice(0, 2).toUpperCase() ?? "H"}
                      </div>
                    )}
                  </div>
                  <span className="absolute -top-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-amber-400 text-slate-950 shadow-md">
                    <Crown className="h-4 w-4" />
                  </span>
                </div>

                <div className="space-y-1.5">
                  <p className="text-base font-extrabold text-white sm:text-lg">
                    Waiting for{" "}
                    <span style={{ color: hostPlayer?.color ?? "#8ee04e" }}>
                      {hostPlayer?.username ?? "host"}
                    </span>{" "}
                    to start…
                  </p>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/8 px-3 py-1 text-[11px] font-bold text-slate-300">
                    <span className="h-2 w-2 rounded-full bg-[#8ee04e] animate-pulse" />
                    <span>{state.players.length} players ready</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {roomChat.canChat && (
          <BusinessChatBar
            messages={roomChat.messages}
            activePopup={roomChat.latestPopup}
            currentUserId={userId}
            playerColors={playerColors}
            error={roomChat.error}
            onSendMessage={(text) => void roomChat.sendMessage(text)}
          />
        )}
      </div>
    );
  }

  // ACTIVE GAMEPLAY ARENA
  const hasTopPlayers = Boolean(seats.topLeft || seats.topRight);
  const isDecidingJailChoice = (playerId: string) =>
    state.turnSubPhase === "jail_choice" && activePlayer?.userId === playerId;
  const rankedStandings =
    state.phase === "game_over" ? sortBusinessStandings(state.players) : [];

  return (
    <div
      className={`${styles.arenaBg} flex h-dvh w-screen select-none flex-col justify-between overflow-hidden text-white`}
    >
      {/* Top Bar */}
      <header className="relative z-30 mx-auto flex w-full max-w-2xl shrink-0 items-center justify-between px-3 pt-2.5 pb-1 sm:px-4 sm:pt-3">
        <button
          type="button"
          onClick={onBackToRoom}
          className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-black/30 text-white transition hover:bg-black/45 active:scale-95"
          title="Back to Room"
          aria-label="Back to Room"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>

        <div className="px-2 text-center text-xs font-bold leading-snug text-white sm:text-sm">
          <span className="font-black text-[#8ee04e]">
            ${state.settings.targetNetWorth.toLocaleString()}
          </span>{" "}
          net worth to win.{" "}
          <span className="text-slate-300">Turn {state.turnNumber}</span>
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-black/30 text-white transition hover:bg-black/45 active:scale-95"
            title="Menu"
            aria-label="Game menu"
          >
            <MoreVertical className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div className="animate-in fade-in zoom-in-95 duration-150 absolute right-0 z-50 mt-2 w-40 overflow-hidden rounded-2xl border border-white/15 bg-[#23212b] p-1.5 shadow-2xl">
              <button
                type="button"
                onClick={() => {
                  toggleMute();
                  setMenuOpen(false);
                }}
                className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-white transition hover:bg-white/10"
              >
                {isMuted ? (
                  <VolumeX className="h-4 w-4 text-slate-400" />
                ) : (
                  <Volume2 className="h-4 w-4 text-[#8ee04e]" />
                )}
                <span>{isMuted ? "Unmute SFX" : "Mute SFX"}</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Center Stage */}
      <main className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col items-center justify-center gap-2 px-1 py-1 sm:gap-3 sm:px-2">
        {hasTopPlayers && (
          <div className="flex w-full items-center justify-around px-2">
            {seats.topLeft && (
              <PlayerSeatCard
                player={seats.topLeft}
                isMe={seats.topLeft.userId === userId}
                isTurn={activePlayer?.userId === seats.topLeft.userId}
                isHost={seats.topLeft.userId === state.hostUserId}
                puckSide="left"
                compact
                popupDirection="down"
                cashPopups={cashPopupsByPlayer[seats.topLeft.userId]}
                hideJailBadge={isDecidingJailChoice(seats.topLeft.userId)}
              />
            )}
            {seats.topRight && (
              <PlayerSeatCard
                player={seats.topRight}
                isMe={seats.topRight.userId === userId}
                isTurn={activePlayer?.userId === seats.topRight.userId}
                isHost={seats.topRight.userId === state.hostUserId}
                puckSide="right"
                compact
                popupDirection="down"
                cashPopups={cashPopupsByPlayer[seats.topRight.userId]}
                hideJailBadge={isDecidingJailChoice(seats.topRight.userId)}
              />
            )}
          </div>
        )}

        {/* 8x8 Perimeter Game Board */}
        <div
          className={`${styles.boardFrame} ${
            hasTopPlayers ? styles.boardFrameWithTopPlayers : ""
          }`}
        >
          {BUSINESS_BOARD.map((tile) => {
            const coords = getGridCoords(tile.index);
            const prop = state.properties[tile.index];
            const owner = prop?.ownerId
              ? state.players.find((p) => p.userId === prop.ownerId)
              : null;

            const isBought = Boolean(owner);
            const displayPrice = isBought
              ? computeBusinessTileRent(state.properties, tile.index)
              : (tile.cost ?? 0);

            const isOwnedByMe = prop?.ownerId === userId;
            const isAuctionPickTarget =
              effectiveAuctionPickMode !== null && isOwnedByMe;
            const isDimmedForAuctionPick =
              effectiveAuctionPickMode !== null && !isOwnedByMe;
            const isUpgradeable = upgradeableTileSet.has(tile.index);
            const tileBuyEffect = tileBuyEffects[tile.index] ?? null;
            const jailEffect = jailEffects[tile.index] ?? null;
            const setCompleteSeq = setCompleteEffects[tile.index] ?? null;
            const isInfraTile =
              tile.type === "transit" || tile.type === "utility";

            const handleTileClick = () => {
              if (effectiveAuctionPickMode !== null) {
                if (!isOwnedByMe) return;
                if (effectiveAuctionPickMode === "rival-offer") {
                  sendAction({
                    type: "auction-propose-offer",
                    offeredTileIndex: tile.index,
                  });
                } else {
                  sendAction({
                    type: "auction-select-tile",
                    tileIndex: tile.index,
                  });
                }
                setAuctionPickMode(null);
                return;
              }

              if (isUpgradeable && state.turnSubPhase === "awaiting_roll") {
                setSelectedTileIndex(null);
                setUpgradeModalTileIndex(tile.index);
                return;
              }

              if (prop) {
                setUpgradeModalTileIndex(null);
                setSelectedTileIndex(tile.index);
              }
            };

            return (
              <div
                key={tile.index}
                style={{
                  gridRow: coords.gridRow,
                  gridColumn: coords.gridColumn,
                }}
                onClick={handleTileClick}
                className={`relative flex flex-col overflow-visible rounded-[7px] transition duration-200 ${
                  tileBuyEffect || jailEffect
                    ? "z-50"
                    : setCompleteSeq !== null
                      ? "z-40"
                      : isAuctionPickTarget
                        ? `${styles.selectableTilePump} cursor-pointer`
                        : isDimmedForAuctionPick
                          ? "opacity-45"
                          : prop
                            ? "cursor-pointer hover:brightness-105 active:scale-95"
                            : ""
                }`}
              >
                <div
                  key={
                    setCompleteSeq !== null
                      ? `set_${setCompleteSeq}`
                      : tileBuyEffect
                        ? `buy_${tileBuyEffect.id}`
                        : "rest"
                  }
                  className={`flex h-full w-full flex-col overflow-hidden rounded-[7px] ${
                    setCompleteSeq !== null
                      ? styles.setCompletePopShake
                      : tileBuyEffect
                        ? styles.tileBuyStamp
                        : ""
                  }`}
                >
                  {tile.type === "city" ? (
                    <>
                      <div
                        style={{ backgroundColor: tile.topBgHex }}
                        className="flex h-[37%] w-full items-center justify-center"
                      >
                        <TilePriceTag
                          price={displayPrice}
                          ownerColor={isBought && owner ? owner.color : null}
                        />
                      </div>
                      <div
                        style={{ backgroundColor: tile.bottomBgHex }}
                        className="flex h-[63%] min-h-0 w-full flex-col items-center justify-center overflow-hidden px-0.5 text-center"
                      >
                        <span className="line-clamp-2 max-w-full break-words text-[7px] font-black uppercase leading-[1.05] tracking-tight text-white sm:text-[9.5px] md:text-[10.5px]">
                          {tile.name}
                        </span>
                        {prop && prop.level > 0 && (
                          <span className="mt-[1px] shrink-0 text-[6.5px] font-black leading-none text-amber-200 sm:mt-0.5 sm:text-[9px]">
                            {"★".repeat(prop.level)}
                          </span>
                        )}
                      </div>
                    </>
                  ) : isInfraTile ? (
                    <>
                      <div
                        style={{ backgroundColor: tile.topBgHex ?? "#64748b" }}
                        className="flex h-[32%] w-full shrink-0 items-center justify-center"
                      >
                        <TilePriceTag
                          price={displayPrice}
                          ownerColor={isBought && owner ? owner.color : null}
                          isInfra
                        />
                      </div>
                      <div className="min-h-0 flex-1 overflow-hidden">
                        <SpecialTileArtwork
                          tileIndex={tile.index}
                          name={tile.name}
                        />
                      </div>
                    </>
                  ) : (
                    <SpecialTileArtwork
                      tileIndex={tile.index}
                      name={tile.name}
                    />
                  )}
                </div>
              </div>
            );
          })}

          {/* Dedicated Upgrade Badge Layer (above ALL tiles, rent tags, center well, and tile animations) */}
          {upgradeableTileSet.size > 0 && (
            <div aria-hidden="true" className={styles.upgradeBadgeLayer}>
              {BUSINESS_BOARD.map((tile) => {
                if (!upgradeableTileSet.has(tile.index)) return null;
                const coords = getGridCoords(tile.index);
                return (
                  <div
                    key={`upg-badge-${tile.index}`}
                    style={{
                      gridRow: coords.gridRow,
                      gridColumn: coords.gridColumn,
                    }}
                    className="relative overflow-visible"
                  >
                    <span
                      className={`${styles.upgradeBadgePump} absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-white sm:h-5 sm:w-5`}
                    >
                      <ArrowUp className="h-2.5 w-2.5 stroke-[3] sm:h-3 sm:w-3" />
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Dedicated Tile Popup Layer (buy/upgrade/jail PFP bursts always render above upgrade badges) */}
          {(Object.keys(tileBuyEffects).length > 0 ||
            Object.keys(jailEffects).length > 0) && (
            <div className={styles.tilePopupLayer}>
              {BUSINESS_BOARD.map((tile) => {
                const tileBuyEffect = tileBuyEffects[tile.index] ?? null;
                const jailEffect = jailEffects[tile.index] ?? null;
                if (!tileBuyEffect && !jailEffect) return null;
                const coords = getGridCoords(tile.index);
                return (
                  <div
                    key={`popup-cell-${tile.index}`}
                    style={{
                      gridRow: coords.gridRow,
                      gridColumn: coords.gridColumn,
                    }}
                    className="relative overflow-visible"
                  >
                    {tileBuyEffect && (
                      <TileBuyPopup
                        key={tileBuyEffect.id}
                        effect={tileBuyEffect}
                      />
                    )}
                    {jailEffect && (
                      <JailTrapPopup key={jailEffect.id} effect={jailEffect} />
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Persistent Framer Motion Token Layer (smooth parabolic hops & slot gliding) */}
          <BoardTokenLayer
            players={state.players}
            visualPositions={visualPositions}
            hoppingState={hoppingState}
            animatingRollerId={isAnimatingTurn ? animatingRollerId : null}
          />

          {/* CENTER WELL */}
          <div className={styles.centerWell}>
            <CenterBoardConsole
              state={state}
              userId={userId}
              isAnimatingTurn={isAnimatingTurn}
              isDiceRolling={diceTrigger !== null}
              activeNotice={activeNotice}
              activePlayer={activePlayer}
              isMyTurn={isMyTurn}
              me={me}
              selectedTileIndex={selectedTileIndex}
              upgradeTileIndex={effectiveUpgradeTileIndex}
              auctionPickMode={effectiveAuctionPickMode}
              onSelectTile={setSelectedTileIndex}
              onCloseUpgradeModal={() => setUpgradeModalTileIndex(null)}
              onSetAuctionPickMode={setAuctionPickMode}
              onBuy={() => sendAction({ type: "buy-property" })}
              onPass={() => sendAction({ type: "pass-property" })}
              onUpgrade={(tileIndex) =>
                sendAction(
                  tileIndex !== undefined
                    ? { type: "upgrade-property", tileIndex }
                    : { type: "upgrade-property" },
                )
              }
              onSkipUpgrade={() => sendAction({ type: "skip-upgrade" })}
              onPayBail={() => sendAction({ type: "pay-bail" })}
              onPassJailTurn={() => sendAction({ type: "pass-jail-turn" })}
              onPayDebt={() => sendAction({ type: "pay-debt" })}
              onDeclareBankruptcy={() =>
                sendAction({ type: "declare-bankruptcy" })
              }
              onSellProperty={(tileIndex) =>
                sendAction({ type: "sell-property", tileIndex })
              }
              onAuctionDecline={() => sendAction({ type: "auction-decline" })}
              onAuctionAcceptOffer={(offerId) =>
                sendAction({ type: "auction-accept-offer", offerId })
              }
              onAuctionSkip={() => sendAction({ type: "auction-skip" })}
            />

            <CenterWebGLDice trigger={diceTrigger} />
          </div>
        </div>

        {/* Bottom Control Row */}
        <div className="flex w-full items-center justify-between gap-2 px-1.5 sm:px-3">
          <div className="flex flex-1 justify-start">
            {seats.bottomLeft && (
              <PlayerSeatCard
                player={seats.bottomLeft}
                isMe={seats.bottomLeft.userId === userId}
                isTurn={activePlayer?.userId === seats.bottomLeft.userId}
                isHost={seats.bottomLeft.userId === state.hostUserId}
                puckSide="left"
                popupDirection="up"
                cashPopups={cashPopupsByPlayer[seats.bottomLeft.userId]}
                hideJailBadge={isDecidingJailChoice(seats.bottomLeft.userId)}
              />
            )}
          </div>

          <button
            type="button"
            disabled={!canRollNow}
            onClick={handleRollDie}
            className={`shrink-0 cursor-pointer rounded-2xl bg-[#1885f2] px-7 py-3 text-sm font-black uppercase tracking-wider text-white transition active:translate-y-0.5 disabled:cursor-not-allowed disabled:bg-slate-600/70 disabled:text-slate-300 disabled:shadow-none sm:px-10 sm:py-3.5 sm:text-base ${
              canRollNow ? styles.rollBtnPulse : ""
            }`}
          >
            {isAnimatingTurn
              ? "Rolling…"
              : me?.finishRank !== null && me?.finishRank !== undefined
                ? `${formatOrdinalRank(me.finishRank)} 🏆`
                : canRollNow
                  ? "ROLL"
                  : state.turnSubPhase === "auction_trade"
                    ? "Auction"
                    : isMyTurn
                      ? "Decide"
                      : "Wait"}
          </button>

          <div className="flex flex-1 justify-end">
            {seats.bottomRight && (
              <PlayerSeatCard
                player={seats.bottomRight}
                isMe={seats.bottomRight.userId === userId}
                isTurn={activePlayer?.userId === seats.bottomRight.userId}
                isHost={seats.bottomRight.userId === state.hostUserId}
                puckSide="right"
                popupDirection="up"
                cashPopups={cashPopupsByPlayer[seats.bottomRight.userId]}
                hideJailBadge={isDecidingJailChoice(seats.bottomRight.userId)}
              />
            )}
          </div>
        </div>
      </main>

      {/* Ephemeral Chat Bar */}
      {roomChat.canChat && (
        <BusinessChatBar
          messages={roomChat.messages}
          activePopup={roomChat.latestPopup}
          currentUserId={userId}
          playerColors={playerColors}
          error={roomChat.error}
          onSendMessage={(text) => void roomChat.sendMessage(text)}
        />
      )}

      {/* GAME OVER PODIUM MODAL (z-[60]) — waits until token lands + celebration beat finishes */}
      {state.phase === "game_over" && showGameOverModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-md">
          <div className="animate-in zoom-in-95 duration-200 w-full max-w-md space-y-4 rounded-3xl border border-white/15 bg-[#2a2832] p-6 text-center shadow-2xl">
            <Trophy className="mx-auto h-12 w-12 text-amber-400" />
            <h2 className="text-2xl font-black text-white">Match Complete!</h2>
            <p className="text-xs font-extrabold text-[#8ee04e]">
              {state.winReason}
            </p>
            <div className="space-y-2 text-left">
              {rankedStandings.map((p, i) => (
                <div
                  key={p.userId}
                  className="flex items-center justify-between rounded-2xl bg-white/8 px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`text-xs font-black ${
                        i === 0
                          ? "text-amber-400"
                          : i === 1
                            ? "text-slate-200"
                            : i === 2
                              ? "text-orange-400"
                              : "text-slate-400"
                      }`}
                    >
                      {formatOrdinalRank(i + 1)}
                    </span>
                    <span
                      style={{ backgroundColor: p.color }}
                      className="inline-block h-3.5 w-3.5 rounded-full border-2 border-white"
                    />
                    <span className="text-xs font-bold text-white">
                      {p.userId === userId ? "You" : p.username}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-black ${
                      p.isBankrupt ? "text-rose-400" : "text-[#8ee04e]"
                    }`}
                  >
                    {p.isBankrupt ? "Bankrupt" : formatBusinessCash(p.netWorth)}
                  </span>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={onBackToRoom}
              className="w-full cursor-pointer rounded-2xl bg-[#1885f2] py-3 text-xs font-black uppercase tracking-wider text-white shadow-[0_4px_0_#1463bd] transition hover:brightness-105 active:translate-y-0.5"
            >
              Return to Room
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
