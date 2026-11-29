-- DropIndex
DROP INDEX "ErrorCode_category_brand_code_modelScope_key";

-- AlterTable
ALTER TABLE "Appliance" DROP COLUMN "category";

-- AlterTable
ALTER TABLE "ErrorCode" DROP COLUMN "category";

-- DropEnum
DROP TYPE "ApplianceCategory";

-- CreateIndex
CREATE UNIQUE INDEX "ErrorCode_brand_code_modelScope_sourceId_key" ON "ErrorCode"("brand", "code", "modelScope", "sourceId");
