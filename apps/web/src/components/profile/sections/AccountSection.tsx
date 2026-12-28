import type { AccountDetails } from "@kridora/shared";
import {
  AlertCircle,
  Check,
  CircleCheck,
  Clock3,
  KeyRound,
  Link2,
  LockKeyhole,
  Mail,
  RefreshCw,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { GoogleIcon } from "@/components/AuthPanel";
import { Button } from "@/components/ui/button";
import { fetchAccountDetailsApi, SocialApiError } from "@/lib/social-api";
import { formatMemberFullDate } from "@/lib/user-profile";
import { GuestProgressPrompt } from "../GuestProgressPrompt";
import type { ProfileSectionContext } from "../profile-types";

type AccountProps = Pick<
  ProfileSectionContext,
  "identity" | "onOpenAuthDialog"
>;

export function AccountContent({
  identity,
  onOpenAuthDialog,
  children,
}: AccountProps & {
  children: (account: AccountDetails) => ReactNode;
}) {
  const [account, setAccount] = useState<AccountDetails | null>(null);
  const [error, setError] = useState<SocialApiError | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (identity.isGuest) return;
    const controller = new AbortController();
    void fetchAccountDetailsApi(identity.id, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setAccount(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof SocialApiError
            ? err
            : new SocialApiError(
                "NETWORK_ERROR",
                "Couldn’t load your account. Check your connection and try again.",
                0,
              ),
        );
      });
    return () => controller.abort();
  }, [identity.id, identity.isGuest, attempt]);

  if (identity.isGuest)
    return <GuestProgressPrompt onOpenAuthDialog={onOpenAuthDialog} />;
  if (error)
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
      >
        <AlertCircle className="size-5 shrink-0" />
        <p className="min-w-36 flex-1">{error.message}</p>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setError(null);
            setAttempt((n) => n + 1);
          }}
        >
          <RefreshCw /> Retry
        </Button>
      </div>
    );
  if (!account || account.userId !== identity.id)
    return (
      <div role="status" className="space-y-4">
        <span className="sr-only">Loading account details…</span>
        <div className="h-28 animate-pulse rounded-3xl bg-secondary/70" />
        <div className="h-36 animate-pulse rounded-3xl bg-secondary/70" />
      </div>
    );
  return children(account);
}

export function AccountSection(props: AccountProps) {
  return (
    <AccountContent {...props}>
      {({ email, emailVerified, providers }) => (
        <div className="space-y-4">
          <section className="rounded-3xl border border-border bg-white p-4 sm:p-5">
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <Mail className="size-5 text-primary" /> Email address
            </h2>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-secondary/50 px-4 py-3.5">
              <p className="min-w-0 text-sm font-semibold wrap-anywhere">
                {email}
              </p>
              {emailVerified ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                  <CircleCheck className="size-3.5" /> Verified
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                  <Clock3 className="size-3.5" /> Pending verification
                </span>
              )}
            </div>
          </section>
          <section className="rounded-3xl border border-border bg-white p-4 sm:p-5">
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <Link2 className="size-5 text-primary" /> Connected accounts
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              Ways you can sign in to Kridora.
            </p>
            {providers.length ? (
              <ul className="mt-4 divide-y border-t">
                {providers.map(({ providerId, linkedAt }, index) => {
                  const linkedDate = formatMemberFullDate(linkedAt);
                  return (
                    <li
                      key={`${providerId}:${linkedAt}:${index}`}
                      className="flex items-center gap-3 pt-4 not-last:pb-4"
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-2xl border border-border bg-white">
                        {providerId === "google" ? (
                          <GoogleIcon className="size-5" />
                        ) : (
                          <KeyRound className="size-4.5 text-primary" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-semibold wrap-anywhere">
                          {providerId === "credential"
                            ? "Email and password"
                            : providerId === "google"
                              ? "Google"
                              : providerId}
                        </h3>
                        {linkedDate && (
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            Linked {linkedDate}
                          </p>
                        )}
                      </div>
                      <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-800">
                        <Check className="size-4" /> Connected
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-muted-foreground">
                No linked sign-in methods found.
              </p>
            )}
          </section>
          <p className="flex items-center gap-2 px-1 text-xs leading-relaxed text-muted-foreground">
            <LockKeyhole className="size-3.5 shrink-0" /> Only you can see these
            details.
          </p>
        </div>
      )}
    </AccountContent>
  );
}
