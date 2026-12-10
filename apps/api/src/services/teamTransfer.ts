import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

/**
 * Hands a whole team (players, lineups, set pieces, everything) to another e-mail address.
 * By default the previous owner loses access; with keepFrom both can use the team.
 * Refuses when the receiver already belongs to a different team, so no team is ever orphaned.
 */
export async function transferTeam(tx: Tx, input: { fromEmail: string; toEmail: string; keepFrom?: boolean }) {
  const fromEmail = input.fromEmail.trim().toLowerCase();
  const toEmail = input.toEmail.trim().toLowerCase();
  if (!toEmail.includes("@")) throw new TransferError("Ogiltig e-postadress: " + input.toEmail);
  if (fromEmail === toEmail) throw new TransferError("Avsändare och mottagare är samma adress");

  const from = await tx.user.findUnique({ where: { email: fromEmail }, include: { team: true } });
  if (!from?.team) throw new TransferError(`${fromEmail} tillhör inget lag`);

  const to = await tx.user.findUnique({ where: { email: toEmail } });
  if (to?.teamId && to.teamId !== from.teamId) {
    throw new TransferError(`${toEmail} tillhör redan ett annat lag. Använd "kopiera varianter" i stället.`);
  }

  await tx.user.upsert({
    where: { email: toEmail },
    update: { teamId: from.teamId, role: "HEAD_COACH" },
    create: { email: toEmail, name: toEmail.split("@")[0], teamId: from.teamId, role: "HEAD_COACH" },
  });
  if (!input.keepFrom) await tx.user.update({ where: { email: fromEmail }, data: { teamId: null } });

  return { teamId: from.team.id, teamName: from.team.name, fromKept: Boolean(input.keepFrom) };
}

/** Expected problems with a readable message (as opposed to bugs). */
export class TransferError extends Error {}

export interface CopyReport {
  copied: { setPiece: string; name: string; roles: number; stages: number; zones: number; arrows: number }[];
  skipped: { setPiece: string; name: string; reason: string }[];
}

const variantInclude = {
  setPiece: { include: { category: true } },
  stages: { orderBy: { order: "asc" as const }, include: { positions: true, movements: true } },
  roles: { orderBy: { sortOrder: "asc" as const }, include: { tacticalRole: true, instruction: true, positions: true } },
  zones: true,
} satisfies Prisma.SetPieceVariantInclude;

/**
 * Copies set piece variants from one team to another. Roles are matched to the target team's roles by
 * name (created if missing), situations by name (created under the same category if missing).
 * Players are never copied: a copied role keeps its lineup position, so the target team's own lineup
 * decides who plays it. Existing variants in the target are never touched or overwritten.
 */
