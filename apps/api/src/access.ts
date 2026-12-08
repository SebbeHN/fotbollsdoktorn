import type { NextFunction, Request, Response } from "express";
import { prisma } from "./db";

/**
 * Team access control. Every resource belongs to exactly one team (directly, or through its parents),
 * and a user may only touch resources of their own team. Guards are mounted in app.ts in front of each
 * router, so a route can never be reached without the check.
 */
export type ResourceKind =
  | "team"
  | "player"
  | "lineup"
  | "tacticalRole"
  | "category"
  | "setPiece"
  | "variant"
  | "role"
  | "stage"
  | "stagePosition"
  | "movement"
  | "zone";

/** `undefined` = does not exist, `null` = shared by all teams (read-only), otherwise the owning team. */
export async function teamIdOf(kind: ResourceKind, id: string): Promise<string | null | undefined> {
  switch (kind) {
    case "team":
      return id;
    case "player":
      return (await prisma.player.findUnique({ where: { id }, select: { teamId: true } }))?.teamId;
    case "lineup":
      return (await prisma.lineup.findUnique({ where: { id }, select: { teamId: true } }))?.teamId;
    case "tacticalRole":
      return (await prisma.tacticalRole.findUnique({ where: { id }, select: { teamId: true } }))?.teamId;
    case "category":
      return (await prisma.setPieceCategory.findUnique({ where: { id }, select: { teamId: true } }))?.teamId;
    case "setPiece":
      return (
        await prisma.setPiece.findUnique({ where: { id }, select: { category: { select: { teamId: true } } } })
      )?.category.teamId;
    case "variant":
      return (
        await prisma.setPieceVariant.findUnique({
          where: { id },
          select: { setPiece: { select: { category: { select: { teamId: true } } } } },
        })
      )?.setPiece.category.teamId;
    case "role":
      return (
        await prisma.setPieceRole.findUnique({
          where: { id },
          select: { variant: { select: { setPiece: { select: { category: { select: { teamId: true } } } } } } },
        })
      )?.variant.setPiece.category.teamId;
    case "stage":
      return (
        await prisma.setPieceStage.findUnique({
          where: { id },
          select: { variant: { select: { setPiece: { select: { category: { select: { teamId: true } } } } } } },
        })
      )?.variant.setPiece.category.teamId;
    case "stagePosition":
      return (
        await prisma.setPiecePosition.findUnique({
          where: { id },
          select: {
            stage: {
              select: { variant: { select: { setPiece: { select: { category: { select: { teamId: true } } } } } } },
            },
          },
        })
      )?.stage.variant.setPiece.category.teamId;
    case "movement":
      return (
        await prisma.setPieceMovement.findUnique({
          where: { id },
          select: {
            stage: {
              select: { variant: { select: { setPiece: { select: { category: { select: { teamId: true } } } } } } },
            },
          },
        })
      )?.stage.variant.setPiece.category.teamId;
    case "zone":
      return (
        await prisma.setPieceZone.findUnique({
          where: { id },
          select: { variant: { select: { setPiece: { select: { category: { select: { teamId: true } } } } } } },
        })
      )?.variant.setPiece.category.teamId;
  }
}

/** Returns an error message when the user may not use the resource, otherwise null. */
export async function checkAccess(
  req: Request,
  kind: ResourceKind,
  id: string
): Promise<{ status: number; error: string } | null> {
  const user = req.user;
  if (!user?.teamId) return { status: 403, error: "Du tillhör inget lag ännu" };
  const owner = await teamIdOf(kind, id);
  // Someone else's resources look exactly like missing ones, so ids cannot be probed.
  if (owner === undefined) return { status: 404, error: "Hittades inte" };
  if (owner === null) {
    return req.method === "GET" ? null : { status: 403, error: "Delade objekt kan inte ändras" };
  }
  if (owner !== user.teamId) return { status: 404, error: "Hittades inte" };
  return null;
}

type IdSource = { param: string } | { segment: true };

/** Guard for routes mounted on a path that contains the id (`/teams/:teamId/...`) or whose first path
 * segment is the id (`/players/:id`). Paths without an id (list/create on the mount root) pass through. */
export function guard(kind: ResourceKind, source: IdSource) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = "param" in source ? req.params[source.param] : req.path.split("/")[1];
      if (!id) return next();
      const denied = await checkAccess(req, kind, id);
      if (denied) return res.status(denied.status).json({ error: denied.error });
      next();
    } catch (err) {
      next(err);
    }
  };
}

/** For ids that arrive in a request body: true when they all belong to the user's team (or are shared). */
export async function allOwnedByTeam(
  teamId: string,
  kind: "player" | "tacticalRole" | "category" | "lineup",
  ids: (string | null | undefined)[]
): Promise<boolean> {
  const unique = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  if (unique.length === 0) return true;
  const owners = await Promise.all(unique.map((id) => teamIdOf(kind, id)));
  return owners.every((o) => o === teamId || (kind === "tacticalRole" && o === null));
}
