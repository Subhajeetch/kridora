import {
  Coins,
  Gamepad2,
  Home,
  SlidersHorizontal,
  Trophy,
  User as UserIcon,
  UserPlus,
} from "lucide-react";
import { Link } from "react-router";
import { AuthPanel } from "@/components/AuthPanel";
import { buttonVariants } from "@/components/ui/button";

interface ProfileSignedOutViewProps {
  onSignedIn: () => void;
}

export function ProfileSignedOutView({
  onSignedIn,
}: ProfileSignedOutViewProps) {
  return (
    <section className="w-full pt-2 sm:pt-4">
      <div className="grid gap-5 lg:grid-cols-12 lg:items-start lg:gap-6">
        {/* Left Column: Cozy Profile Benefits & Audio Settings Link */}
        <div className="cozy-card relative overflow-hidden rounded-[32px] p-6 sm:p-8 lg:col-span-5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -right-20 size-64 rounded-full bg-[radial-gradient(circle,rgba(255,225,198,0.65)_0%,rgba(255,225,198,0)_68%)]"
          />

          <div className="relative z-10">
            <div className="grid size-12 place-items-center rounded-2xl bg-[#fde5cf] text-primary shadow-xs">
              <UserIcon className="size-6" />
            </div>

            <h1 className="mt-4 font-display text-3xl leading-[1.1] font-bold tracking-tight text-foreground sm:text-4xl">
              Your Kridora <span className="brand-wordmark">Profile</span>
            </h1>

            <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
              Sign in with Google or email, create a new account, or jump right
              in as a guest to add friends, chat in real time, and track your
              stats.
            </p>

            <ul className="mt-6 space-y-2.5">
              <li className="flex items-start gap-3 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#fde5cf] text-[#c25914]">
                  <Coins className="size-4.5" />
                </span>
                <div>
                  <p className="font-display text-sm font-semibold text-foreground">
                    Rings &amp; XP Levels
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Earn Rings and level up your profile across matches.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#dcf5e4] text-[#1b6b3a]">
                  <UserPlus className="size-4.5" />
                </span>
                <div>
                  <p className="font-display text-sm font-semibold text-foreground">
                    Friends &amp; Real-Time Chats
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Share your 6-digit Player User ID to add friends, post
                    24-hour status notes, and message anytime.
                  </p>
                </div>
              </li>

              <li className="flex items-start gap-3 rounded-2xl border border-[#7c4e2e]/10 bg-[#fcf7f2] p-3.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[#f4eae1] text-[#8c4c22]">
                  <Trophy className="size-4.5" />
                </span>
                <div>
                  <p className="font-display text-sm font-semibold text-foreground">
                    Victories &amp; Win Rate
                  </p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Track your games played, wins, and lifetime performance.
                  </p>
                </div>
              </li>
            </ul>

            <div className="mt-6 flex flex-wrap gap-2.5 border-t border-[#7c4e2e]/10 pt-5">
              <Link
                to="/profile/audio"
                className={buttonVariants({
                  variant: "secondary",
                  size: "sm",
                })}
              >
                <SlidersHorizontal className="size-3.5 text-primary" />
                <span>Audio Settings</span>
              </Link>
              <Link
                to="/games"
                className={buttonVariants({
                  variant: "outline",
                  size: "sm",
                })}
              >
                <Gamepad2 className="size-3.5 text-primary" />
                <span>Browse games</span>
              </Link>
              <Link
                to="/"
                className={buttonVariants({
                  variant: "outline",
                  size: "sm",
                })}
              >
                <Home className="size-3.5" />
                <span>Home</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Right Column: Inline Login / Sign Up / Guest Card */}
        <div className="cozy-card rounded-[32px] p-6 sm:p-8 lg:col-span-7">
          <AuthPanel
            initialMode="login"
            variant="page"
            onSuccess={onSignedIn}
          />
        </div>
      </div>
    </section>
  );
}
