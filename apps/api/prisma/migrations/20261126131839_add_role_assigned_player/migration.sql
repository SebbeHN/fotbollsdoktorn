-- AlterTable
ALTER TABLE "SetPieceRole" ADD COLUMN     "assignedPlayerId" TEXT;

-- AddForeignKey
ALTER TABLE "SetPieceRole" ADD CONSTRAINT "SetPieceRole_assignedPlayerId_fkey" FOREIGN KEY ("assignedPlayerId") REFERENCES "Player"("id") ON DELETE SET NULL ON UPDATE CASCADE;
