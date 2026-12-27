import { Check, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import {
  DEFAULT_AUDIO_SETTINGS,
  playNotificationSound,
  resetAudioSettings,
  updateAudioSettings,
  useAudioSettings,
} from "@/lib/audio-settings";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

const VOLUME_PRESETS = [0, 25, 50, 75, 100] as const;

interface VolumeSettingRowProps {
  label: string;
  description: string;
  value: number;
  disabled: boolean;
  onChange: (nextValue: number) => void;
}

function VolumeSettingRow({
  label,
  description,
  value,
  disabled,
  onChange,
}: VolumeSettingRowProps) {
  const percent = Math.round(value * 100);

  return (
    <div
      className={cn(
        "space-y-3 py-5 transition-opacity",
        disabled && "opacity-50",
      )}
    >
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <p className="font-display text-sm font-bold text-foreground">
            {label}
          </p>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>

        <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-foreground">
          {percent}%
        </span>
      </div>

      <Slider
        min={0}
        max={100}
        value={percent}
        aria-label={label}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
      />

      <div className="flex flex-wrap gap-1.5">
        {VOLUME_PRESETS.map((preset) => {
          const active = !disabled && percent === preset;
          return (
            <button
              key={preset}
              type="button"
              disabled={disabled}
              onClick={() => onChange(preset / 100)}
              className={cn(
                "cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold tabular-nums transition-colors disabled:cursor-not-allowed",
                active
                  ? "bg-gradient-to-b from-[#f4682a] to-[#e54d14] text-white shadow-2xs"
                  : "border border-[#7c4e2e]/14 text-[#675a52] hover:border-primary/35 hover:bg-[#fde5cf]/35 hover:text-foreground",
              )}
            >
              {preset}%
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function AudioSettingsSection() {
  const audio = useAudioSettings();
  const [tested, setTested] = useState(false);
  const testTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (testTimerRef.current) clearTimeout(testTimerRef.current);
    };
  }, []);

  const isDefault =
    audio.muted === DEFAULT_AUDIO_SETTINGS.muted &&
    Math.abs(audio.musicVolume - DEFAULT_AUDIO_SETTINGS.musicVolume) < 0.001 &&
    Math.abs(audio.sfxVolume - DEFAULT_AUDIO_SETTINGS.sfxVolume) < 0.001;

  function handleTestSound() {
    playNotificationSound();
    setTested(true);
    if (testTimerRef.current) clearTimeout(testTimerRef.current);
    testTimerRef.current = setTimeout(() => setTested(false), 1100);
  }

  return (
    <div className="divide-y divide-[#7c4e2e]/10">
      {/* Master Mute Switch */}
      <div className="flex items-center justify-between gap-4 pb-5">
        <div>
          <p className="font-display text-sm font-bold text-foreground">
            Mute all audio
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Silence lobby music, chat chimes, and in-game sound effects.
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={audio.muted}
          aria-label="Mute all audio"
          onClick={() => updateAudioSettings({ muted: !audio.muted })}
          className={cn(
            "relative inline-flex h-7.5 w-13 shrink-0 cursor-pointer items-center rounded-full p-1 transition-colors duration-200 outline-none focus-visible:ring-3 focus-visible:ring-primary/35",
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

      {/* Music Volume */}
      <VolumeSettingRow
        label="Music volume"
        description="Background lobby and menu theme"
        value={audio.musicVolume}
        disabled={audio.muted}
        onChange={(musicVolume) => updateAudioSettings({ musicVolume })}
      />

      {/* SFX Volume */}
      <VolumeSettingRow
        label="Sound effects"
        description="Notifications, room joins, dice rolls, and match cues"
        value={audio.sfxVolume}
        disabled={audio.muted}
        onChange={(sfxVolume) => updateAudioSettings({ sfxVolume })}
      />

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-5">
        <p className="text-xs text-muted-foreground">
          {audio.muted
            ? "Audio is muted across this browser."
            : "Saved locally on this device for all games."}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isDefault}
            onClick={() => {
              resetAudioSettings();
              toast.success("Audio settings reset.");
            }}
          >
            <RotateCcw className="size-3.5" />
            <span>Reset defaults</span>
          </Button>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={audio.muted || audio.sfxVolume <= 0}
            onClick={handleTestSound}
          >
            {tested ? (
              <>
                <Check className="size-3.5 text-[#1b6b3a]" />
                <span>Played chime</span>
              </>
            ) : (
              <>
                <Play className="size-3.5 text-primary" />
                <span>Test sound</span>
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
