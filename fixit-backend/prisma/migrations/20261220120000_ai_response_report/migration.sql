-- CreateEnum
CREATE TYPE "ReportReason" AS ENUM ('UNSAFE_ADVICE', 'WRONG_FOR_APPLIANCE', 'NOT_HELPFUL', 'OTHER');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('PENDING', 'IN_REVIEW', 'RESOLVED', 'DISMISSED');

-- CreateTable
CREATE TABLE "AiResponseReport" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "messageId" UUID NOT NULL,
    "userMessageId" UUID,
    "reason" "ReportReason" NOT NULL,
    "comment" TEXT,
    "status" "ReportStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiResponseReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiResponseReport_status_createdAt_idx" ON "AiResponseReport"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AiResponseReport_userId_idx" ON "AiResponseReport"("userId");

-- CreateIndex
CREATE INDEX "AiResponseReport_sessionId_idx" ON "AiResponseReport"("sessionId");

-- CreateIndex
CREATE INDEX "AiResponseReport_userMessageId_idx" ON "AiResponseReport"("userMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "AiResponseReport_messageId_key" ON "AiResponseReport"("messageId");

-- CreateIndex
CREATE UNIQUE INDEX "Message_id_sessionId_key" ON "Message"("id", "sessionId");

-- AddForeignKey
ALTER TABLE "AiResponseReport" ADD CONSTRAINT "AiResponseReport_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiResponseReport" ADD CONSTRAINT "AiResponseReport_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "DiagnosisSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiResponseReport" ADD CONSTRAINT "AiResponseReport_messageId_sessionId_fkey" FOREIGN KEY ("messageId", "sessionId") REFERENCES "Message"("id", "sessionId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiResponseReport" ADD CONSTRAINT "AiResponseReport_userMessageId_sessionId_fkey" FOREIGN KEY ("userMessageId", "sessionId") REFERENCES "Message"("id", "sessionId") ON DELETE CASCADE ON UPDATE CASCADE;


-- AddCheckConstraint
ALTER TABLE "AiResponseReport"
ADD CONSTRAINT "AiResponseReport_comment_only_other_check"
CHECK ("reason" = 'OTHER' OR "comment" IS NULL);
