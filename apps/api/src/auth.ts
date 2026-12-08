import type { NextFunction, Request, Response } from "express";
import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify } from "jose";
import { prisma } from "./db";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: string;
  teamId: string | null;
  isAdmin: boolean;
  disabled: boolean;
}

/** Platform admins are listed in ADMIN_EMAILS (comma separated). They cannot be created or removed from
 * inside the app, and they can never be suspended. */
export function isAdminEmail(email: string) {
  return (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.trim().toLowerCase());
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/**
 * Authentication against Supabase Auth.
 *
 * The web app signs users in with Supabase and sends the access token as `Authorization: Bearer …`.
 * Tokens are verified offline: with the project's public keys (SUPABASE_URL → JWKS) or, for projects
 * on the legacy shared secret, with SUPABASE_JWT_SECRET. Anything else is rejected, so a missing
 * configuration can never leave the API open.
 *
 * Local development can skip login with AUTH_DISABLED=1; that is ignored when NODE_ENV=production.
 */
const supabaseUrl = () => process.env.SUPABASE_URL?.replace(/\/$/, "");

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;
function keySet() {
  const url = supabaseUrl();
  if (!url) return undefined;
  jwks ??= createRemoteJWKSet(new URL(`${url}/auth/v1/.well-known/jwks.json`));
  return jwks;
}

export function authDisabled() {
  return process.env.AUTH_DISABLED === "1" && process.env.NODE_ENV !== "production";
}

interface TokenIdentity {
  email: string;
  name: string;
}

async function verifyToken(token: string): Promise<TokenIdentity | null> {
  try {
    const { alg } = decodeProtectedHeader(token);
    const url = supabaseUrl();
    const options = { audience: "authenticated", ...(url ? { issuer: `${url}/auth/v1` } : {}) };
    let payload;
    if (alg === "HS256" && process.env.SUPABASE_JWT_SECRET) {
      const secret = new TextEncoder().encode(process.env.SUPABASE_JWT_SECRET);
      ({ payload } = await jwtVerify(token, secret, { ...options, algorithms: ["HS256"] }));
    } else {
      const keys = keySet();
      if (!keys) return null;
      ({ payload } = await jwtVerify(token, keys, { ...options, algorithms: ["ES256", "RS256"] }));
    }
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    if (!email) return null;
    const meta = (payload.user_metadata ?? {}) as { full_name?: string; name?: string };
    return { email, name: meta.full_name ?? meta.name ?? email.split("@")[0] };
  } catch {
    return null;
  }
}

const cache = new Map<string, { user: AuthUser; expires: number }>();
const CACHE_MS = 15_000;

/** Call after a user's team changes so the next request sees it immediately. */
export function forgetUser(email: string) {
  cache.delete(email.toLowerCase());
}

async function loadUser(identity: TokenIdentity): Promise<AuthUser> {
  const hit = cache.get(identity.email);
  if (hit && hit.expires > Date.now()) return hit.user;

  // Users are matched on e-mail: Supabase only issues tokens for verified addresses, and a coach can be
  // invited to a team by e-mail before they have ever logged in.
  let row = await prisma.user.findUnique({ where: { email: identity.email } });
  if (!row) {
    try {
      row = await prisma.user.create({ data: { email: identity.email, name: identity.name } });
    } catch {
      // Two first requests at once: the other one created the row.
      row = await prisma.user.findUnique({ where: { email: identity.email } });
    }
  }
  if (!row) throw new Error("Could not load user");
  const user: AuthUser = {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    teamId: row.teamId,
    isAdmin: isAdminEmail(row.email),
    disabled: row.disabled,
  };
  cache.set(identity.email, { user, expires: Date.now() + CACHE_MS });
  return user;
}

let devUser: AuthUser | undefined;
async function loadDevUser(): Promise<AuthUser> {
  if (devUser) return devUser;
  const team = await prisma.team.findFirst({ orderBy: { createdAt: "asc" } });
  const user: AuthUser = {
    id: "dev",
    email: "dev@localhost",
    name: "Lokal utveckling",
    role: "HEAD_COACH",
    teamId: team?.id ?? null,
    isAdmin: true,
    disabled: false,
  };
  if (team) devUser = user;
  return user;
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  try {
    if (authDisabled()) {
      req.user = await loadDevUser();
      return next();
    }
    const header = req.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) return res.status(401).json({ error: "Inloggning krävs" });
    if (!supabaseUrl() && !process.env.SUPABASE_JWT_SECRET) {
      console.error("Auth is not configured: set SUPABASE_URL (and optionally SUPABASE_JWT_SECRET)");
      return res.status(503).json({ error: "Inloggning är inte konfigurerad" });
    }
    const identity = await verifyToken(token);
    if (!identity) return res.status(401).json({ error: "Ogiltig eller utgången inloggning" });
    const user = await loadUser(identity);
    // A suspended account is refused everywhere, except for admins (who can never lock themselves out).
    if (user.disabled && !user.isAdmin) return res.status(403).json({ error: "ACCOUNT_DISABLED" });
    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}
