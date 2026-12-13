/** Keep redirects inside the app; `//evil.example` and absolute URLs are rejected. */
export function safeNext(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  if (raw === "/login" || raw.startsWith("/login/") || raw.startsWith("/login?")) return "/";
  return raw;
}

export function loginHref(username?: string, next?: string): string {
  const params = new URLSearchParams();
  if (username) params.set("u", username);
  if (next) params.set("next", next);
  const query = params.toString();
  return `/login${query ? `?${query}` : ""}`;
}

export function usernameHref(username: string, next?: string): string {
  const params = new URLSearchParams({ u: username });
  if (next) params.set("next", next);
  return `/login/username?${params.toString()}`;
}

export function dmVerifyHref(username: string, next?: string): string {
  const params = new URLSearchParams({ u: username });
  if (next) params.set("next", next);
  return `/login/dmverify?${params.toString()}`;
}
