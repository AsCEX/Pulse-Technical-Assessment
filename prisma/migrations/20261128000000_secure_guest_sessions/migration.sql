ALTER TABLE "Presence"
ADD COLUMN "tokenHash" TEXT,
ADD COLUMN "pendingTo" TEXT,
ADD COLUMN "pendingAt" TIMESTAMP(3),
ADD COLUMN "connectedTo" TEXT,
ADD COLUMN "lastInviteAt" TIMESTAMP(3);

CREATE INDEX "Signal_createdAt_idx" ON "Signal"("createdAt");
CREATE INDEX "Signal_toId_createdAt_idx" ON "Signal"("toId", "createdAt");
DROP INDEX "Signal_toId_idx";
