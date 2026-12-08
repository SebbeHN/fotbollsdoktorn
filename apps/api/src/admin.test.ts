import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { SignJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// These tests create real teams, so they only ever run against a local database.
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL ?? "")) {
  throw new Error("Admin tests only run against a local database (DATABASE_URL must point at localhost).");
}

const SECRET = "test-secret-test-secret-test-secret";
const SUPABASE_URL = "https://test-project.supabase.co";
const run = Math.random().toString(36).slice(2, 8);
const adminEmail = `admin-${run}@test.local`;
const emailA = `coach-a-${run}@test.local`;
const emailB = `coach-b-${run}@test.local`;
const emailC = `coach-c-${run}@test.local`;

let server: Server;
let base: string;
let prisma: typeof import("./db").prisma;
let tokens: Record<string, string> = {};
const ids: Record<string, string> = {};

const sign = (email: string) =>
  new SignJWT({ email })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience("authenticated")
    .setIssuer(`${SUPABASE_URL}/auth/v1`)
    .setExpirationTime(Math.floor(Date.now() / 1000) + 600)
    .sign(new TextEncoder().encode(SECRET));

async function api(method: string, path: string, who: string | null, body?: unknown) {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { "content-type": "application/json", ...(who ? { authorization: `Bearer ${tokens[who]}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const variantCount = async (who: string, teamId: string) => {
  const cats = await api("GET", `/teams/${teamId}/set-piece-categories`, who);
  return cats.body.flatMap((c: any) => c.setPieces ?? []).flatMap((s: any) => s.variants).length;
};

beforeAll(async () => {
  process.env.SUPABASE_URL = SUPABASE_URL;
  process.env.SUPABASE_JWT_SECRET = SECRET;
  process.env.ADMIN_EMAILS = ` ${adminEmail.toUpperCase()} , someone-else@test.local`; // case/space tolerant
  process.env.AUTH_DISABLED = ""; // empty (not deleted): Prisma would otherwise re-load AUTH_DISABLED=1 from .env
  const { app } = await import("./app");
  prisma = (await import("./db")).prisma;
  server = app.listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  for (const [k, e] of Object.entries({ admin: adminEmail, a: emailA, b: emailB, c: emailC })) tokens[k] = await sign(e);

  // Coach A builds a variant with players, arrows and a zone; coach B has a team with its own variant.
  ids.teamA = (await api("POST", "/me/team", "a", { name: `Lag A ${run}` })).body.id;
  ids.teamB = (await api("POST", "/me/team", "b", { name: `Lag B ${run}` })).body.id;

  const cats = await api("GET", `/teams/${ids.teamA}/set-piece-categories`, "a");
  const corner = cats.body.flatMap((c: any) => c.setPieces ?? []).find((s: any) => s.name === "Hörna vänster");
  const variant = (await api("POST", `/set-pieces/${corner.id}/variants`, "a", { name: "A:s hörna" })).body;
  ids.variantA = variant.id;
  const stage = variant.stages[0].id;
  const roles = await api("GET", `/teams/${ids.teamA}/tactical-roles`, "a");
  const special = roles.body.find((r: any) => r.name === "Hörnläggare");
  const positional = roles.body.find((r: any) => r.type === "POSITIONAL");
  const r1 = (await api("POST", `/variants/${variant.id}/roles`, "a", { tacticalRoleId: special.id, x: 0.9, y: 0.1 })).body;
  await api("POST", `/variants/${variant.id}/roles`, "a", { tacticalRoleId: positional.id, assignedPositionId: positional.positionId, x: 0.5, y: 0.5 });
  await api("PATCH", `/roles/${r1.id}`, "a", { label: "Taget" });
  await api("PUT", `/roles/${r1.id}/instruction`, "a", { primary: "Slå inåtskruv" });
  await api("POST", `/stages/${stage}/movements`, "a", { setPieceRoleId: r1.id, type: "PASS", fromX: 0.9, fromY: 0.1, toX: 0.95, toY: 0.4 });
  await api("POST", `/variants/${variant.id}/zones`, "a", { name: "Zon", color: "#fff", points: [{ x: 0.1, y: 0.1 }, { x: 0.2, y: 0.2 }] });
  await api("POST", `/stages/${stage}/positions/opponent`, "a", { x: 0.3, y: 0.3, label: "MV" });
  await api("POST", `/teams/${ids.teamA}/players`, "a", { name: "Spelare A", shirtNumber: 7 });

  const catsB = await api("GET", `/teams/${ids.teamB}/set-piece-categories`, "b");
  const spB = catsB.body.flatMap((c: any) => c.setPieces ?? []).find((s: any) => s.name === "Hörna vänster");
  await api("POST", `/set-pieces/${spB.id}/variants`, "b", { name: "B:s egen" });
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

describe("admin access", () => {
  const adminCalls: [string, string, unknown?][] = [
    ["GET", "/admin/users"],
    ["GET", "/admin/teams"],
    ["POST", "/admin/users/x/disable"],
    ["POST", "/admin/users/x/enable"],
    ["DELETE", "/admin/users/x"],
    ["POST", "/admin/transfer-team", { fromEmail: "a@b.se", toEmail: "c@d.se" }],
    ["POST", "/admin/copy-variants", { fromEmail: "a@b.se", toEmail: "c@d.se" }],
  ];
  it.each(adminCalls)("%s %s is closed to anonymous users and normal coaches", async (method, path, body) => {
    expect((await api(method, path, null, body)).status).toBe(401);
    expect((await api(method, path, "a", body)).status).toBe(403);
  });

  it("recognises admins by ADMIN_EMAILS, ignoring case and spaces, and exposes it on /me", async () => {
    expect((await api("GET", "/me", "admin")).body.user.isAdmin).toBe(true);
    expect((await api("GET", "/me", "a")).body.user.isAdmin).toBe(false);
  });

  it("lists users and teams with counts", async () => {
    const users = (await api("GET", "/admin/users", "admin")).body;
    const a = users.find((u: any) => u.email === emailA);
    expect(a.team.name).toBe(`Lag A ${run}`);
    expect(a.disabled).toBe(false);
    expect(users.find((u: any) => u.email === adminEmail).isAdmin).toBe(true);
    const team = (await api("GET", "/admin/teams", "admin")).body.find((t: any) => t.id === ids.teamA);
    expect(team).toMatchObject({ players: 1, variants: 1 });
    expect(team.members.map((m: any) => m.email)).toEqual([emailA]);
  });
});

describe("suspending users", () => {
  it("locks the user out without deleting anything, and can be undone", async () => {
    const userA = (await api("GET", "/admin/users", "admin")).body.find((u: any) => u.email === emailA);
    expect((await api("POST", `/admin/users/${userA.id}/disable`, "admin")).status).toBe(200);

    const blocked = await api("GET", "/me", "a");
    expect(blocked.status).toBe(403);
    expect(blocked.body.error).toBe("ACCOUNT_DISABLED");
    expect((await api("GET", `/variants/${ids.variantA}`, "a")).status).toBe(403);
    // the data is untouched, and other coaches are unaffected
    expect(await variantCount("b", ids.teamB)).toBe(1);
    expect((await prisma.player.count({ where: { teamId: ids.teamA } }))).toBe(1);

    expect((await api("POST", `/admin/users/${userA.id}/enable`, "admin")).status).toBe(200);
    expect((await api("GET", `/variants/${ids.variantA}`, "a")).status).toBe(200);
  });

  it("never suspends or deletes an admin, and 404s unknown users", async () => {
    const admin = (await api("GET", "/admin/users", "admin")).body.find((u: any) => u.email === adminEmail);
    expect((await api("POST", `/admin/users/${admin.id}/disable`, "admin")).status).toBe(400);
    expect((await api("DELETE", `/admin/users/${admin.id}`, "admin")).status).toBe(400);
    expect((await api("POST", "/admin/users/doesnotexist/disable", "admin")).status).toBe(404);
    expect((await api("GET", "/me", "admin")).status).toBe(200);
  });
});

describe("copying variants to another coach", () => {
  it("previews without saving", async () => {
    const dry = await api("POST", "/admin/copy-variants", "admin", { fromEmail: emailA, toEmail: emailB, dryRun: true });
    expect(dry.status).toBe(200);
    expect(dry.body.dryRun).toBe(true);
    expect(dry.body.copied).toHaveLength(1);
    expect(await variantCount("b", ids.teamB)).toBe(1);
  });

  it("copies the whole variant into the receiver's own team and leaves everything else alone", async () => {
    const res = await api("POST", "/admin/copy-variants", "admin", { fromEmail: emailA, toEmail: emailB });
    expect(res.status).toBe(200);
    expect(res.body.copied[0]).toMatchObject({ name: "A:s hörna", roles: 2, stages: 1, zones: 1, arrows: 1 });

    expect(await variantCount("b", ids.teamB)).toBe(2);
    expect(await variantCount("a", ids.teamA)).toBe(1);

    const copy = await prisma.setPieceVariant.findFirstOrThrow({
      where: { name: "A:s hörna", setPiece: { category: { teamId: ids.teamB } } },
      include: {
        roles: { include: { tacticalRole: true, instruction: true } },
        stages: { include: { movements: true, positions: true } },
        zones: true,
      },
    });
    // roles belong to the receiver's team, not the sender's
    expect(copy.roles.every((r) => r.tacticalRole.teamId === ids.teamB)).toBe(true);
    expect(copy.roles.find((r) => r.label === "Taget")?.instruction?.primary).toBe("Slå inåtskruv");
    // arrows point at the copied roles and the opponent marker came along
    expect(copy.roles.map((r) => r.id)).toContain(copy.stages[0].movements[0].setPieceRoleId);
    expect(copy.stages[0].positions.some((p) => p.entityType === "OPPONENT" && p.label === "MV")).toBe(true);
    // no players travel with the variant
    expect(copy.roles.every((r) => r.assignedPlayerId === null)).toBe(true);
    expect(await prisma.player.count({ where: { teamId: ids.teamB } })).toBe(0);
    // the original is still the sender's, with its own roles
    const original = await prisma.setPieceRole.count({ where: { variantId: ids.variantA } });
    expect(original).toBe(2);
  });

  it("never overwrites: copying again adds a (kopia)", async () => {
    await api("POST", "/admin/copy-variants", "admin", { fromEmail: emailA, toEmail: emailB });
    const names = await prisma.setPieceVariant.findMany({
      where: { setPiece: { category: { teamId: ids.teamB } } },
      select: { name: true },
    });
    expect(names.map((n) => n.name).sort()).toEqual(["A:s hörna", "A:s hörna (kopia)", "B:s egen"]);
  });

  it("explains when the receiver has no team yet", async () => {
    const res = await api("POST", "/admin/copy-variants", "admin", { fromEmail: emailA, toEmail: `nobody-${run}@test.local` });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/inget lag/);
  });
});

describe("handing a whole team to another e-mail", () => {
  it("refuses when the receiver already has another team", async () => {
    const res = await api("POST", "/admin/transfer-team", "admin", { fromEmail: emailA, toEmail: emailB });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/annat lag/);
  });

  it("moves the team, the old owner loses access, and the new owner sees everything", async () => {
    await api("GET", "/me", "c"); // C has logged in once, without a team
    const dry = await api("POST", "/admin/transfer-team", "admin", { fromEmail: emailA, toEmail: emailC, dryRun: true });
    expect(dry.body.dryRun).toBe(true);
    expect((await api("GET", "/me", "a")).body.team.id).toBe(ids.teamA); // nothing happened yet

    const res = await api("POST", "/admin/transfer-team", "admin", { fromEmail: emailA, toEmail: emailC });
    expect(res.status).toBe(200);
    expect((await api("GET", "/me", "a")).body.team).toBeNull();
    expect((await api("GET", `/variants/${ids.variantA}`, "a")).status).toBe(403);
    expect((await api("GET", "/me", "c")).body.team.id).toBe(ids.teamA);
    expect((await api("GET", `/variants/${ids.variantA}`, "c")).status).toBe(200);
    expect((await api("GET", `/teams/${ids.teamA}/players`, "c")).body).toHaveLength(1);
  });

  it("can share a team with --keep semantics and survives deleting a user", async () => {
    const res = await api("POST", "/admin/transfer-team", "admin", { fromEmail: emailC, toEmail: emailA, keepFrom: true });
    expect(res.status).toBe(200);
    expect((await api("GET", "/me", "a")).body.team.id).toBe(ids.teamA);
    expect((await api("GET", "/me", "c")).body.team.id).toBe(ids.teamA);

    const userC = (await api("GET", "/admin/users", "admin")).body.find((u: any) => u.email === emailC);
    expect((await api("DELETE", `/admin/users/${userC.id}`, "admin")).status).toBe(204);
    // the team and its data stay, and the other member keeps working
    expect((await api("GET", `/variants/${ids.variantA}`, "a")).status).toBe(200);
    expect(await prisma.team.count({ where: { id: ids.teamA } })).toBe(1);
  });
});