export async function copyVariants(
  tx: Tx,
  input: { fromTeamId: string; toTeamId: string; variantIds?: string[] }
): Promise<CopyReport> {
  if (input.fromTeamId === input.toTeamId) throw new TransferError("Källa och mål är samma lag");
  const sources = await tx.setPieceVariant.findMany({
    where: {
      setPiece: { category: { teamId: input.fromTeamId } },
      ...(input.variantIds ? { id: { in: input.variantIds } } : {}),
    },
    include: variantInclude,
    orderBy: { createdAt: "asc" },
  });

  const targetRoles = await tx.tacticalRole.findMany({
    where: { OR: [{ teamId: input.toTeamId }, { teamId: null }] },
  });
  const roleFor = async (src: { name: string; type: "POSITIONAL" | "SPECIAL"; positionId: string | null; color: string | null }) => {
    const found = targetRoles.find((r) => r.name.toLowerCase() === src.name.toLowerCase() && r.type === src.type);
    if (found) return found;
    const created = await tx.tacticalRole.create({
      data: { teamId: input.toTeamId, name: src.name, type: src.type, positionId: src.positionId, color: src.color },
    });
    targetRoles.push(created);
    return created;
  };

  const report: CopyReport = { copied: [], skipped: [] };
  for (const v of sources) {
    const label = { setPiece: v.setPiece.name, name: v.name };
    const category = v.setPiece.category;

    let target = await tx.setPiece.findFirst({
      where: {
        name: { equals: v.setPiece.name, mode: "insensitive" },
        type: v.setPiece.type,
        category: { teamId: input.toTeamId },
      },
      include: { variants: { select: { name: true } } },
    });
    if (!target) {
      const targetCategory = await tx.setPieceCategory.findFirst({
        where: {
          teamId: input.toTeamId,
          name: { equals: category.name, mode: "insensitive" },
          type: category.type,
          parentId: { not: null },
        },
      });
      if (!targetCategory) {
        report.skipped.push({ ...label, reason: `Målet saknar kategorin "${category.name}"` });
        continue;
      }
      target = await tx.setPiece.create({
        data: { categoryId: targetCategory.id, name: v.setPiece.name, type: v.setPiece.type },
        include: { variants: { select: { name: true } } },
      });
    }

    const taken = new Set(target.variants.map((x) => x.name.toLowerCase()));
    let name = v.name;
    while (taken.has(name.toLowerCase())) name += " (kopia)";

    const copy = await tx.setPieceVariant.create({
      data: {
        setPieceId: target.id,
        name,
        description: v.description,
        tacticalPurpose: v.tacticalPurpose,
        priority: v.priority,
        signal: v.signal,
        notes: v.notes,
        isActive: v.isActive,
        stages: {
          create: v.stages.map((s) => ({
            order: s.order,
            name: s.name,
            triggerDescription: s.triggerDescription,
            note: s.note,
            durationMs: s.durationMs,
          })),
        },
      },
      include: { stages: true },
    });
    const stageId = new Map(v.stages.map((s) => [s.id, copy.stages.find((c) => c.order === s.order)!.id]));

    // Bulk inserts with ids made here: one round trip per row is too slow over the production pooler.
    const roleId = new Map<string, string>();
    const roleRows: Prisma.SetPieceRoleCreateManyInput[] = [];
    const instructionRows: Prisma.SetPieceInstructionCreateManyInput[] = [];
    const positionRows: Prisma.SetPiecePositionCreateManyInput[] = [];
    for (const r of v.roles) {
      const tactical = await roleFor(r.tacticalRole);
      const id = randomUUID();
      roleId.set(r.id, id);
      roleRows.push({
        id,
        variantId: copy.id,
        tacticalRoleId: tactical.id,
        assignedPositionId: r.assignedPositionId,
        label: r.label,
        colorOverride: r.colorOverride,
        sortOrder: r.sortOrder,
      });
      if (r.instruction) {
        instructionRows.push({
          setPieceRoleId: id,
          primary: r.instruction.primary,
          secondary: r.instruction.secondary,
          onLossOfBall: r.instruction.onLossOfBall,
          timing: r.instruction.timing,
          priority: r.instruction.priority,
        });
      }
      for (const p of r.positions) {
        positionRows.push({ setPieceRoleId: id, stageId: stageId.get(p.stageId)!, entityType: p.entityType, x: p.x, y: p.y, label: p.label });
      }
    }
    if (roleRows.length) await tx.setPieceRole.createMany({ data: roleRows });
    if (instructionRows.length) await tx.setPieceInstruction.createMany({ data: instructionRows });

    const movementRows: Prisma.SetPieceMovementCreateManyInput[] = [];
    for (const s of v.stages) {
      for (const p of s.positions.filter((p) => !p.setPieceRoleId)) {
        positionRows.push({ stageId: stageId.get(s.id)!, entityType: p.entityType, x: p.x, y: p.y, label: p.label });
      }
      for (const m of s.movements) {
        movementRows.push({
          stageId: stageId.get(s.id)!,
          setPieceRoleId: m.setPieceRoleId ? (roleId.get(m.setPieceRoleId) ?? null) : null,
          type: m.type,
          fromX: m.fromX,
          fromY: m.fromY,
          toX: m.toX,
          toY: m.toY,
          label: m.label,
        });
      }
    }
    if (positionRows.length) await tx.setPiecePosition.createMany({ data: positionRows });
    if (movementRows.length) await tx.setPieceMovement.createMany({ data: movementRows });
    const arrows = movementRows.length;
    if (v.zones.length) {
      await tx.setPieceZone.createMany({
        data: v.zones.map((z) => ({ variantId: copy.id, name: z.name, color: z.color, points: z.points as Prisma.InputJsonValue })),
      });
    }
    report.copied.push({ ...label, name, roles: v.roles.length, stages: v.stages.length, zones: v.zones.length, arrows });
  }
  return report;
}
