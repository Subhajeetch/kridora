import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends ComponentProps<"input"> {
  containerClassName?: string;
  wrapperClassName?: string;
}

export function Input({
  className,
  type = "text",
  disabled,
  containerClassName,
  wrapperClassName,
  ...props
}: InputProps) {
  const isInvalid = Boolean(props["aria-invalid"]);

  return (
    <div
      className={cn("relative w-full", containerClassName, wrapperClassName)}
    >
      <input
        type={type}
        disabled={disabled}
        className={cn(
          "flex h-11 w-full rounded-2xl border bg-[#fcf7f2] px-4 text-sm text-foreground placeholder:text-muted-foreground/75",
          "transition-all duration-150 outline-none",
          "hover:border-[#c9b3a0] focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/12",
          "disabled:cursor-not-allowed disabled:opacity-55",
          isInvalid
            ? "border-destructive bg-rose-50/40 focus:border-destructive focus:ring-destructive/15"
            : "border-[#7c4e2e]/14",
          className,
        )}
        {...props}
      />
    </div>
  );
}

interface FieldProps {
  label: string;
  error?: string | undefined;
  children: ReactNode;
}

export function Field({ label, error, children }: FieldProps) {
  return (
    <label className="block space-y-1.5">
      <span className="block pl-0.5 text-xs font-semibold text-[#5e5149]">
        {label}
      </span>
      {children}
      {error ? (
        <span className="block pl-0.5 text-xs font-medium text-destructive">
          {error}
        </span>
      ) : null}
    </label>
  );
}
