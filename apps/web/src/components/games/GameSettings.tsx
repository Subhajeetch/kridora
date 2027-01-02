import {
  gameSettings,
  getGameDefinition,
  type GameSettings,
  type GameSlug,
  type RoomSnapshot,
} from "@kridora/shared";
import { ChevronDown, Loader2, Pencil, Play, Plus } from "lucide-react";
import { useId, useState, type CSSProperties } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogCloseButton,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerTitle,
  DrawerDescription,
} from "@/components/ui/drawer";
import fatebyai from "@/games/fatebyai/settings";
import tank from "@/games/tank/settings";
import business from "@/games/business/settings";
import cluemoji from "@/games/cluemoji/settings";
import draw from "@/games/draw-n-guess/settings";
import pocket from "@/games/pocket-war/settings";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { request, describeError } from "@/lib/socket";
import { GameThumbnail } from "./GameThumbnail";

const editors = {
  tank,
  business,
  cluemoji,
  "draw-n-guess": draw,
  "pocket-war": pocket,
  ludo: null,
  bowling: null,
  fatebyai,
} satisfies { [S in GameSlug]: { slug: S } | null };

export interface SearchOptions {
  settings: GameSettings;
  joinAny: boolean;
  allowMinimum: boolean;
}

export function GameSettingsDialog({
  open,
  slug,
  mode,
  initial,
  onClose,
  onSubmit,
}: {
  open: boolean;
  slug: GameSlug;
  mode: "play" | "create" | "edit";
  initial?: GameSettings;
  onClose: () => void;
  onSubmit: (options: SearchOptions) => Promise<void>;
}) {
  const game = getGameDefinition(slug);
  const editor = editors[slug];
  const play = mode === "play";
  const mobile = useMediaQuery("(max-width: 639px)");
  const [settings, setSettings] = useState(() => gameSettings(slug, initial));
  const [joinAny, setAny] = useState(true);
  const [allowMinimum, setMinimum] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useId();

  // Keep the draft intact while Base UI animates out. Reset it on the next opening.
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) {
      setSettings(gameSettings(slug, initial));
      setAny(true);
      setMinimum(false);
      setAdvanced(false);
      setBusy(false);
      setError("");
    }
  }

  const Title = mobile ? DrawerTitle : DialogTitle;
  const Description = mobile ? DrawerDescription : DialogDescription;
  const close = () => {
    if (!busy) onClose();
  };
  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await onSubmit({ settings, joinAny, allowMinimum });
      onClose();
    } catch (err) {
      setError(describeError(err));
      setBusy(false);
    }
  }
  const content = (
    <div
      className="flex min-h-0 flex-col text-sm font-semibold"
      style={
        {
          "--game-ink": "color-mix(in srgb, " + game.accent + " 65%, #201714)",
        } as CSSProperties
      }
    >
      <div className="flex shrink-0 items-center gap-3 px-5 pt-3 pb-4 pr-12 sm:px-6 sm:pt-6">
        <GameThumbnail
          slug={slug}
          name={game.name}
          className="size-12 rounded-xl"
        />
        <div>
          <Title className="font-display text-xl font-bold leading-tight">
            {play
              ? "Play " + game.name
              : mode === "create"
                ? "Create room"
                : "Game settings"}
          </Title>
          <Description className="mt-1 text-xs font-medium text-muted-foreground">
            {play ? "Matchmaking" : game.name} · {game.minPlayers}–
            {game.maxPlayers} players
          </Description>
        </div>
        <DialogCloseButton onClick={close} />
      </div>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-6">
        <fieldset disabled={busy} className="min-w-0">
          {play && (
            <>
              <label className="flex min-h-14 cursor-pointer items-center gap-3 border-t border-border py-3">
                <input
                  type="checkbox"
                  className="size-5 shrink-0 cursor-pointer accent-primary"
                  checked={joinAny}
                  onChange={(e) => {
                    setAny(e.target.checked);
                    if (!e.target.checked) setAdvanced(true);
                  }}
                />
                <span>
                  Join any match
                  <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                    {joinAny
                      ? "Accept any rules for this game."
                      : "Only match my settings."}
                  </span>
                </span>
              </label>
              {game.minPlayers < game.maxPlayers && (
                <label className="flex min-h-14 cursor-pointer items-center gap-3 border-t border-border py-3">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 cursor-pointer accent-primary"
                    checked={allowMinimum}
                    onChange={(e) => setMinimum(e.target.checked)}
                  />
                  <span>
                    Join with minimum players
                    <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                      Start with {game.minPlayers} or more if everyone agrees.
                    </span>
                  </span>
                </label>
              )}
              <button
                type="button"
                aria-controls={id}
                aria-expanded={advanced}
                onClick={() => setAdvanced(!advanced)}
                className="flex min-h-12 w-full cursor-pointer items-center justify-between border-t border-border"
              >
                Advanced{" "}
                <ChevronDown
                  className={
                    "size-4 transition-transform " +
                    (advanced ? "rotate-180" : "")
                  }
                />
              </button>
            </>
          )}
          <div
            id={id}
            hidden={play && !advanced}
            className={play ? "pb-1" : "border-t border-border pt-4"}
          >
            {editor ? (
              editor.controls(settings, (next) => {
                setSettings(next);
                setAny(false);
              })
            ) : (
              <p className="font-normal text-muted-foreground">
                {game.name} uses fixed rules.
              </p>
            )}
          </div>
        </fieldset>
      </div>
      <div className="shrink-0 px-5 pt-4 pb-5 sm:px-6 sm:pb-6">
        {error && (
          <p role="alert" className="mb-3 text-sm font-medium text-rose-700">
            {error}
          </p>
        )}
        <Button
          size="lg"
          className="w-full"
          disabled={busy}
          onClick={() => void submit()}
        >
          {busy ? (
            <Loader2 className="animate-spin" />
          ) : play ? (
            <Play fill="currentColor" />
          ) : mode === "create" ? (
            <Plus />
          ) : null}
          {play ? "Start" : mode === "create" ? "Create room" : "Save settings"}
        </Button>
      </div>
    </div>
  );
  return mobile ? (
    <Drawer
      open={open}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DrawerContent>{content}</DrawerContent>
    </Drawer>
  ) : (
    <Dialog
      open={open}
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="overflow-hidden p-0 sm:p-0">
        {content}
      </DialogContent>
    </Dialog>
  );
}

