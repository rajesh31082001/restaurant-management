-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');

-- AlterTable
ALTER TABLE "restaurants" ADD COLUMN     "logoUrl" VARCHAR(500);

-- CreateTable
CREATE TABLE "branch_operating_hours" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "dayOfWeek" SMALLINT NOT NULL,
    "openTime" VARCHAR(5),
    "closeTime" VARCHAR(5),
    "isClosed" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "branch_operating_hours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_invitations" (
    "id" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "invitedByUserId" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "tenantRole" "TenantRole",
    "tokenHash" VARCHAR(255) NOT NULL,
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_invitation_branches" (
    "id" UUID NOT NULL,
    "invitationId" UUID NOT NULL,
    "restaurantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "role" "BranchRole" NOT NULL,

    CONSTRAINT "staff_invitation_branches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "branch_operating_hours_restaurantId_branchId_idx" ON "branch_operating_hours"("restaurantId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "branch_operating_hours_branchId_dayOfWeek_key" ON "branch_operating_hours"("branchId", "dayOfWeek");

-- CreateIndex
CREATE UNIQUE INDEX "staff_invitations_tokenHash_key" ON "staff_invitations"("tokenHash");

-- CreateIndex
CREATE INDEX "staff_invitations_restaurantId_email_status_idx" ON "staff_invitations"("restaurantId", "email", "status");

-- CreateIndex
CREATE INDEX "staff_invitations_expiresAt_idx" ON "staff_invitations"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "staff_invitations_id_restaurantId_key" ON "staff_invitations"("id", "restaurantId");

-- CreateIndex
CREATE INDEX "staff_invitation_branches_restaurantId_branchId_idx" ON "staff_invitation_branches"("restaurantId", "branchId");

-- CreateIndex
CREATE UNIQUE INDEX "staff_invitation_branches_invitationId_branchId_key" ON "staff_invitation_branches"("invitationId", "branchId");

-- AddForeignKey
ALTER TABLE "branch_operating_hours" ADD CONSTRAINT "branch_operating_hours_branchId_restaurantId_fkey" FOREIGN KEY ("branchId", "restaurantId") REFERENCES "branches"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_invitations" ADD CONSTRAINT "staff_invitations_invitedByUserId_fkey" FOREIGN KEY ("invitedByUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_invitation_branches" ADD CONSTRAINT "staff_invitation_branches_invitationId_restaurantId_fkey" FOREIGN KEY ("invitationId", "restaurantId") REFERENCES "staff_invitations"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_invitation_branches" ADD CONSTRAINT "staff_invitation_branches_branchId_restaurantId_fkey" FOREIGN KEY ("branchId", "restaurantId") REFERENCES "branches"("id", "restaurantId") ON DELETE CASCADE ON UPDATE CASCADE;
