import { ApiError } from "./errors";

interface Account {
  isAnonymous: boolean;
}

export function assertRegisteredAccount(user: Account | null | undefined) {
  if (!user) {
    throw new ApiError("UNAUTHENTICATED", "Please log in to continue.");
  }
  if (user.isAnonymous !== false) {
    throw new ApiError(
      "ACCOUNT_REQUIRED",
      "Create an account or log in to use this feature.",
    );
  }
}

export function assertSocialTarget(target: Account) {
  if (target.isAnonymous !== false) {
    throw new ApiError(
      "GUEST_TARGET",
      "Guests can’t receive friend requests, messages or invites.",
    );
  }
}
