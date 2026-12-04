import { LogOut, Music, Sparkles, Volume2, VolumeX } from "lucide-react";
import { useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { invalidateProfileCache } from "@/hooks/useProfile";
import { invalidatePublicProfileCache } from "@/hooks/usePublicProfile";
import { authClient } from "@/lib/auth-client";
import { updateAudioSettings, useAudioSettings } from "@/lib/audio-settings";
import { request } from "@/lib/socket";
import { cn } from "@/lib/utils";
import { useRealtime } from "@/providers/realtime-context";

function Slider({
  label,
  value,
  disabled,
  icon,
  onChange,
}: {
  label: string;
  value: number;
  disabled?: boolean;
  icon: React.ReactNode;
  onChange: (value: number) => void;
}) {
  const percent = Math.round(value * 100);

  return (
    <label
      className={cn(
        "block space-y-2.5 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3.5 transition-opacity",
        disabled && "opacity-55",
      )}
    >
      <div className="flex items-center justify-between gap-2 text-sm font-medium text-foreground">
        <span className="inline-flex items-center gap-2">
          <span className="text-primary">{icon}</span>
          <span>{label}</span>
        </span>
        <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold tabular-nums text-primary ring-1 ring-[#7c4e2e]/10">
          {percent}%
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={percent}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="h-2 w-full cursor-pointer appearance-none rounded-full bg-[#eadad0] accent-[#ec561a] disabled:cursor-not-allowed"
      />
    </label>
  );
}

export function SettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const audio = useAudioSettings();
  const navigate = useNavigate();
  const { data: session } = authClient.useSession();
  const { activeRoom, setActiveRoom } = useRealtime();

  async function logOut() {
    try {
      // Free the player's seat right away instead of waiting for disconnect timers.
      if (activeRoom) await request("room:leave", {}).catch(() => undefined);
      setActiveRoom(null);
      await authClient.signOut();
      invalidateProfileCache();
      invalidatePublicProfileCache();
    } finally {
      onOpenChange(false);
      void navigate("/");
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogCloseButton onClick={() => onOpenChange(false)} />

        <div className="flex items-center gap-3.5 pr-8">
          <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[#fde5cf] text-primary">
            {audio.muted ? (
              <VolumeX className="size-5" />
            ) : (
              <Volume2 className="size-5" />
            )}
          </div>
          <div>
            <DialogTitle className="font-display text-xl font-bold text-foreground">
              Audio & Settings
            </DialogTitle>
            <DialogDescription className="mt-0.5 text-xs text-muted-foreground">
              Preferences are saved locally on this device.
            </DialogDescription>
          </div>
        </div>

        <div className="mt-6 space-y-3">
          {/* Cozy Pill Toggle Switch */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] px-4 py-3.5">
            <div>
              <p className="text-sm font-semibold text-foreground">
                Mute all audio
              </p>
              <p className="text-xs text-muted-foreground">
                Silence lobby music and notifications
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={audio.muted}
              aria-label="Mute all audio"
              onClick={() => updateAudioSettings({ muted: !audio.muted })}
              className={cn(
                "relative inline-flex h-7.5 w-13 shrink-0 items-center rounded-full p-1 transition-colors duration-200 cursor-pointer outline-none focus-visible:ring-3 focus-visible:ring-primary/35",
                audio.muted
                  ? "bg-gradient-to-r from-[#f4682a] to-[#e54d14]"
                  : "bg-[#e2d4c8]",
              )}
            >
              <span
                className={cn(
                  "block size-5.5 rounded-full bg-white shadow-[0_2px_6px_rgba(44,24,12,0.2)] transition-transform duration-200",
                  audio.muted ? "translate-x-5.5" : "translate-x-0",
                )}
              />
            </button>
          </div>

          <Slider
            label="Music volume"
            value={audio.musicVolume}
            disabled={audio.muted}
            icon={<Music className="size-4" />}
            onChange={(musicVolume) => updateAudioSettings({ musicVolume })}
          />

          <Slider
            label="Sound effects"
            value={audio.sfxVolume}
            disabled={audio.muted}
            icon={<Sparkles className="size-4" />}
            onChange={(sfxVolume) => updateAudioSettings({ sfxVolume })}
          />
        </div>

        {session && (
          <div className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3.5">
            <div className="min-w-0 text-sm">
              <p className="truncate font-semibold text-foreground">
                {session.user.name}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                {session.user.isAnonymous
                  ? "Guest session"
                  : session.user.email}
              </p>
            </div>
            <Button
              type="button"
              variant="destructive"
              size="xs"
              onClick={() => void logOut()}
              className="shrink-0"
            >
              <LogOut className="size-3" />
              <span>
                {session.user.isAnonymous ? "End session" : "Log out"}
              </span>
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
