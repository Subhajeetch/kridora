import type { ComponentProps, CSSProperties } from "react";
import { cn } from "@/lib/utils";
import styles from "./slider.module.css";

type SliderProps = Omit<
  ComponentProps<"input">,
  "type" | "min" | "max" | "value"
> & {
  min: number;
  max: number;
  value: number;
};

export function Slider({
  min,
  max,
  value,
  className,
  style,
  ...props
}: SliderProps) {
  const fill =
    max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  return (
    <input
      type="range"
      data-base-ui-swipe-ignore=""
      min={min}
      max={max}
      value={value}
      className={cn(
        styles.slider,
        "h-9 w-full min-w-0 cursor-pointer text-primary disabled:cursor-not-allowed",
        className,
      )}
      style={{ ...style, "--slider-fill": `${fill * 100}%` } as CSSProperties}
      {...props}
    />
  );
}
