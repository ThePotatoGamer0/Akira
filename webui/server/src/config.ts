export type TrustProxySetting = boolean | number | string;

export type ServerConfig = {
  isProduction: boolean;
  port: number;
  sessionSecret: string;
  internalSecret: string;
  trustProxy: TrustProxySetting;
  trustCloudflare: boolean;
};

function parseTrustProxy(raw: string | undefined): TrustProxySetting {
  if (raw === undefined || raw === "") return 1;
  if (raw === "false" || raw === "0") return false;
  if (raw === "true") return true;
  if (/^\d+$/.test(raw)) return Number(raw);
  return raw;
}

/**
 * Validate the WebUI server environment before it starts accepting requests.
 * Production refuses to boot without real signing/internal secrets.
 */
export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const isProduction = env["NODE_ENV"] === "production";
  const rawSessionSecret = env["SESSION_SECRET"]?.trim() ?? "";
  if (isProduction && (!rawSessionSecret || rawSessionSecret === "dev-change-me")) {
    throw new Error(
      "SESSION_SECRET is required in production. Set it to a long random string before starting Akira.",
    );
  }
  const internalSecret = env["AKIRA_INTERNAL_SECRET"]?.trim() ?? "";
  if (isProduction && !internalSecret) {
    throw new Error(
      "AKIRA_INTERNAL_SECRET is required in production. Set it to a long random string before starting Akira.",
    );
  }
  const rawPort = env["WEBUI_SERVER_PORT"]?.trim() ?? "";
  const port = rawPort === "" ? 3333 : Number(rawPort);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`WEBUI_SERVER_PORT must be a valid port number (got "${rawPort}").`);
  }
  return {
    isProduction,
    port,
    sessionSecret: rawSessionSecret || "dev-change-me",
    internalSecret,
    trustProxy: parseTrustProxy(env["TRUST_PROXY"]?.trim()),
    trustCloudflare: env["TRUST_CLOUDFLARE"] !== "0",
  };
}
