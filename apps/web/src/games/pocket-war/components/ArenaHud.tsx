import { useRef, type PointerEvent } from "react";
import {
  Bug,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Cross,
  Eye,
  Hand,
  Heart,
  LogOut,
  Maximize2,
  MessageSquare,
  Minimize2,
  Pause,
  Play,
  Skull,
  ArrowLeftRight,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { ABILITY_ICON_PATHS, getPickupIconPath } from "../assets/AssetLoader";
import { LeftClickIcon, MagazineReloadIcon } from "./PocketWarIcons";
import {
  CHARACTER_CATALOG,
  WEAPON_CATALOG,
  type ActiveChatFeedItem,
  type ActiveKillFeedItem,
  type DebugCoordToast,
  type DebugOverlayOptions,
  type HudTelemetry,
  type PlayerScoreRow,
  type SoundBusName,
  type SoundBusVolumes,
  type TouchControllerVisualState,
} from "../types";
import styles from "../pocket-war.module.css";

export interface ArenaHudProps {
  telemetry: HudTelemetry;
  scoreRows: PlayerScoreRow[];
  killFeed: ActiveKillFeedItem[];
  chatFeed: ActiveChatFeedItem[];
  touchVisual: TouchControllerVisualState;
  currentUserId: string;
  mapName: string;
  isMobile: boolean;
  isFullscreen: boolean;
  isPaused: boolean;
  scoreboardOpen: boolean;
  muted: boolean;
  volumes: SoundBusVolumes;
  debug: DebugOverlayOptions;
  debugCoordToast: DebugCoordToast | null;
  fps: number;
  spectatingName: string | null;
  onReload: () => void;
  onThrowBomb: () => void;
  onMelee: () => void;
  onPickup: () => void;
  onSwitchWeapon: (slot?: 0 | 1) => void;
  onToggleScope: () => void;
  onBindMoveStick: (el: HTMLElement | null) => void;
  onBindAimStick: (el: HTMLElement | null) => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onVolumeChange: (bus: SoundBusName, value: number) => void;
  onToggleFullscreen: () => void;
  onToggleDebugCollisions: () => void;
  onToggleDebugSpawns: () => void;
  onSpectateStep: (delta: -1 | 1) => void;
  onOpenChat: (() => void) | undefined;
  onBackToRoom?: () => void;
  onLeaveMatch?: () => void;
}

export function ArenaHud({
  telemetry,
  scoreRows,
  killFeed,
  chatFeed,
  touchVisual,
  currentUserId,
  mapName,
  isMobile,
  isFullscreen,
  isPaused,
  scoreboardOpen,
  muted,
  volumes,
  debug,
  debugCoordToast,
  fps,
  spectatingName,
  onReload,
  onThrowBomb,
  onMelee,
  onPickup,
  onSwitchWeapon,
  onToggleScope,
  onBindMoveStick,
  onBindAimStick,
  onTogglePause,
  onToggleMute,
  onVolumeChange,
  onToggleFullscreen,
  onToggleDebugCollisions,
  onToggleDebugSpawns,
  onSpectateStep,
  onOpenChat,
  onBackToRoom,
  onLeaveMatch,
}: ArenaHudProps) {
  const pauseBackdropDownRef = useRef(false);
  // Secondary touch pointers don't reliably generate a click. Dispatch on
  // contact and accept keyboard and assistive clicks without double firing.
  function press(action: () => void) {
    return {
      onPointerDown(event: PointerEvent<HTMLButtonElement>) {
        if (event.button === 0 && !event.currentTarget.disabled) {
          event.preventDefault();
          action();
        }
      },
      onClick(event: React.MouseEvent<HTMLButtonElement>) {
        if (event.detail === 0) action();
      },
    };
  }
  const pickup = telemetry.nearbyPickup;
  const pickupIcon = pickup && getPickupIconPath(pickup.kind);
  const hpPct = Math.max(
    0,
    Math.min(100, (telemetry.hp / Math.max(1, telemetry.maxHp)) * 100),
  );
  const fuelPct = Math.max(0, Math.min(100, telemetry.jetpackFuel));

  return (
    <div
      className={`pointer-events-none absolute inset-0 z-20 overflow-hidden text-white ${styles.safeHud}`}
    >
      <div className={styles.hudLayout} data-touch={isMobile}>
        <div className={styles.utilities}>
          {onOpenChat && (
            <button
              type="button"
              aria-label="Open chat"
              title="Chat (T)"
              onClick={onOpenChat}
            >
              <MessageSquare />
            </button>
          )}
          <button
            type="button"
            aria-label={muted ? "Unmute audio" : "Mute audio"}
            onClick={onToggleMute}
          >
            {muted ? <VolumeX /> : <Volume2 />}
          </button>
          <button
            type="button"
            aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            onClick={onToggleFullscreen}
          >
            {isFullscreen ? <Minimize2 /> : <Maximize2 />}
          </button>
          <button
            type="button"
            aria-label="Pause menu"
            title="Settings (Esc)"
            onClick={onTogglePause}
          >
            <Pause />
          </button>
        </div>

        {telemetry.isAlive && (
          <>
            <div className={styles.vitals}>
              <div className={styles.stats}>
                <strong>
                  {Math.ceil(telemetry.hp)} <small>HP</small>
                </strong>
                <span aria-label={`${telemetry.livesLeft} lives left`}>
                  <Heart fill="currentColor" /> {telemetry.livesLeft}
                </span>
                <span aria-label={`${telemetry.kills} kills`}>
                  <Skull /> {telemetry.kills}
                </span>
              </div>
              <div className={styles.health} data-low={hpPct <= 25}>
                <div style={{ width: `${hpPct}%` }} />
              </div>
              <div
                className={styles.fuel}
                data-low={telemetry.isLowFuel}
                data-hot={telemetry.isOverheated}
              >
                <Zap fill="currentColor" />
                <div className={styles.gauge}>
                  <div style={{ width: `${fuelPct}%` }} />
                </div>
                <span>
                  {telemetry.isOverheated ? "HOT" : Math.ceil(fuelPct) + "%"}
                </span>
              </div>
            </div>

            {!isMobile && (
              <div className={styles.bindings}>
                <span>
                  <kbd>A/D</kbd>Move
                </span>
                <span>
                  <kbd>W</kbd>Boost
                </span>
                <span>
                  <kbd>S</kbd>Drop
                </span>
                <span>
                  <LeftClickIcon />
                  Fire
                </span>
                <span>
                  <kbd>X</kbd>Pick up
                </span>
                <span>
                  <kbd>Tab</kbd>Scores
                </span>
              </div>
            )}

            <div className={styles.loadout}>
              {([0, 1] as const).map((slot) => {
                const weapon =
                  WEAPON_CATALOG[
                    slot === 0
                      ? telemetry.primaryWeaponId
                      : telemetry.secondaryWeaponId
                  ];
                const active = telemetry.activeSlot === slot;
                if (isMobile && !active) return null;
                return (
                  <button
                    type="button"
                    key={slot}
                    aria-pressed={active}
                    aria-label={
                      isMobile ? "Switch weapon" : `Equip ${weapon.shortName}`
                    }
                    title="Switch weapon (Q / 1 / 2)"
                    {...press(() =>
                      onSwitchWeapon(isMobile ? undefined : slot),
                    )}
                  >
                    <span>
                      {!isMobile && <kbd>{slot + 1}</kbd>}
                      {weapon.shortName}
                    </span>
                    <img src={weapon.iconPath} alt="" draggable={false} />
                    {isMobile && <ArrowLeftRight />}
                  </button>
                );
              })}
              <div
                className={styles.ammo}
                data-low={telemetry.ammo <= telemetry.magSize * 0.25}
              >
                <span>
                  {telemetry.isReloading
                    ? "Reloading"
                    : telemetry.ammo === 0
                      ? "Empty"
                      : isMobile
                        ? ""
                        : "Ammo"}
                </span>
                <div>
                  <strong>{telemetry.ammo}</strong> /{" "}
                  {telemetry.reserveAmmo < 0 ? "∞" : telemetry.reserveAmmo}
                </div>
                {telemetry.isReloading && (
                  <div
                    className={styles.reload}
                    style={{
                      width: `${Math.round(telemetry.reloadProgress * 100)}%`,
                    }}
                  />
                )}
              </div>
            </div>

            <div className={styles.combat}>
              <button
                type="button"
                aria-label="Toggle scope"
                aria-pressed={telemetry.isScoped}
                title="Scope (F / Shift)"
                {...press(onToggleScope)}
              >
                <Crosshair />
                {!isMobile && <kbd>F</kbd>}
              </button>
              <button
                type="button"
                aria-label="Throw grenade"
                title="Grenade (G / Right click)"
                disabled={
                  telemetry.bombsLeft <= 0 || telemetry.bombCooldownRatio < 1
                }
                {...press(onThrowBomb)}
              >
                <img
                  src={ABILITY_ICON_PATHS.grenade}
                  alt=""
                  draggable={false}
                />
                <b>{telemetry.bombsLeft}</b>
                {!isMobile && <kbd>G</kbd>}
              </button>
              <button
                type="button"
                aria-label="Melee strike"
                title="Melee (E)"
                {...press(onMelee)}
              >
                <Hand />
                {!isMobile && <kbd>E</kbd>}
              </button>
              <button
                type="button"
                aria-label="Reload weapon"
                title="Reload (R)"
                {...press(onReload)}
              >
                <MagazineReloadIcon />
                {!isMobile && <kbd>R</kbd>}
              </button>
              {!isMobile && (
                <button
                  type="button"
                  aria-label="Switch weapon"
                  title="Switch weapon (Q)"
                  {...press(() => onSwitchWeapon())}
                >
                  <ArrowLeftRight />
                  <kbd>Q</kbd>
                </button>
              )}
            </div>

            {isMobile && (
              <>
                <div
                  className={styles.stick}
                  data-active={touchVisual.boosting}
                  ref={onBindMoveStick}
                  aria-label="Move and jetpack joystick"
                >
                  <div
                    style={{
                      transform: `translate(${touchVisual.moveStick.dx * 69}%, ${touchVisual.moveStick.dy * 69}%)`,
                    }}
                  >
                    <Zap />
                  </div>
                </div>
                <div
                  className={styles.stick}
                  data-aim
                  data-active={touchVisual.autoFiring}
                  ref={onBindAimStick}
                  aria-label="Aim and fire joystick"
                >
                  <div
                    style={{
                      transform: `translate(${touchVisual.aimStick.dx * 69}%, ${touchVisual.aimStick.dy * 69}%)`,
                    }}
                  >
                    <Crosshair />
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>
      {/* === 2-SECOND AUTO-DISMISSING KILL FEED (Top-Right below HUD) === */}
      {killFeed.length > 0 && (
        <div
          className={`pointer-events-none absolute right-3 z-20 flex w-56 flex-col gap-1 sm:w-64 ${isMobile ? "top-18" : "top-4"}`}
        >
          {killFeed.map((item) => {
            const isLocalInvolved =
              item.entry.killerId === currentUserId ||
              item.entry.victimId === currentUserId;
            return (
              <div
                key={item.entry.id}
                className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 text-[10px] font-bold shadow-lg backdrop-blur-md sm:text-xs ${styles.killFeedEntry} ${
                  isLocalInvolved
                    ? "border-amber-400/70 bg-slate-950/88"
                    : "border-white/15 bg-slate-950/72"
                }`}
              >
                <span className="truncate font-black text-sky-300">
                  {item.entry.killerName}
                </span>
                <span className="shrink-0 rounded bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-black text-amber-300 uppercase">
                  {item.entry.weaponLabel}
                </span>
                <span className="truncate font-black text-rose-300">
                  {item.entry.victimName}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {/* === TOP-LEFT STACK: DEBUG FPS & 2-SECOND CLICKABLE CHAT FEED === */}
      {(debug.showFps || debug.showCollisions || chatFeed.length > 0) && (
        <div
          className={`pointer-events-none absolute left-3 z-20 flex max-w-60 flex-col gap-1 sm:max-w-72 ${isMobile ? "top-18" : "top-4"}`}
        >
          {(debug.showFps || debug.showCollisions) && (
            <>
              <div className="inline-flex w-fit items-center gap-2 rounded-md border border-cyan-400/40 bg-slate-950/85 px-2 py-1 font-mono text-[10px] font-bold text-cyan-200">
                <Bug className="h-3.5 w-3.5 text-cyan-400" />
                <span>{fps} FPS</span>
                {debug.showCollisions && (
                  <span className="text-lime-300">• CLICK MAP FOR (X,Y)</span>
                )}
              </div>
              {debugCoordToast && (
                <div className="w-fit rounded-md border border-lime-400/50 bg-slate-950/92 px-2.5 py-1 font-mono text-[11px] font-black text-lime-300 shadow-lg">
                  World ({debugCoordToast.x}, {debugCoordToast.y}){" "}
                  {debugCoordToast.copied ? "• Copied!" : ""}
                </div>
              )}
            </>
          )}

          {chatFeed.map((item) => {
            const isMe = item.message.userId === currentUserId;
            return (
              <button
                key={item.message.id}
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onOpenChat?.();
                }}
                className={`pointer-events-auto flex w-full items-center gap-1.5 rounded-lg border px-2 py-1 text-left text-[10px] font-bold shadow-lg backdrop-blur-md transition hover:brightness-110 active:scale-[0.98] sm:text-xs ${styles.killFeedEntry} ${
                  isMe
                    ? "border-sky-400/70 bg-slate-950/88"
                    : "border-white/15 bg-slate-950/75"
                }`}
                title="Click to open chat"
              >
                <MessageSquare className="h-3 w-3 shrink-0 text-sky-400" />
                <span
                  className={`max-w-20 shrink-0 truncate font-black ${
                    isMe ? "text-sky-300" : "text-amber-300"
                  }`}
                >
                  {item.message.username}:
                </span>
                <span className="min-w-0 flex-1 truncate text-slate-100">
                  {item.message.text}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {telemetry.isAlive && pickup && (
        <button
          type="button"
          {...press(onPickup)}
          className={styles.pickup}
          data-touch={isMobile}
          data-kind={pickup.kind}
          aria-label={`Pick up ${pickup.label}`}
          aria-keyshortcuts={isMobile ? undefined : "X"}
        >
          <span className={styles.pickupArt} aria-hidden="true">
            {pickupIcon ? (
              <img src={pickupIcon} alt="" draggable={false} />
            ) : (
              <Cross fill="currentColor" />
            )}
          </span>
          <span className={styles.pickupText}>
            <small>{isMobile ? "Tap to pick up" : "Pick up"}</small>
            {pickup.label}
          </span>
          {!isMobile && <kbd aria-hidden="true">X</kbd>}
        </button>
      )}

      {/* === RESPAWN / SPECTATOR STATUS BAR === */}
      {!telemetry.isAlive && (
        <div className="pointer-events-auto absolute bottom-20 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-white/20 bg-slate-950/88 px-4 py-2 shadow-2xl backdrop-blur-md">
          {telemetry.livesLeft > 0 ? (
            <div className="flex items-center gap-2 text-xs font-black text-amber-300 sm:text-sm">
              <Skull className="h-4 w-4 text-rose-400" />
              <span>
                Respawning in {Math.max(1, telemetry.respawnSecondsLeft)}s (
                {telemetry.livesLeft} lives left)
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
              <Eye className="h-4 w-4 text-sky-400" />
              <span>
                Eliminated • Spectating{" "}
                <strong className="text-white">
                  {spectatingName ?? "Arena"}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => onSpectateStep(-1)}
                className="rounded-md bg-white/10 p-1 hover:bg-white/20"
                aria-label="Previous player"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onSpectateStep(1)}
                className="rounded-md bg-white/10 p-1 hover:bg-white/20"
                aria-label="Next player"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* === TAB SCOREBOARD OVERLAY === */}
      {scoreboardOpen && !isPaused && (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl border border-white/20 bg-slate-950/90 p-4 shadow-2xl backdrop-blur-md">
            <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
              <span className="text-xs font-black tracking-widest text-sky-300 uppercase">
                {mapName} • Live Standings
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                {telemetry.alivePlayersCount} ALIVE
              </span>
            </div>
            <div className="space-y-1.5">
              {scoreRows.map((row, idx) => {
                const charDef = CHARACTER_CATALOG[row.characterId];
                const isMe = row.userId === currentUserId;
                return (
                  <div
                    key={row.userId}
                    className={`flex items-center justify-between rounded-lg border px-3 py-1.5 text-xs ${
                      isMe
                        ? "border-sky-400/50 bg-sky-500/15"
                        : "border-white/10 bg-slate-900/70"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 font-mono font-black text-amber-300">
                        #{idx + 1}
                      </span>
                      <span
                        className="rounded px-1.5 py-0.5 text-[9px] font-black text-slate-950"
                        style={{ backgroundColor: charDef.palette.sashColor }}
                      >
                        {charDef.name}
                      </span>
                      <span className="truncate font-bold text-white">
                        {row.username}
                        {!row.connected ? " (Offline)" : ""}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 font-mono text-[11px]">
                      <span className="text-rose-300">♥ × {row.livesLeft}</span>
                      <span className="font-black text-amber-300">
                        {row.kills}K
                      </span>
                      <span className="text-slate-400">{row.deaths}D</span>
                      <span className="text-slate-300">
                        {Math.round(row.damageDealt)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* === PAUSE & SETTINGS MODAL === */}
      {isPaused && (
        <div
          className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/78 p-4 backdrop-blur-sm"
          onPointerDown={(e) => {
            pauseBackdropDownRef.current = e.target === e.currentTarget;
            e.stopPropagation();
          }}
          onClick={(e) => {
            const shouldClose =
              pauseBackdropDownRef.current && e.target === e.currentTarget;
            pauseBackdropDownRef.current = false;
            if (shouldClose) {
              onTogglePause();
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pw-pause-title"
            className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-white/15 bg-slate-900 px-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between gap-3 py-3">
              <div>
                <h2
                  id="pw-pause-title"
                  className="text-base font-black tracking-wider text-white uppercase"
                >
                  Match Paused
                </h2>
                <p className="text-[11px] text-slate-400">
                  {mapName} • Match stays live
                </p>
              </div>
              {onLeaveMatch && (
                <button
                  type="button"
                  onClick={() => {
                    onTogglePause();
                    onLeaveMatch();
                  }}
                  className="flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Leave Match
                </button>
              )}
            </div>

            <div className="min-h-0 touch-pan-y overflow-y-auto overscroll-contain">
              {/* Audio Bus Volume Sliders */}
              <div className="mb-4 space-y-2.5 rounded-xl border border-white/10 bg-slate-950/65 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-black tracking-wider text-slate-300 uppercase">
                    Audio Mixer
                  </span>
                  <button
                    type="button"
                    onClick={onToggleMute}
                    className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-bold text-slate-200 hover:bg-white/20"
                  >
                    {muted ? "Unmute All" : "Mute All"}
                  </button>
                </div>
                {(["master", "sfx", "ambience", "ui"] as const).map((bus) => (
                  <label
                    key={bus}
                    className="flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="w-20 font-bold text-slate-300 capitalize">
                      {bus}
                    </span>
                    <Slider
                      min={0}
                      max={1}
                      step={0.05}
                      value={volumes[bus]}
                      onChange={(e) =>
                        onVolumeChange(bus, Number(e.target.value))
                      }
                      className="h-7 flex-1 text-sky-400 [--slider-track:#334155]"
                    />
                    <span className="w-8 text-right font-mono text-[10px] text-slate-400">
                      {Math.round(volumes[bus] * 100)}%
                    </span>
                  </label>
                ))}
              </div>

              {/* F3 Developer & Map Collision Debug Toggles */}
              <div className="mb-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={onToggleDebugCollisions}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                    debug.showCollisions
                      ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                      : "border-white/15 bg-slate-950/70 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  <Bug className="h-3.5 w-3.5" />
                  Collision Chains (F3)
                </button>

                <button
                  type="button"
                  onClick={onToggleDebugSpawns}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                    debug.showSpawns
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                      : "border-white/15 bg-slate-950/70 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  Spawn & Pickup Pads
                </button>

                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-slate-950/70 px-2.5 py-1.5 text-[11px] font-bold text-slate-300 hover:bg-slate-800"
                >
                  {isFullscreen ? (
                    <Minimize2 className="h-3.5 w-3.5" />
                  ) : (
                    <Maximize2 className="h-3.5 w-3.5" />
                  )}
                  {isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
                </button>
              </div>
            </div>
            <div className="flex shrink-0 gap-2 border-t border-white/10 py-3">
              {onBackToRoom && (
                <button
                  type="button"
                  onClick={() => {
                    onTogglePause();
                    onBackToRoom();
                  }}
                  className="flex-1 rounded-xl border border-white/15 bg-slate-800 px-3 py-2 text-xs font-black text-white transition hover:bg-slate-700"
                >
                  Back to Room
                </button>
              )}
              <button
                type="button"
                onClick={onTogglePause}
                className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-sky-400 px-3 py-2 text-sm font-black text-slate-950 transition hover:bg-sky-300"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Resume
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
