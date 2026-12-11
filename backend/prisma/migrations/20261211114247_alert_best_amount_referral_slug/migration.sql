-- AlterTable
ALTER TABLE "Alert" ADD COLUMN     "lastBestAmount" DOUBLE PRECISION,
ADD COLUMN     "lastBestProvider" TEXT;

-- AlterTable
ALTER TABLE "ReferralLink" ADD COLUMN     "utmMedium" TEXT;

-- ReferralLink.provider now holds the provider slug (was the display name).
UPDATE "ReferralLink" r
SET "provider" = p."slug"
FROM "Provider" p
WHERE r."provider" = p."name" AND r."provider" <> p."slug";
