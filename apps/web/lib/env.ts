/**
 * Centralized frontend environment configuration.
 * Access NEXT_PUBLIC_* variables statically so Next.js can inline them
 * into client bundles at build time.
 */

function normalizeApiUrl(rawValue: string | undefined): string {
  const trimmed = rawValue?.trim();

  if (!trimmed) {
    throw new Error(
      "Missing NEXT_PUBLIC_API_URL. Set it in apps/web/.env.local (e.g. http://localhost:5000/api/v1)."
    );
  }

  return trimmed.replace(/\/+$/, "");
}

export const env = {
  get apiUrl(): string {
    return normalizeApiUrl(process.env.NEXT_PUBLIC_API_URL);
  },
} as const;
