import type { NextFunction, Request, Response } from "express";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { forgetUser, isAdminEmail } from "../auth";
import { copyVariants, transferTeam, TransferError } from "../services/teamTransfer";

/** Platform administration: users, teams, and moving data between coaches. Admins only. */
export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.user?.isAdmin) return res.status(403).json({ error: "Endast för administratörer" });
  next();
}

export const adminRouter = Router();

adminRouter.get("/users", async (_req, res) => {
  const users = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    include: { team: { select: { id: true, name: true } } },
  });
  res.json(
    users.map((u) => ({
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      disabled: u.disabled,
      isAdmin: isAdminEmail(u.email),
      createdAt: u.createdAt,
      team: u.team,
    }))
  );
});

adminRouter.get("/teams", async (_req, res) => {
  const teams = await prisma.team.findMany({
    orderBy: { createdAt: "asc" },
    include: { users: { select: { email: true, disabled: true } }, _count: { select: { players: true } } },
  });
  const variantCounts = await Promise.all(
    teams.map((t) => prisma.setPieceVariant.count({ where: { setPiece: { category: { teamId: t.id } } } }))
  );
  res.json(
    teams.map((t, i) => ({
      id: t.id,
      name: t.name,
      season: t.season,
      createdAt: t.createdAt,
      players: t._count.players,
      variants: variantCounts[i],
      members: t.users,
    }))
  );
});

async function targetUser(req: Request, res: Response) {
  const user = await prisma.user.findUnique({ where: { id: String(req.params.id) } });
  if (!user) {
    res.status(404).json({ error: "Användaren finns inte" });
    return null;
  }
  if (isAdminEmail(user.email)) {
    res.status(400).json({ error: "Administratörer kan inte stängas av eller tas bort" });
    return null;
  }
  return user;
}

/** Suspends or re-enables an account. Nothing is deleted, so it can be undone at any time. */
async function setDisabled(req: Request, res: Response, disabled: boolean) {
  const user = await targetUser(req, res);
  if (!user) return;
  await prisma.user.update({ where: { id: user.id }, data: { disabled } });
  forgetUser(user.email);
  res.json({ ok: true, disabled });
}
adminRouter.post("/users/:id/disable", (req, res) => setDisabled(req, res, true));
adminRouter.post("/users/:id/enable", (req, res) => setDisabled(req, res, false));

/** Deletes the account. The team and its data stay and can be handed to someone else. */
adminRouter.delete("/users/:id", async (req, res) => {
  const user = await targetUser(req, res);
  if (!user) return;
  await prisma.user.delete({ where: { id: user.id } });
  forgetUser(user.email);
  res.status(204).end();
});

const transferSchema = z.object({
  fromEmail: z.string().email(),
  toEmail: z.string().email(),
  keepFrom: z.boolean().optional(),
  dryRun: z.boolean().optional(),
});

adminRouter.post("/transfer-team", async (req, res) => {
  const parsed = transferSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Ogiltiga e-postadresser" });
  try {
    const result = await prisma.$transaction(async (tx) => {
      const r = await transferTeam(tx, parsed.data);
      if (parsed.data.dryRun) throw Object.assign(new Error("dry-run"), { result: r });
      return r;
    });
    forgetUser(parsed.data.fromEmail);
    forgetUser(parsed.data.toEmail);
    res.json({ dryRun: false, ...result });
  } catch (e: any) {
    if (e.message === "dry-run") return res.json({ dryRun: true, ...e.result });
    if (e instanceof TransferError) return res.status(400).json({ error: e.message });
    throw e;
  }
});

const copySchema = z.object({
  fromEmail: z.string().email(),
  toEmail: z.string().email(),
  variantIds: z.array(z.string()).optional(),
  dryRun: z.boolean().optional(),
});

adminRouter.post("/copy-variants", async (req, res) => {
  const parsed = copySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Ogiltiga e-postadresser" });
  const [from, to] = await Promise.all([
    prisma.user.findUnique({ where: { email: parsed.data.fromEmail.toLowerCase() } }),
    prisma.user.findUnique({ where: { email: parsed.data.toEmail.toLowerCase() } }),
  ]);
  if (!from?.teamId) return res.status(400).json({ error: `${parsed.data.fromEmail} tillhör inget lag` });
  if (!to?.teamId) {
    return res.status(400).json({ error: `${parsed.data.toEmail} har inget lag än. Låt personen logga in och skapa sitt lag först.` });
  }
  try {
    const report = await prisma.$transaction(
      async (tx) => {
        const r = await copyVariants(tx, {
          fromTeamId: from.teamId!,
          toTeamId: to.teamId!,
          variantIds: parsed.data.variantIds,
        });
        if (parsed.data.dryRun) throw Object.assign(new Error("dry-run"), { report: r });
        return r;
      },
      { timeout: 60_000 }
    );
    res.json({ dryRun: false, ...report });
  } catch (e: any) {
    if (e.message === "dry-run") return res.json({ dryRun: true, ...e.report });
    if (e instanceof TransferError) return res.status(400).json({ error: e.message });
    throw e;
  }
});
