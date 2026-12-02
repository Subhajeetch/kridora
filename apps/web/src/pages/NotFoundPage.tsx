import { Compass, Gamepad2, Home } from "lucide-react";
import { Link } from "react-router";
import { buttonVariants } from "@/components/ui/button";

export default function NotFoundPage() {
  return (
    <section className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center py-12 text-center">
      <div className="cozy-card flex w-full flex-col items-center rounded-[32px] p-8 sm:p-10">
        <div className="grid size-16 place-items-center rounded-[22px] bg-[#fde5cf] text-primary">
          <Compass className="size-8" />
        </div>

        <span className="mt-4 rounded-full bg-[#f4eae1] px-3 py-1 font-display text-xs font-semibold text-[#7d7068]">
          404 · Page not found
        </span>

        <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          We couldn&apos;t find that page
        </h1>

        <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
          The link may be outdated, or that game isn&apos;t available right now.
        </p>

        <div className="mt-7 flex w-full flex-col gap-2.5 sm:flex-row">
          <Link
            to="/games"
            className={buttonVariants({
              size: "lg",
              className: "flex-1",
            })}
          >
            <Gamepad2 className="size-4" />
            <span>Browse games</span>
          </Link>

          <Link
            to="/"
            className={buttonVariants({
              variant: "secondary",
              size: "lg",
              className: "flex-1",
            })}
          >
            <Home className="size-4" />
            <span>Home</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
