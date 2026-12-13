export const ID_TOKEN_KEY = "portal.idToken";
const VERIFIER_KEY = "portal.pkceVerifier";

export interface Session {
  idToken: string;
  groups: string[];
}

function decodeClaims(token: string): { exp?: number; "cognito:groups"?: string[] } | null {
  try {
    const part = token.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part));
  } catch {
    return null;
  }
}

/** UI-only convenience. The Lambda function URL is what actually enforces the admin group. */
export function getSession(): Session | null {
  if (typeof sessionStorage === "undefined") return null;
  const idToken = sessionStorage.getItem(ID_TOKEN_KEY);
  const claims = idToken && decodeClaims(idToken);
  if (!idToken || !claims || (claims.exp ?? 0) * 1000 < Date.now()) return null;
  return { idToken, groups: claims["cognito:groups"] ?? [] };
}

export const isAdmin = (s: Session | null) => !!s?.groups.includes("admin");

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

function redirectUri() {
  return `${window.location.origin}/auth/callback.html`;
}

export async function startSignIn(): Promise<void> {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  window.location.assign(authorizeUrl(challenge));
}

export function authorizeUrl(challenge?: string): string {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID ?? "",
    redirect_uri: typeof window === "undefined" ? "" : redirectUri(),
    scope: "openid email profile",
    identity_provider: "Google",
  });
  if (challenge) {
    params.set("code_challenge", challenge);
    params.set("code_challenge_method", "S256");
  }
  return `${process.env.NEXT_PUBLIC_COGNITO_DOMAIN}/oauth2/authorize?${params}`;
}

/** Finishes the authorization-code + PKCE flow and stores the ID token. */
export async function completeSignIn(code: string): Promise<boolean> {
  const res = await fetch(`${process.env.NEXT_PUBLIC_COGNITO_DOMAIN}/oauth2/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: process.env.NEXT_PUBLIC_COGNITO_CLIENT_ID ?? "",
      code,
      redirect_uri: redirectUri(),
      code_verifier: sessionStorage.getItem(VERIFIER_KEY) ?? "",
    }),
  });
  if (!res.ok) return false;
  const { id_token } = (await res.json()) as { id_token: string };
  sessionStorage.setItem(ID_TOKEN_KEY, id_token);
  sessionStorage.removeItem(VERIFIER_KEY);
  return true;
}

export function signOut() {
  sessionStorage.removeItem(ID_TOKEN_KEY);
}
