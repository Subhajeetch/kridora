export interface ParsedUserAgent {
  browser: string;
  os: string;
  deviceType: "mobile" | "tablet" | "desktop";
  label: string;
}

/** Parses a browser User-Agent string into a concise human-readable device summary. */
export function describeUserAgent(
  userAgent: string | null | undefined,
): ParsedUserAgent {
  const ua = (userAgent ?? "").trim();
  if (!ua) {
    return {
      browser: "Unknown browser",
      os: "Unknown device",
      deviceType: "desktop",
      label: "Browser session",
    };
  }

  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/CriOS\//i.test(ua) || (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)))
    browser = "Chrome";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";

  let os = "Unknown OS";
  let deviceType: "mobile" | "tablet" | "desktop" = "desktop";

  if (/iPad|Tablet/i.test(ua)) {
    os = "iPadOS";
    deviceType = "tablet";
  } else if (/iPhone|iPod/i.test(ua)) {
    os = "iOS";
    deviceType = "mobile";
  } else if (/Android/i.test(ua)) {
    os = "Android";
    deviceType = /Mobile/i.test(ua) ? "mobile" : "tablet";
  } else if (/Windows/i.test(ua)) {
    os = "Windows";
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    os = "macOS";
  } else if (/CrOS/i.test(ua)) {
    os = "ChromeOS";
  } else if (/Linux/i.test(ua)) {
    os = "Linux";
  }

  return {
    browser,
    os,
    deviceType,
    label: `${browser} on ${os}`,
  };
}

export function formatSessionTimestamp(
  value: Date | string | null | undefined,
): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function extractAuthErrorMessage(
  error:
    | { message?: string | undefined; code?: string | undefined }
    | null
    | undefined,
  fallback: string,
): string {
  if (!error) return fallback;
  switch (error.code) {
    case "INVALID_PASSWORD":
      return "Your current password is incorrect. Please try again.";
    case "PASSWORD_TOO_SHORT":
      return "New password must be at least 8 characters long.";
    case "PASSWORD_TOO_LONG":
      return "New password is too long.";
    case "SESSION_EXPIRED":
    case "UNAUTHENTICATED":
      return "Your session expired. Please sign in again.";
    default:
      return error.message || fallback;
  }
}
