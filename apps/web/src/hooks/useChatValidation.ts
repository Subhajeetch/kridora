import { useCallback, useState } from "react";
import { CHAT_LINK_ERROR, containsChatLink } from "@kridora/shared";

export function useChatValidation() {
  const [error, setError] = useState<string | null>(null);
  const validate = useCallback((text: string) => {
    const blocked = containsChatLink(text);
    setError(blocked ? CHAT_LINK_ERROR : null);
    return !blocked;
  }, []);
  return { error, setError, validate };
}
