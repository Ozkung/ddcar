-- CreateTable
CREATE TABLE "LineRichMenu" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "chatBarText" TEXT NOT NULL DEFAULT 'เมนู',
    "selected" BOOLEAN NOT NULL DEFAULT false,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "sizeWidth" INTEGER NOT NULL DEFAULT 2500,
    "sizeHeight" INTEGER NOT NULL DEFAULT 1686,
    "layoutKey" TEXT NOT NULL DEFAULT 'full-6',
    "imageFilename" TEXT,
    "areas" JSONB NOT NULL,
    "lineRichMenuId" TEXT,
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LineRichMenu_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LineRichMenu_shopId_idx" ON "LineRichMenu"("shopId");

-- AddForeignKey
ALTER TABLE "LineRichMenu" ADD CONSTRAINT "LineRichMenu_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
