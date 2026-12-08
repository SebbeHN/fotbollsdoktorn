import type { Prisma } from "@prisma/client";

// Note: prisma/seed.ts keeps its own copy of the role and category lists because it also builds demo
// data on top of them. Keep the two in sync when changing either.
const SPECIAL_ROLES = [
  { name: "Hörnläggare", color: "#eab308" },
  { name: "Frisparksläggare", color: "#eab308" },
  { name: "Löpare 1", color: "#2563eb" },
  { name: "Löpare 2", color: "#2563eb" },
  { name: "Löpare 3", color: "#2563eb" },
  { name: "Löpare 4", color: "#2563eb" },
  { name: "Löpare 5", color: "#2563eb" },
  { name: "Andra boll 1", color: "#2563eb" },
  { name: "Andra boll 2", color: "#2563eb" },
  { name: "Stanna hemma 1", color: "#2563eb" },
  { name: "Stanna hemma 2", color: "#2563eb" },
  { name: "Första stolpen", color: "#2563eb" },
  { name: "Zon 11", color: "#2563eb" },
  { name: "Zon 12", color: "#2563eb" },
  { name: "Zon 13", color: "#2563eb" },
  { name: "Zon 21", color: "#2563eb" },
  { name: "Zon 22", color: "#2563eb" },
  { name: "Zon 23", color: "#2563eb" },
  { name: "Stanna framme", color: "#2563eb" },
];

const OFFENSIVE: Record<string, string[]> = {
  Hörnor: ["Hörna vänster", "Hörna höger"],
  Frisparkar: ["Frispark vänster", "Frispark höger", "Central frispark", "Indirekt frispark"],
  Inkast: ["Inkast"],
  Straffar: ["Straff"],
  Avspark: ["Avspark"],
};

const DEFENSIVE: Record<string, string[]> = {
  Hörnor: ["Försvara hörna vänster", "Försvara hörna höger"],
  Frisparkar: ["Försvara frispark", "Försvara indirekt frispark"],
  Inkast: ["Försvara inkast"],
};

/**
 * Creates a team with everything a coach needs to start: a default 4-3-3 lineup (empty), a role for each
 * formation position, the standard special roles and the set piece category tree with empty situations.
 * Positions are shared by all teams and must already exist (created by the seed / first migration data).
 */
export async function createTeamWithDefaults(
  tx: Prisma.TransactionClient,
  input: { name: string; season?: string | null; ownerEmail: string }
) {
  const positions = await tx.position.findMany({ orderBy: { sortOrder: "asc" } });
  if (positions.length === 0) throw new Error("Positions are missing; run the seed once to create them.");

  const team = await tx.team.create({ data: { name: input.name, season: input.season ?? null } });

  const lineup = await tx.lineup.create({
    data: { teamId: team.id, name: "Startelva 4-3-3", formation: "4-3-3", isDefault: true },
  });
  await tx.lineupAssignment.createMany({
    data: positions.map((p) => ({ lineupId: lineup.id, positionId: p.id, playerId: null })),
  });

  await tx.tacticalRole.createMany({
    data: [
      ...positions.map((p) => ({ teamId: team.id, name: p.name, type: "POSITIONAL" as const, positionId: p.id })),
      ...SPECIAL_ROLES.map((r) => ({ teamId: team.id, name: r.name, type: "SPECIAL" as const, color: r.color })),
    ],
  });

  for (const [rootName, type, tree] of [
    ["Offensiva", "OFFENSIVE", OFFENSIVE],
    ["Defensiva", "DEFENSIVE", DEFENSIVE],
  ] as const) {
    const root = await tx.setPieceCategory.create({ data: { teamId: team.id, name: rootName, type } });
    for (const [categoryName, setPieces] of Object.entries(tree)) {
      const category = await tx.setPieceCategory.create({
        data: { teamId: team.id, name: categoryName, type, parentId: root.id },
      });
      await tx.setPiece.createMany({ data: setPieces.map((name) => ({ categoryId: category.id, name, type })) });
    }
  }

  await tx.user.upsert({
    where: { email: input.ownerEmail },
    update: { teamId: team.id, role: "HEAD_COACH" },
    create: { email: input.ownerEmail, name: input.ownerEmail.split("@")[0], teamId: team.id, role: "HEAD_COACH" },
  });
  return team;
}
