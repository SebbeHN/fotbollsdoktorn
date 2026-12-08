import express from "express";
import cors from "cors";
import { teamsRouter } from "./routes/teams";
import { playersRouter, teamPlayersRouter } from "./routes/players";
import { positionsRouter } from "./routes/positions";
import { tacticalRolesRouter, teamTacticalRolesRouter } from "./routes/tacticalRoles";
import { lineupsRouter, teamLineupsRouter } from "./routes/lineups";
import { setPieceCategoriesRouter, teamSetPieceCategoriesRouter } from "./routes/setPieceCategories";
import { setPiecesRouter, categorySetPiecesRouter } from "./routes/setPieces";
import {
  setPieceVariantsRouter,
  setPieceVariantsForSetPieceRouter,
  setPieceRolesRouter,
  variantRolesRouter,
} from "./routes/setPieceVariants";
import { variantStagesRouter, stagesRouter, movementsRouter, stagePositionsRouter } from "./routes/stages";
import { variantZonesRouter, zonesRouter } from "./routes/zones";
import { meRouter } from "./routes/me";
import { adminRouter, requireAdmin } from "./routes/admin";
import { authenticate } from "./auth";
import { guard } from "./access";

export const app = express();

app.use(cors());
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true }));

// Everything below requires a signed-in user.
app.use("/api", authenticate);
app.use("/api/me", meRouter);
app.use("/api/admin", requireAdmin, adminRouter);
app.use("/api/positions", positionsRouter); // shared reference data, same for every team

// Each router is guarded so that it can only reach resources of the user's own team (see access.ts).
const team = guard("team", { param: "teamId" });
app.use("/api/teams/:teamId/players", team, teamPlayersRouter);
app.use("/api/teams/:teamId/tactical-roles", team, teamTacticalRolesRouter);
app.use("/api/teams/:teamId/lineups", team, teamLineupsRouter);
app.use("/api/teams/:teamId/set-piece-categories", team, teamSetPieceCategoriesRouter);
app.use("/api/teams", guard("team", { segment: true }), teamsRouter);

app.use("/api/players", guard("player", { segment: true }), playersRouter);
app.use("/api/tactical-roles", guard("tacticalRole", { segment: true }), tacticalRolesRouter);
app.use("/api/lineups", guard("lineup", { segment: true }), lineupsRouter);
app.use(
  "/api/set-piece-categories/:categoryId/set-pieces",
  guard("category", { param: "categoryId" }),
  categorySetPiecesRouter
);
app.use("/api/set-piece-categories", guard("category", { segment: true }), setPieceCategoriesRouter);
app.use(
  "/api/set-pieces/:setPieceId/variants",
  guard("setPiece", { param: "setPieceId" }),
  setPieceVariantsForSetPieceRouter
);
app.use("/api/set-pieces", guard("setPiece", { segment: true }), setPiecesRouter);
app.use("/api/variants/:variantId/roles", guard("variant", { param: "variantId" }), variantRolesRouter);
app.use("/api/variants/:variantId/stages", guard("variant", { param: "variantId" }), variantStagesRouter);
app.use("/api/variants/:variantId/zones", guard("variant", { param: "variantId" }), variantZonesRouter);
app.use("/api/variants", guard("variant", { segment: true }), setPieceVariantsRouter);
app.use("/api/roles", guard("role", { segment: true }), setPieceRolesRouter);
app.use("/api/stages", guard("stage", { segment: true }), stagesRouter);
app.use("/api/stage-positions", guard("stagePosition", { segment: true }), stagePositionsRouter);
app.use("/api/movements", guard("movement", { segment: true }), movementsRouter);
app.use("/api/zones", guard("zone", { segment: true }), zonesRouter);

// Not found + error handling
app.use((_req, res) => res.status(404).json({ error: "Not found" }));

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});
