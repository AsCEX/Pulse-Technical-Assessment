CREATE TABLE "SessionBlock" (
    "blockerId" TEXT NOT NULL,
    "blockedId" TEXT NOT NULL,

    CONSTRAINT "SessionBlock_pkey" PRIMARY KEY ("blockerId", "blockedId"),
    CONSTRAINT "SessionBlock_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "Presence"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SessionBlock_blockedId_fkey" FOREIGN KEY ("blockedId") REFERENCES "Presence"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "SessionBlock_blockedId_idx" ON "SessionBlock"("blockedId");
