import {
  AudioLines,
  Check,
  Music2,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  type LucideIcon,
} from "lucide-react";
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
import { ProfileCard } from "./ProfileCard";

const VOLUME_PRESETS = [0, 25, 50, 75, 100] as const;

interface VolumeSettingRowProps {
  icon: LucideIcon;
  label: string;
  description: string;
  value: number;
  disabled: boolean;
  onChange: (nextValue: number) => void;
}

function VolumeSettingRow({
  icon,
  label,
  description,
  value,
  disabled,
  onChange,
}: VolumeSettingRowProps) {
  const percent = Math.round(value * 100);

  return (
    <ProfileCard
      icon={icon}
      title={label}
      description={description}
      action={
        <span className="text-sm font-semibold tabular-nums text-secondary-foreground">
          {percent}%
        </span>
      }
    >
      <fieldset
        disabled={disabled}
        aria-label={label}
        className="mt-2 min-w-0 disabled:opacity-50"
      >
        <Slider
          min={0}
          max={100}
          value={percent}
          aria-label={label}
          aria-valuetext={`${percent}%`}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value) / 100)}
          className="block"
        />
        <div className="mt-1 flex justify-between">
          {VOLUME_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              aria-pressed={percent === preset}
              onClick={() => onChange(preset / 100)}
              className="h-8 w-11 cursor-pointer rounded-xl text-xs font-semibold text-muted-foreground tabular-nums transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/40 disabled:cursor-not-allowed aria-pressed:bg-accent aria-pressed:text-[#94330e] @sm:w-13"
            >
              {preset}%
            </button>
          ))}
        </div>
      </fieldset>
    </ProfileCard>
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
    <div className="space-y-4">
      <ProfileCard
        icon={audio.muted ? VolumeX : Volume2}
        title="Mute all audio"
        description="Applies to all games and notifications in this browser."
        action={
          <button
            type="button"
            role="switch"
            aria-checked={audio.muted}
            aria-label="Mute all audio"
            onClick={() => updateAudioSettings({ muted: !audio.muted })}
            className="group h-7 w-12 shrink-0 cursor-pointer rounded-full bg-stone-300 p-1 transition-colors focus-visible:ring-4 focus-visible:ring-primary/25 aria-checked:bg-primary"
          >
            <span className="block size-5 rounded-full bg-white shadow-sm transition-transform group-aria-checked:translate-x-5 motion-reduce:transition-none" />
          </button>
        }
      />

      <VolumeSettingRow
        icon={Music2}
        label="Music volume"
        description="Background music in lobbies and menus"
        value={audio.musicVolume}
        disabled={audio.muted}
        onChange={(musicVolume) => updateAudioSettings({ musicVolume })}
      />

      <VolumeSettingRow
        icon={AudioLines}
        label="Sound effects"
        description="Chat chimes, room alerts and in-game sounds"
        value={audio.sfxVolume}
        disabled={audio.muted}
        onChange={(sfxVolume) => updateAudioSettings({ sfxVolume })}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="px-1 text-xs text-muted-foreground">
          {audio.muted ? "All audio is muted." : "Saved in this browser."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={isDefault}
            onClick={() => {
              resetAudioSettings();
              toast.success("Audio settings reset.");
            }}
          >
            <RotateCcw className="size-3.5" />
            Reset defaults
          </Button>
          <Button
            variant="apricot"
            className="min-w-30"
            size="sm"
            disabled={audio.muted || audio.sfxVolume <= 0}
            onClick={handleTestSound}
          >
            {tested ? (
              <Check className="size-3.5" />
            ) : (
              <Play className="size-3.5" />
            )}
            {tested ? "Played chime" : "Test sound"}
          </Button>
        </div>
      </div>
    </div>
  );
}
