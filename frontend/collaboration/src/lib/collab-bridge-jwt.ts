import { createPrivateKey, createPublicKey, sign as cryptoSign } from "node:crypto";

export const DEFAULT_COLLAB_BRIDGE_JWT_ISSUER = "https://connectvee-collab-bridge.internal";
export const COLLAB_BRIDGE_JWT_AUDIENCE = "connectvee-collab-iframe";
export const COLLAB_BRIDGE_JWT_KID = "collab-bridge-1";
export const COLLAB_BRIDGE_JWT_TTL_SECONDS = 120;

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function getCollabBridgeJwtIssuer(env: NodeJS.ProcessEnv = process.env): string {
  return (env.COLLAB_BRIDGE_JWT_ISSUER || "").trim() || DEFAULT_COLLAB_BRIDGE_JWT_ISSUER;
}

export function getCollabBridgePrivateKeyPem(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = (env.COLLAB_BRIDGE_JWT_PRIVATE_KEY || "").trim();
  if (!raw) return null;
  const unquoted = raw.replace(/^["']|["']$/g, "");
  const normalized = unquoted.replace(/\\r\\n/g, "\n").replace(/\\n/g, "\n").replace(/\r\n/g, "\n").trim();
  return normalized || null;
}

export interface BridgeJwtInput {
  subject: string;
  name: string;
  roomId: string;
  memberId: string;
  role: "host" | "participant";
  ttlSeconds?: number;
  nowSeconds?: number;
  issuer?: string;
  privateKeyPem?: string;
}

export function signCollabBridgeJwt(input: BridgeJwtInput): { token: string; expiresAt: number } {
  const pem = input.privateKeyPem ?? getCollabBridgePrivateKeyPem();
  if (!pem) {
    throw new Error("COLLAB_BRIDGE_JWT_PRIVATE_KEY is not configured.");
  }
  if (!/^[a-f0-9]{16}$/.test(input.roomId)) {
    throw new Error("Invalid collaboration room ID.");
  }
  if (!/^(host|guest)-[a-f0-9]{24}$/.test(input.memberId)) {
    throw new Error("Invalid collaboration member ID.");
  }
  if (input.role !== "host" && input.role !== "participant") {
    throw new Error("Invalid collaboration role.");
  }

  const privateKey = createPrivateKey(pem);
  const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const ttl = Math.max(30, Math.min(300, Math.floor(input.ttlSeconds ?? COLLAB_BRIDGE_JWT_TTL_SECONDS)));
  const exp = now + ttl;
  const issuer = input.issuer ?? getCollabBridgeJwtIssuer();

  const header = base64UrlEncode(
    JSON.stringify({ alg: "RS256", typ: "JWT", kid: COLLAB_BRIDGE_JWT_KID }),
  );
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: issuer,
      aud: COLLAB_BRIDGE_JWT_AUDIENCE,
      sub: input.subject,
      name: input.name,
      iat: now,
      nbf: now - 5,
      exp,
      scope: "collab_room",
      purpose: "collaboration-embed",
      collab_room: input.roomId,
      collab_member: input.memberId,
      collab_role: input.role,
    }),
  );
  const signingInput = `${header}.${payload}`;
  const signature = cryptoSign("RSA-SHA256", Buffer.from(signingInput), privateKey);
  return {
    token: `${signingInput}.${base64UrlEncode(signature)}`,
    expiresAt: exp * 1000,
  };
}

export function buildJwksDataUriFromPrivateKey(privateKeyPem: string): string {
  const publicKey = createPublicKey(privateKeyPem);
  const jwk = publicKey.export({ format: "jwk" }) as Record<string, unknown>;
  const jwks = {
    keys: [
      {
        ...jwk,
        use: "sig",
        alg: "RS256",
        kid: COLLAB_BRIDGE_JWT_KID,
      },
    ],
  };
  return `data:application/json;base64,${Buffer.from(JSON.stringify(jwks)).toString("base64")}`;
}
