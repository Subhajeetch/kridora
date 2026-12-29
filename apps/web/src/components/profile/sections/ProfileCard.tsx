import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

interface ProfileCardProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  children?: ReactNode;
}

export function ProfileCard({
  icon: Icon,
  title,
  description,
  action,
  children,
}: ProfileCardProps) {
  return (
    <section className="@container rounded-3xl border border-border bg-white p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-base font-bold">
            <Icon className="size-5 shrink-0 text-primary" />
            {title}
          </h2>
          {description && (
            <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
