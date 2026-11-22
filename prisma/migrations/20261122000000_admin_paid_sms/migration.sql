CREATE TYPE "AdminPaidSmsStatus" AS ENUM ('PENDING', 'SENDING', 'ACCEPTED', 'REJECTED', 'UNKNOWN');
CREATE TABLE "AdminPaidSms" (
  "orderId" TEXT NOT NULL,
  "status" "AdminPaidSmsStatus" NOT NULL DEFAULT 'PENDING',
  "recipient" TEXT NOT NULL,
  "template" TEXT,
  "messageId" TEXT,
  "errorCode" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "startedAt" TIMESTAMPTZ(3),
  "acceptedAt" TIMESTAMPTZ(3),
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "AdminPaidSms_pkey" PRIMARY KEY ("orderId"),
  CONSTRAINT "AdminPaidSms_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "AdminPaidSms_status_createdAt_idx" ON "AdminPaidSms"("status", "createdAt");
