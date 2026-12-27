import { Button } from "@/components/ui/button";
import type { ProfileSectionContext } from "./profile-types";

export function GuestProgressPrompt({
  onOpenAuthDialog,
}: Pick<ProfileSectionContext, "onOpenAuthDialog">) {
  return (
    <section className="rounded-2xl bg-[#fff5eb] p-4 sm:p-5">
      <h3 className="text-base font-semibold text-foreground">
        Keep your progress
      </h3>
      <p className="mt-1 text-sm leading-5 sm:leading-relaxed text-[#685346]">
        Guest profiles expire after 5 days of inactivity. Create an account to
        keep your XP, player ID and game history.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2 sm:mt-4">
        <Button
          type="button"
          className="shadow-sm"
          onClick={() => onOpenAuthDialog("signup")}
        >
          Create account
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="text-[#74412a]"
          onClick={() => onOpenAuthDialog("login")}
        >
          Log in
        </Button>
      </div>
    </section>
  );
}
