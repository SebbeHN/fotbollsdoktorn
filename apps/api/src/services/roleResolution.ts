import type { Player } from "@prisma/client";
import { prisma } from "../db";

/**
 * Core resolution rule of the whole system:
 *
 *   SetPieceRole -> assigned player (picked directly, e.g. from the bench)
 *   SetPieceRole -> assigned Position -> current LineupAssignment -> Player
 *
 * A role's instruction and pitch position NEVER depend on a specific player. The coach either picks a
 * lineup position (the player then follows that position in whichever lineup is shown) or a player
 * directly. A direct pick wins. A role with neither has no player ("?" on the pitch).
 */
type RoleRef = { id: string; assignedPositionId: string | null; assignedPlayerId?: string | null };

export async function resolvePlayersForRoles(
  roles: RoleRef[],
  lineupId: string
): Promise<Record<string, Player | null>> {
  const positionIds = Array.from(
    new Set(roles.map((r) => r.assignedPositionId).filter((x): x is string => Boolean(x)))
  );
  const playerIds = Array.from(
    new Set(roles.map((r) => r.assignedPlayerId).filter((x): x is string => Boolean(x)))
  );

  const [assignments, direct] = await Promise.all([
    prisma.lineupAssignment.findMany({
      where: { lineupId, positionId: { in: positionIds } },
      include: { player: true },
    }),
    prisma.player.findMany({ where: { id: { in: playerIds } } }),
  ]);
  const byPosition = new Map(assignments.map((a) => [a.positionId, a.player]));
  const byId = new Map(direct.map((p) => [p.id, p]));

  const result: Record<string, Player | null> = {};
  for (const role of roles) {
    if (role.assignedPlayerId) result[role.id] = byId.get(role.assignedPlayerId) ?? null;
    else result[role.id] = role.assignedPositionId ? byPosition.get(role.assignedPositionId) ?? null : null;
  }
  return result;
}

/** Finds (or creates) the team's default lineup id, used when no lineup is specified. */
export async function getDefaultLineupId(teamId: string): Promise<string | null> {
  const lineup = await prisma.lineup.findFirst({
    where: { teamId, isDefault: true },
    select: { id: true },
  });
  return lineup?.id ?? null;
}
