import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { forgetUser } from "../auth";
import { createTeamWithDefaults } from "../services/teamSetup";

export const meRouter = Router();

meRouter.get("/", async (req, res) => {
  const user = req.user!;
  const team = user.teamId ? await prisma.team.findUnique({ where: { id: user.teamId } }) : null;
  res.json({ user: { email: user.email, name: user.name, role: user.role, isAdmin: user.isAdmin }, team });
});

const createTeamSchema = z.object({
  name: z.string().trim().min(1).max(120),
  season: z.string().trim().max(40).optional(),
});

/** First-time setup: a signed-in user without a team creates theirs, with default roles and categories. */
meRouter.post("/team", async (req, res) => {
  const user = req.user!;
  if (user.teamId) return res.status(409).json({ error: "Du har redan ett lag" });
  const parsed = createTeamSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });

  const team = await prisma.$transaction(
    (tx) => createTeamWithDefaults(tx, { ...parsed.data, ownerEmail: user.email }),
    { timeout: 30_000 }
  );
  forgetUser(user.email);
  res.status(201).json(team);
});
