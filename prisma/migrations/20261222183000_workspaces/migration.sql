-- CreateTable
CREATE TABLE "Workspace" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "kind" TEXT NOT NULL DEFAULT 'team',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME
);

-- Everything that exists today belongs to the original dealership. Written by
-- hand, like the two "workspaceId" backfills below.
INSERT INTO "Workspace" ("id", "kind") VALUES ('default', 'team');

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_BuyBox" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "yearMin" INTEGER,
    "yearMax" INTEGER,
    "maxMileage" INTEGER,
    "acquisitionMin" INTEGER,
    "acquisitionMax" INTEGER,
    "targetRetailMin" INTEGER,
    "targetRetailMax" INTEGER,
    "targetMinGross" INTEGER NOT NULL DEFAULT 3000,
    "radiusMiles" INTEGER NOT NULL DEFAULT 100,
    "makeRules" TEXT NOT NULL DEFAULT '[]',
    "excludedKeywords" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "BuyBox_id_fkey" FOREIGN KEY ("id") REFERENCES "Workspace" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_BuyBox" ("acquisitionMax", "acquisitionMin", "createdAt", "excludedKeywords", "id", "makeRules", "maxMileage", "radiusMiles", "targetMinGross", "targetRetailMax", "targetRetailMin", "updatedAt", "yearMax", "yearMin") SELECT "acquisitionMax", "acquisitionMin", "createdAt", "excludedKeywords", "id", "makeRules", "maxMileage", "radiusMiles", "targetMinGross", "targetRetailMax", "targetRetailMin", "updatedAt", "yearMax", "yearMin" FROM "BuyBox";
DROP TABLE "BuyBox";
ALTER TABLE "new_BuyBox" RENAME TO "BuyBox";
CREATE TABLE "new_Lead" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "vin" TEXT,
    "year" INTEGER,
    "make" TEXT,
    "model" TEXT,
    "trim" TEXT,
    "listingTitle" TEXT,
    "price" INTEGER,
    "miles" INTEGER,
    "distanceMiles" REAL,
    "searchZip" TEXT,
    "searchRadius" INTEGER,
    "city" TEXT,
    "state" TEXT,
    "source" TEXT,
    "vdp_url" TEXT,
    "photo_url" TEXT,
    "stage" TEXT NOT NULL DEFAULT 'New Leads',
    "sellerName" TEXT,
    "sellerPhone" TEXT,
    "watchedAt" DATETIME,
    "passedAt" DATETIME,
    "assignedToId" TEXT,
    "nextAction" TEXT,
    "nextActionAt" DATETIME,
    "nextActionCompletedAt" DATETIME,
    "outcomeReason" TEXT,
    "outcomeNote" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Lead_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Lead_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Lead" ("assignedToId", "city", "createdAt", "distanceMiles", "id", "listingTitle", "make", "miles", "model", "nextAction", "nextActionAt", "nextActionCompletedAt", "outcomeNote", "outcomeReason", "passedAt", "photo_url", "price", "searchRadius", "searchZip", "sellerName", "sellerPhone", "source", "stage", "state", "trim", "updatedAt", "vdp_url", "vin", "watchedAt", "workspaceId", "year") SELECT "assignedToId", "city", "createdAt", "distanceMiles", "id", "listingTitle", "make", "miles", "model", "nextAction", "nextActionAt", "nextActionCompletedAt", "outcomeNote", "outcomeReason", "passedAt", "photo_url", "price", "searchRadius", "searchZip", "sellerName", "sellerPhone", "source", "stage", "state", "trim", "updatedAt", "vdp_url", "vin", "watchedAt", 'default', "year" FROM "Lead";
DROP TABLE "Lead";
ALTER TABLE "new_Lead" RENAME TO "Lead";
CREATE INDEX "Lead_vin_idx" ON "Lead"("vin");
CREATE INDEX "Lead_workspaceId_vin_idx" ON "Lead"("workspaceId", "vin");
CREATE INDEX "Lead_workspaceId_stage_passedAt_createdAt_idx" ON "Lead"("workspaceId", "stage", "passedAt", "createdAt");
CREATE INDEX "Lead_assignedToId_idx" ON "Lead"("assignedToId");
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'member',
    "sessionVersion" INTEGER NOT NULL DEFAULT 0,
    "workspaceId" TEXT NOT NULL,
    CONSTRAINT "User_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_User" ("email", "id", "password", "role", "sessionVersion", "workspaceId") SELECT "email", "id", "password", "role", "sessionVersion", 'default' FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE INDEX "User_workspaceId_idx" ON "User"("workspaceId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "Workspace_expiresAt_idx" ON "Workspace"("expiresAt");

