export type WebAuthnConfig = { rpID: string; origins: string[] };

/** WebAuthn needs exact origins; wildcard origin rules are not valid here. */
function exactOrigins(raw: string): string[] {
  const origins: string[] = [];
  for (const entry of raw.split(",").map((part) => part.trim()).filter(Boolean)) {
    if (entry.includes("*")) continue;
    try {
      origins.push(new URL(entry).origin);
    } catch {
      // Skip malformed entries.
    }
  }
  return [...new Set(origins)];
}

/**
 * Passkeys are bound to the client origin and its registrable domain.
 * Missing config disables passkeys; it never falls back to a placeholder.
 */
export function webauthnConfig(): WebAuthnConfig | null {
  const rpID = process.env["WEBAUTHN_RP_ID"]?.trim() ?? "";
  const origins = exactOrigins(process.env["WEBAUTHN_ORIGINS"] ?? "");
  if (!rpID || origins.length === 0) {
    console.warn(
      "Passkeys are disabled: set WEBAUTHN_RP_ID and WEBAUTHN_ORIGINS to the client's domain and origin(s).",
    );
    return null;
  }
  return { rpID, origins };
}