export function RoomSettings({
  room,
  editable,
}: {
  room: RoomSnapshot;
  editable: boolean;
}) {
  const [editingVersion, setEditingVersion] = useState<number | null>(null);
  const editor = editors[room.gameSlug];
  if (!editor)
    return (
      <p className="w-full border-t border-border pt-2 text-xs font-medium text-muted-foreground">
        Standard rules · {room.minPlayers}–{room.maxPlayers} players
      </p>
    );
  return (
    <div className="flex w-full items-center justify-between gap-3 border-t border-[#7c4e2e]/10 pt-2.5">
      <ul
        aria-label="Game settings"
        className="flex flex-wrap gap-1.5 text-xs font-medium text-[#594537]"
      >
        {editor.summary(room.settings).map((label) => (
          <li
            key={label}
            className="rounded-lg bg-[#f8f2ec] px-2.5 py-1 tabular-nums"
          >
            {label}
          </li>
        ))}
      </ul>
      {editable && (
        <Button
          size="sm"
          variant="ghost"
          aria-label="Edit game settings"
          onClick={() => setEditingVersion(room.settingsVersion)}
        >
          <Pencil />
          Edit
        </Button>
      )}
      {editable && (
        <GameSettingsDialog
          open={editingVersion !== null}
          mode="edit"
          slug={room.gameSlug}
          initial={room.settings}
          onClose={() => setEditingVersion(null)}
          onSubmit={async ({ settings }) => {
            if (editingVersion === null) return;
            await request("room:settings", {
              gameSlug: room.gameSlug,
              settingsVersion: editingVersion,
              settings,
            });
          }}
        />
      )}
    </div>
  );
}
