import "express-session";

declare module "express-session" {
  interface SessionData {
    userId?: string;
    authMethod?: "password" | "passkey" | "discord_dm";
    /** 1 = password alias, 2 = Discord ownership or passkey. */
    assurance?: number;
    assuredAt?: number;
    /** Set once when the session is established; the 180-day absolute cap uses it. */
    createdAt?: number;
    sessionStartedAt?: number;
    lastSeenAt?: number;
    userAgent?: string;
    ip?: string;
    webauthnChallenge?: {
      challenge: string;
      type: "login" | "register";
      expiresAt: number;
    };
  }
}
