/**
 * Connects an e-mail address to a team, so that person lands in that team on their first login.
 * Used to hand the existing team to its owner, or to invite a coach into a team.
 *
 *   npm run team:assign --workspace=@fotbollsdoktorn/api -- anna@klubb.se            (only one team exists)
 *   npm run team:assign --workspace=@fotbollsdoktorn/api -- anna@klubb.se <teamId>
 *
 * Runs against whichever database DATABASE_URL points at.
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const [emailArg, teamIdArg] = process.argv.slice(2);
  const email = emailArg?.trim().toLowerCase();
  if (!email || !email.includes("@")) throw new Error("Usage: team:assign <email> [teamId]");

  const teams = await prisma.team.findMany({ orderBy: { createdAt: "asc" } });
  const team = teamIdArg ? teams.find((t) => t.id === teamIdArg) : teams.length === 1 ? teams[0] : undefined;
  if (!team) {
    console.error("Pick a team id:\n" + teams.map((t) => `  ${t.id}  ${t.name}`).join("\n"));
    process.exit(1);
  }

  const user = await prisma.user.upsert({
    where: { email },
    update: { teamId: team.id, role: "HEAD_COACH" },
    create: { email, name: email.split("@")[0], teamId: team.id, role: "HEAD_COACH" },
  });
  console.log(`${user.email} is now a head coach of "${team.name}".`);
}

main()
  .catch((e) => {
    console.error(e.message ?? e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
