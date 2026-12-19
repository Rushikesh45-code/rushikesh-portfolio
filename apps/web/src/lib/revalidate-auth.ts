import { timingSafeEqual } from "node:crypto";

/**
 * Compares the x-revalidate-secret header against REVALIDATE_SECRET using
 * constant-time comparison over equal-length UTF-8 buffers.
 */
export function isAuthorizedRevalidate(
  headerValue: string | null | undefined,
  secret: string | undefined,
): boolean {
  if (
    !secret ||
    secret.trim().length === 0 ||
    !headerValue ||
    headerValue.length === 0
  ) {
    return false;
  }

  const provided = Buffer.from(headerValue, "utf8");
  const expected = Buffer.from(secret, "utf8");

  if (provided.length !== expected.length) {
    return false;
  }

  return timingSafeEqual(provided, expected);
}
