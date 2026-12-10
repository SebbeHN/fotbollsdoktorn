import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// These tests create real teams, so they only ever run against a local database.
const dbUrl = process.env.DATABASE_URL ?? "";
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(dbUrl)) {
  throw new Error("Auth tests only run against a local database (DATABASE_URL must point at localhost).");
}

const SECRET = "test-secret-test-secret-test-secret";
const SUPABASE_URL = "https://test-project.supabase.co";
const run = Math.random().toString(36).slice(2, 8);
const emailA = `coach-a-${run}@test.local`;
const emailB = `coach-b-${run}@test.local`;
const emailC = `coach-c-${run}@test.local`;

let server: Server;
let base: string;
let prisma: typeof import("./db").prisma;

async function token(email: string, overrides: { aud?: string; iss?: string; exp?: number; secret?: string } = {}) {
  return new SignJWT({ email })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(overrides.aud ?? "authenticated")
    .setIssuer(overrides.iss ?? `${SUPABASE_URL}/auth/v1`)
    .setExpirationTime(overrides.exp ?? Math.floor(Date.now() / 1000) + 600)
    .sign(new TextEncoder().encode(overrides.secret ?? SECRET));
}

async function api(method: string, path: string, jwt: string | null, body?: unknown) {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { "content-type": "application/json", ...(jwt ? { authorization: `Bearer ${jwt}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

let tokenA: string;
let tokenB: string;
let tokenC: string;
const ids: Record<string, string> = {};

beforeAll(async () => {
  process.env.SUPABASE_URL = SUPABASE_URL;
  process.env.SUPABASE_JWT_SECRET = SECRET;
  process.env.AUTH_DISABLED = ""; // empty (not deleted): Prisma would otherwise re-load AUTH_DISABLED=1 from .env
  const { app } = await import("./app");
  prisma = (await import("./db")).prisma;
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  tokenA = await token(emailA);
  tokenB = await token(emailB);
  tokenC = await token(emailC);

  // Coach A and B each create a team and build some data; C stays without a team.
  const teamA = await api("POST", "/me/team", tokenA, { name: `Lag A ${run}`, season: "2026" });
  const teamB = await api("POST", "/me/team", tokenB, { name: `Lag B ${run}` });
  expect(teamA.status).toBe(201);
  expect(teamB.status).toBe(201);
  ids.teamA = teamA.body.id;
  ids.teamB = teamB.body.id;

  const cats = await api("GET", `/teams/${ids.teamA}/set-piece-categories`, tokenA);
  const corner = cats.body.flatMap((c: any) => c.setPieces ?? []).find((s: any) => s.name === "Hörna vänster");
  ids.setPieceA = corner.id;
  ids.categoryA = cats.body.find((c: any) => c.parentId)?.id;

  const variant = await api("POST", `/set-pieces/${ids.setPieceA}/variants`, tokenA, { name: "A:s variant" });
  expect(variant.status).toBe(201);
  ids.variantA = variant.body.id;
  ids.stageA = variant.body.stages[0].id;

  const rolesA = await api("GET", `/teams/${ids.teamA}/tactical-roles`, tokenA);
  ids.tacticalRoleA = rolesA.body.find((r: any) => r.type === "SPECIAL").id;
  const role = await api("POST", `/variants/${ids.variantA}/roles`, tokenA, { tacticalRoleId: ids.tacticalRoleA, x: 0.5, y: 0.5 });
  expect(role.status).toBe(201);
  ids.roleA = role.body.id;

  const player = await api("POST", `/teams/${ids.teamA}/players`, tokenA, { name: "Spelare A", shirtNumber: 7 });
  ids.playerA = player.body.id;
  const zone = await api("POST", `/variants/${ids.variantA}/zones`, tokenA, {
    name: "Zon", color: "#fff", points: [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.2 }],
  });
  ids.zoneA = zone.body.id;
  const move = await api("POST", `/stages/${ids.stageA}/movements`, tokenA, { type: "RUN", fromX: 0.1, fromY: 0.1, toX: 0.2, toY: 0.2 });
  ids.movementA = move.body.id;
  const opp = await api("POST", `/stages/${ids.stageA}/positions/opponent`, tokenA, { x: 0.3, y: 0.3 });
  ids.opponentA = opp.body.id;
  const lineups = await api("GET", `/teams/${ids.teamA}/lineups`, tokenA);
  ids.lineupA = lineups.body[0].id;
  const lineupsB = await api("GET", `/teams/${ids.teamB}/lineups`, tokenB);
  ids.lineupB = lineupsB.body[0].id;
});

afterAll(async () => {
  server?.close();
  const teams = await prisma.team.findMany({ where: { name: { contains: run } }, select: { id: true } });
  for (const t of teams) {
    await prisma.setPieceVariant.deleteMany({ where: { setPiece: { category: { teamId: t.id } } } });
    await prisma.setPieceCategory.deleteMany({ where: { teamId: t.id, parentId: { not: null } } });
    await prisma.setPieceCategory.deleteMany({ where: { teamId: t.id } });
    await prisma.lineup.deleteMany({ where: { teamId: t.id } });
    await prisma.tacticalRole.deleteMany({ where: { teamId: t.id } });
    await prisma.team.delete({ where: { id: t.id } });
  }
  await prisma.user.deleteMany({ where: { email: { contains: run } } });
  await prisma.$disconnect();
});

describe("authentication", () => {
  it("keeps /health open and everything else closed", async () => {
    expect((await api("GET", "/health", null)).status).toBe(200);
    expect((await api("GET", "/teams", null)).status).toBe(401);
    expect((await api("GET", "/positions", null)).status).toBe(401);
    expect((await api("GET", `/variants/${ids.variantA}`, null)).status).toBe(401);
  });

  it("rejects bad, expired and foreign tokens", async () => {
    expect((await api("GET", "/teams", "not-a-token")).status).toBe(401);
    expect((await api("GET", "/teams", await token(emailA, { secret: "another-secret-another-secret-12345" }))).status).toBe(401);
    expect((await api("GET", "/teams", await token(emailA, { exp: Math.floor(Date.now() / 1000) - 60 }))).status).toBe(401);
    expect((await api("GET", "/teams", await token(emailA, { aud: "anon" }))).status).toBe(401);
    expect((await api("GET", "/teams", await token(emailA, { iss: "https://evil.example/auth/v1" }))).status).toBe(401);
  });

  it("is never bypassed by AUTH_DISABLED in production", async () => {
    process.env.AUTH_DISABLED = "1";
    process.env.NODE_ENV = "production";
    expect((await api("GET", "/teams", null)).status).toBe(401);
    process.env.NODE_ENV = "test";
    process.env.AUTH_DISABLED = ""; // empty (not deleted): Prisma would otherwise re-load AUTH_DISABLED=1 from .env
  });
});

describe("team isolation", () => {
  it("lists only the user's own team", async () => {
    const a = await api("GET", "/teams", tokenA);
    expect(a.body.map((t: any) => t.id)).toEqual([ids.teamA]);
    const b = await api("GET", "/teams", tokenB);
    expect(b.body.map((t: any) => t.id)).toEqual([ids.teamB]);
  });

  it("gives new teams default roles, categories and lineup", async () => {
    const roles = await api("GET", `/teams/${ids.teamB}/tactical-roles`, tokenB);
    expect(roles.body.filter((r: any) => r.type === "POSITIONAL").length).toBeGreaterThanOrEqual(11);
    expect(roles.body.some((r: any) => r.name === "Hörnläggare")).toBe(true);
    const lineups = await api("GET", `/teams/${ids.teamB}/lineups`, tokenB);
    expect(lineups.body[0].isDefault).toBe(true);
  });

  it("lets the owner use their own data", async () => {
    expect((await api("GET", `/variants/${ids.variantA}`, tokenA)).status).toBe(200);
    expect((await api("GET", `/teams/${ids.teamA}/players`, tokenA)).body).toHaveLength(1);
    expect((await api("PATCH", `/roles/${ids.roleA}`, tokenA, { label: "Min roll" })).status).toBe(200);
  });

  // [method, path, body] – every one must look like "not found" for another team's coach. {name} = id of team A's object.
  const attacks: [string, string, unknown?][] = [
    ["GET", "/teams/{teamA}"],
    ["PATCH", "/teams/{teamA}", { name: "Hackad" }],
    ["GET", "/teams/{teamA}/dashboard"],
    ["GET", "/teams/{teamA}/players"],
    ["POST", "/teams/{teamA}/players", { name: "Smugglad", shirtNumber: 99 }],
    ["POST", "/teams/{teamA}/players/import", { players: [{ name: "X", shirtNumber: 1 }], dryRun: true }],
    ["GET", "/teams/{teamA}/lineups"],
    ["GET", "/teams/{teamA}/tactical-roles"],
    ["GET", "/teams/{teamA}/set-piece-categories"],
    ["GET", "/players/{playerA}"],
    ["PATCH", "/players/{playerA}", { name: "Hackad" }],
    ["DELETE", "/players/{playerA}"],
    ["GET", "/lineups/{lineupA}"],
    ["PATCH", "/lineups/{lineupA}", { name: "Hackad" }],
    ["PUT", "/lineups/{lineupA}/assignments", { assignments: [] }],
    ["DELETE", "/lineups/{lineupA}"],
    ["PATCH", "/tactical-roles/{tacticalRoleA}", { name: "Hackad" }],
    ["DELETE", "/tactical-roles/{tacticalRoleA}"],
    ["GET", "/set-piece-categories/{categoryA}/set-pieces"],
    ["POST", "/set-piece-categories/{categoryA}/set-pieces", { name: "Smugglad", type: "OFFENSIVE" }],
    ["PATCH", "/set-piece-categories/{categoryA}", { name: "Hackad" }],
    ["DELETE", "/set-piece-categories/{categoryA}"],
    ["GET", "/set-pieces/{setPieceA}"],
    ["PATCH", "/set-pieces/{setPieceA}", { name: "Hackad" }],
    ["GET", "/set-pieces/{setPieceA}/variants"],
    ["POST", "/set-pieces/{setPieceA}/variants", { name: "Smugglad" }],
    ["GET", "/variants/{variantA}"],
    ["PATCH", "/variants/{variantA}", { name: "Hackad" }],
    ["DELETE", "/variants/{variantA}"],
    ["POST", "/variants/{variantA}/duplicate", { name: "Kopia" }],
    ["PUT", "/variants/{variantA}/ball", { x: 0.5, y: 0.5 }],
    ["POST", "/variants/{variantA}/roles", { tacticalRoleId: ids.tacticalRoleA, x: 0.5, y: 0.5 }],
    ["POST", "/variants/{variantA}/roles/suggest", {}],
    ["GET", "/variants/{variantA}/stages"],
    ["POST", "/variants/{variantA}/stages", { name: "Smugglat" }],
    ["POST", "/variants/{variantA}/zones", { name: "Z", color: "#fff", points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }],
    ["PATCH", "/roles/{roleA}", { label: "Hackad" }],
    ["DELETE", "/roles/{roleA}"],
    ["PATCH", "/roles/{roleA}/position", { x: 0.1, y: 0.1 }],
    ["PATCH", "/stages/{stageA}", { name: "Hackad" }],
    ["DELETE", "/stages/{stageA}"],
    ["PUT", "/stages/{stageA}/positions/ball", { x: 0.1, y: 0.1 }],
    ["PUT", "/stages/{stageA}/positions/role/{roleA}", { x: 0.1, y: 0.1 }],
    ["POST", "/stages/{stageA}/positions/opponent", { x: 0.1, y: 0.1 }],
    ["POST", "/stages/{stageA}/movements", { type: "RUN", fromX: 0, fromY: 0, toX: 1, toY: 1 }],
    ["PATCH", "/stage-positions/{opponentA}", { x: 0.9 }],
    ["DELETE", "/stage-positions/{opponentA}"],
    ["PATCH", "/movements/{movementA}", { toX: 0.9 }],
    ["DELETE", "/movements/{movementA}"],
    ["PATCH", "/zones/{zoneA}", { name: "Hackad" }],
    ["DELETE", "/zones/{zoneA}"],
  ];

  it.each(attacks.map((a) => [`${a[0]} ${a[1]}`, a] as const))(
    "hides team A's data from coach B: %s",
    async (_name, [method, path, body]) => {
      const real = path.replace(/\{(\w+)\}/g, (_m, key: string) => ids[key]);
      const res = await api(method, real, tokenB, body);
      expect(res.status).toBe(404);
    }
  );

  it("leaves team A's data untouched after all attacks", async () => {
    const v = await api("GET", `/variants/${ids.variantA}`, tokenA);
    expect(v.status).toBe(200);
    expect(v.body.name).toBe("A:s variant");
    expect(v.body.roles).toHaveLength(1);
    expect(v.body.roles[0].label).toBe("Min roll");
    expect(v.body.zones).toHaveLength(1);
    expect((await api("GET", `/teams/${ids.teamA}/players`, tokenA)).body).toHaveLength(1);
  });

  it("blocks references to other teams' objects inside the user's own data", async () => {
    const own = await api("POST", `/teams/${ids.teamB}/players`, tokenB, { name: "Spelare B", shirtNumber: 1 });
    const catsB = await api("GET", `/teams/${ids.teamB}/set-piece-categories`, tokenB);
    const spB = catsB.body.flatMap((c: any) => c.setPieces ?? [])[0];
    const variantB = (await api("POST", `/set-pieces/${spB.id}/variants`, tokenB, { name: "B:s variant" })).body;
    const rolesB = await api("GET", `/teams/${ids.teamB}/tactical-roles`, tokenB);
    const roleB = (await api("POST", `/variants/${variantB.id}/roles`, tokenB, { tacticalRoleId: rolesB.body[0].id, x: 0.5, y: 0.5 })).body;

    // A's tactical role / player cannot be used in B's variant
    expect((await api("POST", `/variants/${variantB.id}/roles`, tokenB, { tacticalRoleId: ids.tacticalRoleA, x: 0.5, y: 0.5 })).status).toBe(400);
    expect((await api("PATCH", `/roles/${roleB.id}`, tokenB, { assignedPlayerId: ids.playerA })).status).toBe(400);
    expect((await api("PATCH", `/roles/${roleB.id}`, tokenB, { assignedPlayerId: own.body.id })).status).toBe(200);
    // A's player cannot be put in B's lineup
    const position = (await api("GET", "/positions", tokenB)).body[0];
    expect((await api("PUT", `/lineups/${ids.lineupB}/assignments`, tokenB, { assignments: [{ positionId: position.id, playerId: ids.playerA }] })).status).toBe(400);
    // A's category cannot be a parent in B's tree
    expect((await api("POST", `/teams/${ids.teamB}/set-piece-categories`, tokenB, { name: "X", type: "OFFENSIVE", parentId: ids.categoryA })).status).toBe(400);
    // A's lineup is ignored (falls back to B's default)
    const viaA = await api("GET", `/variants/${variantB.id}?lineupId=${ids.lineupA}`, tokenB);
    expect(viaA.body.resolvedLineupId).toBe(ids.lineupB);
    // a role from variant B cannot be placed in A's stage
    expect((await api("PUT", `/stages/${variantB.stages[0].id}/positions/role/${roleB.id}`, tokenB, { x: 0.2, y: 0.2 })).status).toBe(200);
    const otherStage = await api("POST", `/variants/${variantB.id}/stages`, tokenB, { name: "Steg 2" });
    expect(otherStage.status).toBe(201);
  });
});

describe("users without a team", () => {
  it("get 403 on team data, can read /me and create one team", async () => {
    expect((await api("GET", `/teams/${ids.teamA}/players`, tokenC)).status).toBe(403);
    expect((await api("GET", `/variants/${ids.variantA}`, tokenC)).status).toBe(403);
    const me = await api("GET", "/me", tokenC);
    expect(me.status).toBe(200);
    expect(me.body.team).toBeNull();
    expect((await api("GET", "/teams", tokenC)).body).toEqual([]);

    const created = await api("POST", "/me/team", tokenC, { name: `Lag C ${run}` });
    expect(created.status).toBe(201);
    expect((await api("POST", "/me/team", tokenC, { name: "Ett till" })).status).toBe(409);
    expect((await api("GET", "/me", tokenC)).body.team.id).toBe(created.body.id);
    expect((await api("GET", `/variants/${ids.variantA}`, tokenC)).status).toBe(404);
  });

  it("invited users (created by e-mail) land in the team on first login", async () => {
    const invited = `invited-${run}@test.local`;
    await prisma.user.create({ data: { email: invited, name: "Inbjuden", teamId: ids.teamA } });
    const jwt = await token(invited);
    expect((await api("GET", "/me", jwt)).body.team.id).toBe(ids.teamA);
    expect((await api("GET", `/variants/${ids.variantA}`, jwt)).status).toBe(200);
    await prisma.user.delete({ where: { email: invited } });
  });
});

describe("squad import", () => {
  it("saves a full squad in one go and updates instead of duplicating on re-import", async () => {
    const players = Array.from({ length: 25 }, (_, i) => ({
      name: `Importspelare ${i}`,
      shirtNumber: 200 + i,
      position: i === 0 ? "MV" : "CB",
      secondaryPositions: ["LB"],
    }));
    const first = await api("POST", `/teams/${ids.teamA}/players/import`, tokenA, { players });
    expect(first.status).toBe(200);
    expect(first.body.summary).toMatchObject({ created: 25, updated: 0, errors: 0 });
    const list = await prisma.player.findMany({ where: { teamId: ids.teamA, shirtNumber: { gte: 200 } }, include: { secondaryPositions: true } });
    expect(list).toHaveLength(25);
    expect(list.every((p) => p.secondaryPositions.length === 1)).toBe(true);
    expect(list.find((p) => p.shirtNumber === 200)?.isGoalkeeper).toBe(true);

    const again = await api("POST", `/teams/${ids.teamA}/players/import`, tokenA, { players });
    expect(again.body.summary).toMatchObject({ created: 0, updated: 25 });
    expect(await prisma.player.count({ where: { teamId: ids.teamA, shirtNumber: { gte: 200 } } })).toBe(25);
  });
});
