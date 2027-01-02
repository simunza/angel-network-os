ALTER TYPE "public"."review_status" ADD VALUE 'decided';--> statement-breakpoint
ALTER TYPE "public"."review_status" ADD VALUE 'cancelled';--> statement-breakpoint
ALTER TABLE "committee_reviews" DROP CONSTRAINT "committee_reviews_committee_id_committees_id_fk";
--> statement-breakpoint
ALTER TABLE "folders" DROP CONSTRAINT "folders_committee_id_committees_id_fk";
--> statement-breakpoint
ALTER TABLE "folders" ALTER COLUMN "type" SET DATA TYPE text;--> statement-breakpoint
UPDATE "folders" SET "type" = 'working' WHERE "type" = 'committee';--> statement-breakpoint
UPDATE "folders" SET "committee_id" = NULL WHERE "type" <> 'working';--> statement-breakpoint
DROP TYPE "public"."folder_type";--> statement-breakpoint
CREATE TYPE "public"."folder_type" AS ENUM('inbox', 'working', 'invested', 'rejected', 'on_hold');--> statement-breakpoint
ALTER TABLE "folders" ALTER COLUMN "type" SET DATA TYPE "public"."folder_type" USING "type"::"public"."folder_type";--> statement-breakpoint
ALTER TABLE "committee_reviews" ALTER COLUMN "committee_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "committee_reviews" ADD COLUMN "folder_id" uuid;--> statement-breakpoint
ALTER TABLE "committee_reviews" ADD COLUMN "scorecard_criteria" jsonb;--> statement-breakpoint
ALTER TABLE "committee_reviews" ADD COLUMN "decision_record" jsonb;--> statement-breakpoint
ALTER TABLE "committee_reviews" ADD COLUMN "opened_by" uuid;--> statement-breakpoint
ALTER TABLE "committee_reviews" ADD COLUMN "decided_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "committee_reviews" ADD COLUMN "decided_by" uuid;--> statement-breakpoint
ALTER TABLE "folders" ADD COLUMN "scorecard_criteria" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
UPDATE "folders" SET "scorecard_criteria" = c."scorecard_criteria" FROM "committees" c WHERE c."id" = "folders"."committee_id";--> statement-breakpoint
UPDATE "committee_reviews" r SET
  "scorecard_criteria" = (SELECT c."scorecard_criteria" FROM "committees" c WHERE c."id" = r."committee_id"),
  "folder_id" = COALESCE(
    (SELECT f."id" FROM "deals" d JOIN "folders" f ON f."id" = d."folder_id" WHERE d."id" = r."deal_id" AND f."committee_id" = r."committee_id"),
    (SELECT f."id" FROM "folders" f WHERE f."committee_id" = r."committee_id" ORDER BY f."position" LIMIT 1),
    (SELECT d."folder_id" FROM "deals" d WHERE d."id" = r."deal_id")
  );--> statement-breakpoint
ALTER TABLE "committee_reviews" ALTER COLUMN "folder_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "committee_reviews" ALTER COLUMN "scorecard_criteria" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "committee_reviews" ADD CONSTRAINT "committee_reviews_folder_id_folders_id_fk" FOREIGN KEY ("folder_id") REFERENCES "public"."folders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "committee_reviews" ADD CONSTRAINT "committee_reviews_opened_by_users_id_fk" FOREIGN KEY ("opened_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "committee_reviews" ADD CONSTRAINT "committee_reviews_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "committee_reviews" ADD CONSTRAINT "committee_reviews_committee_id_committees_id_fk" FOREIGN KEY ("committee_id") REFERENCES "public"."committees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "folders" ADD CONSTRAINT "folders_committee_id_committees_id_fk" FOREIGN KEY ("committee_id") REFERENCES "public"."committees"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "committee_reviews_one_active_per_deal_idx" ON "committee_reviews" USING btree ("deal_id") WHERE "committee_reviews"."status" IN ('open', 'closed');--> statement-breakpoint
ALTER TABLE "committees" DROP COLUMN "scorecard_criteria";--> statement-breakpoint
ALTER TABLE "folders" ADD CONSTRAINT "folders_committee_only_on_working" CHECK ("folders"."committee_id" IS NULL OR "folders"."type" = 'working');