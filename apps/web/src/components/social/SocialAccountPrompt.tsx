import { MessageCircleMore, UserRoundPlus } from "lucide-react";
import { Button } from "@/components/ui/button";

const titles = {
  chats: "Chat with friends",
  friends: "Add friends",
  status: "Share your status",
};

interface SocialAccountPromptProps {
  feature: keyof typeof titles;
  isGuest: boolean;
  onAuth: (mode: "login" | "signup") => void;
}

export function SocialAccountPrompt({
  feature,
  isGuest,
  onAuth,
}: SocialAccountPromptProps) {
  const Heading = feature === "chats" ? "h1" : "h2";
  const Icon = feature === "friends" ? UserRoundPlus : MessageCircleMore;
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col items-center px-4 py-8 text-center">
      <div aria-hidden="true" className="mb-6 flex items-center justify-center">
        <img
          src="/avatars/male/pfp-4.webp"
          alt=""
          className="size-14 -rotate-12 rounded-full border-[3px] border-white bg-[#ffe4cc] shadow-sm"
        />
        <span className="relative z-10 -mx-2 grid size-[4.5rem] -translate-y-2 place-items-center rounded-[1.6rem] border-[3px] border-white bg-gradient-to-b from-[#ff904f] to-[#ea5015] text-white shadow-[0_8px_20px_-6px_#ed57165c]">
          <Icon className="size-9" strokeWidth={2.2} />
        </span>
        <img
          src="/avatars/female/pfp-8.webp"
          alt=""
          className="size-14 rotate-12 rounded-full border-[3px] border-white bg-[#ffe4cc] shadow-sm"
        />
      </div>
      <Heading className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
        {titles[feature]}
      </Heading>
      <p className="mt-2 max-w-[19rem] text-sm leading-relaxed text-muted-foreground">
        Create an account to add friends, send messages and share your status.
        {isGuest && " You’ll keep your guest XP and game history."}
      </p>
      <Button
        className="mt-6 w-full max-w-64"
        size="lg"
        onClick={() => onAuth("signup")}
      >
        Create account
      </Button>
      <p className="mt-4 text-sm text-muted-foreground">
        Already have an account?{" "}
        <button
          type="button"
          className="cursor-pointer rounded font-semibold text-[#b54212] hover:underline focus-visible:ring-2 focus-visible:ring-primary"
          onClick={() => onAuth("login")}
        >
          Log in
        </button>
      </p>
    </div>
  );
}
