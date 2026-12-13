import { startAuthentication, startRegistration } from "@simplewebauthn/browser";

export function passkeysSupported(): boolean {
  return typeof window !== "undefined" && typeof window.PublicKeyCredential !== "undefined";
}

export async function authenticateWithPasskey(optionsJSON: unknown) {
  return startAuthentication({ optionsJSON: optionsJSON as Parameters<typeof startAuthentication>[0]["optionsJSON"] });
}

export async function registerPasskey(optionsJSON: unknown) {
  return startRegistration({ optionsJSON: optionsJSON as Parameters<typeof startRegistration>[0]["optionsJSON"] });
}

export function passkeyErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") return "Passkey sign-in didn't work. Use your username below.";
    if (error.name === "SecurityError") return "This browser won't allow passkeys on this address. Use your username below.";
  }
  return "Passkey didn't work. Use your username below.";
}
