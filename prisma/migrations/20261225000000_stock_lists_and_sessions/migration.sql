-- CreateEnum
CREATE TYPE "StockStatus" AS ENUM ('RUNNING', 'COMPLETED', 'PARTIAL', 'FAILED');

-- AlterTable
ALTER TABLE "ApiUsageLog" ADD COLUMN     "units" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "StockList" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "StockStatus" NOT NULL DEFAULT 'RUNNING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "errorMessage" TEXT,
    "purgedAt" TIMESTAMP(3),

    CONSTRAINT "StockList_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockItem" (
    "id" TEXT NOT NULL,
    "listId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "name" TEXT,
    "brand" TEXT,
    "model" TEXT,
    "upc" TEXT,
    "lot" TEXT,
    "quantity" INTEGER,
    "unitCost" DECIMAL(14,2),
    "unitPrice" DECIMAL(14,2),
    "outcome" TEXT,
    "previousOutcome" TEXT,
    "raw" JSONB,

    CONSTRAINT "StockItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SignInAttempt" (
    "id" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SignInAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CallReservation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "calls" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CallReservation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StockList_userId_createdAt_idx" ON "StockList"("userId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "StockList_checkedAt_idx" ON "StockList"("checkedAt");

-- CreateIndex
CREATE UNIQUE INDEX "StockList_userId_idempotencyKey_key" ON "StockList"("userId", "idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "StockItem_listId_position_key" ON "StockItem"("listId", "position");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "SignInAttempt_createdAt_idx" ON "SignInAttempt"("createdAt");

-- CreateIndex
CREATE INDEX "CallReservation_userId_createdAt_idx" ON "CallReservation"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "StockList" ADD CONSTRAINT "StockList_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockItem" ADD CONSTRAINT "StockItem_listId_fkey" FOREIGN KEY ("listId") REFERENCES "StockList"("id") ON DELETE CASCADE ON UPDATE CASCADE;
