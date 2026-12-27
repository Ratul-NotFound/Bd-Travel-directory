CREATE TYPE "public"."admin_role" AS ENUM('super_admin', 'moderator', 'finance');--> statement-breakpoint
CREATE TYPE "public"."boost_slot" AS ENUM('stay-slot', 'food-slot', 'shop-slot', 'hero-banner');--> statement-breakpoint
CREATE TYPE "public"."campaign_status" AS ENUM('pending_payment', 'pending_review', 'scheduled', 'active', 'paused', 'expired', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."cron_run_status" AS ENUM('success', 'partial', 'failed');--> statement-breakpoint
CREATE TYPE "public"."cron_trigger_source" AS ENUM('vercel_cron', 'github_actions', 'admin_manual');--> statement-breakpoint
CREATE TYPE "public"."district_pricing_tier" AS ENUM('tier_a', 'tier_b', 'tier_c');--> statement-breakpoint
CREATE TYPE "public"."override_severity" AS ENUM('info', 'warning', 'critical');--> statement-breakpoint
CREATE TYPE "public"."override_type" AS ENUM('advisory', 'fare_update', 'seasonal_notice', 'permit_alert');--> statement-breakpoint
CREATE TYPE "public"."partner_category" AS ENUM('hotel', 'restaurant', 'shop', 'tour_operator');--> statement-breakpoint
CREATE TYPE "public"."payment_provider" AS ENUM('manual_bkash', 'manual_nagad', 'sslcommerz', 'stripe', 'complimentary');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending', 'verified', 'failed', 'refunded');--> statement-breakpoint
CREATE TYPE "public"."proposal_severity" AS ENUM('low', 'medium', 'high');--> statement-breakpoint
CREATE TYPE "public"."proposal_source" AS ENUM('user_report', 'freshness_cron', 'link_checker', 'ai_drafter');--> statement-breakpoint
CREATE TYPE "public"."proposal_status" AS ENUM('open', 'approved', 'dismissed');--> statement-breakpoint
CREATE TABLE "admin_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"admin_user_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"ip_hash" text NOT NULL,
	"user_agent" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "admin_users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" "admin_role" DEFAULT 'moderator' NOT NULL,
	"failed_attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"admin_user_id" uuid,
	"action" text NOT NULL,
	"target_type" text NOT NULL,
	"target_id" text NOT NULL,
	"diff_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"ip_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "autonomous_proposals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" "proposal_source" NOT NULL,
	"district_slug" text,
	"entity_ref" text,
	"severity" "proposal_severity" DEFAULT 'medium' NOT NULL,
	"title" text NOT NULL,
	"summary" text NOT NULL,
	"proposed_payload_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" "proposal_status" DEFAULT 'open' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "boost_campaigns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tracking_code" text NOT NULL,
	"partner_id" uuid NOT NULL,
	"package_id" uuid NOT NULL,
	"district_slug" text NOT NULL,
	"slot" "boost_slot" NOT NULL,
	"priority_weight" integer DEFAULT 100 NOT NULL,
	"status" "campaign_status" DEFAULT 'pending_review' NOT NULL,
	"rejection_reason" text,
	"starts_at" timestamp with time zone,
	"ends_at" timestamp with time zone,
	"reminder_7d_sent_at" timestamp with time zone,
	"reminder_1d_sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "boost_campaigns_tracking_code_unique" UNIQUE("tracking_code")
);
--> statement-breakpoint
CREATE TABLE "cron_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_name" text NOT NULL,
	"trigger_source" "cron_trigger_source" NOT NULL,
	"status" "cron_run_status" NOT NULL,
	"metrics_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"error_message" text,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "district_live_overrides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"district_slug" text NOT NULL,
	"override_type" "override_type" NOT NULL,
	"title_en" text NOT NULL,
	"title_bn" text NOT NULL,
	"body_en" text NOT NULL,
	"body_bn" text NOT NULL,
	"severity" "override_severity" DEFAULT 'info' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"expires_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "monetization_settings" (
	"key" text PRIMARY KEY NOT NULL,
	"value_json" jsonb NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "partners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"district_slug" text NOT NULL,
	"category" "partner_category" NOT NULL,
	"name_en" text NOT NULL,
	"name_bn" text NOT NULL,
	"tagline_en" text NOT NULL,
	"tagline_bn" text NOT NULL,
	"address_en" text NOT NULL,
	"address_bn" text NOT NULL,
	"price_range_bdt" text NOT NULL,
	"phone" text NOT NULL,
	"whatsapp" text,
	"maps_url" text,
	"website_url" text,
	"image_url" text,
	"owner_name" text NOT NULL,
	"owner_email" text,
	"owner_phone" text NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"campaign_id" uuid NOT NULL,
	"provider" "payment_provider" NOT NULL,
	"amount_bdt" integer NOT NULL,
	"currency" text DEFAULT 'BDT' NOT NULL,
	"sender_number" text,
	"trx_id" text,
	"gateway_tran_id" text,
	"gateway_val_id" text,
	"gateway_raw_json" jsonb,
	"status" "payment_status" DEFAULT 'pending' NOT NULL,
	"verified_by" uuid,
	"verified_at" timestamp with time zone,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_gateway_tran_id_unique" UNIQUE("gateway_tran_id")
);
--> statement-breakpoint
CREATE TABLE "placement_events_daily" (
	"campaign_id" uuid NOT NULL,
	"event_date" date NOT NULL,
	"impressions" integer DEFAULT 0 NOT NULL,
	"clicks" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "placement_events_daily_campaign_id_event_date_pk" PRIMARY KEY("campaign_id","event_date")
);
--> statement-breakpoint
CREATE TABLE "pricing_packages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name_en" text NOT NULL,
	"name_bn" text NOT NULL,
	"district_tier" "district_pricing_tier" NOT NULL,
	"slot" "boost_slot" NOT NULL,
	"duration_days" integer NOT NULL,
	"price_bdt" integer NOT NULL,
	"max_slots_per_district" integer DEFAULT 2 NOT NULL,
	"features_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pricing_packages_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_admin_user_id_admin_users_id_fk" FOREIGN KEY ("admin_user_id") REFERENCES "public"."admin_users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_admin_user_id_admin_users_id_fk" FOREIGN KEY ("admin_user_id") REFERENCES "public"."admin_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "autonomous_proposals" ADD CONSTRAINT "autonomous_proposals_reviewed_by_admin_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."admin_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boost_campaigns" ADD CONSTRAINT "boost_campaigns_partner_id_partners_id_fk" FOREIGN KEY ("partner_id") REFERENCES "public"."partners"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "boost_campaigns" ADD CONSTRAINT "boost_campaigns_package_id_pricing_packages_id_fk" FOREIGN KEY ("package_id") REFERENCES "public"."pricing_packages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "district_live_overrides" ADD CONSTRAINT "district_live_overrides_created_by_admin_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."admin_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monetization_settings" ADD CONSTRAINT "monetization_settings_updated_by_admin_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."admin_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_campaign_id_boost_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."boost_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_verified_by_admin_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."admin_users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placement_events_daily" ADD CONSTRAINT "placement_events_daily_campaign_id_boost_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."boost_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_sessions_token_hash_idx" ON "admin_sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "admin_sessions_expires_at_idx" ON "admin_sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "autonomous_proposals_status_idx" ON "autonomous_proposals" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "boost_campaigns_district_slot_status_ends_idx" ON "boost_campaigns" USING btree ("district_slug","slot","status","ends_at");--> statement-breakpoint
CREATE INDEX "district_live_overrides_lookup_idx" ON "district_live_overrides" USING btree ("district_slug","active","expires_at");--> statement-breakpoint
CREATE INDEX "partners_district_category_idx" ON "partners" USING btree ("district_slug","category");--> statement-breakpoint
CREATE INDEX "payments_campaign_id_idx" ON "payments" USING btree ("campaign_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_active_trx_id_uidx" ON "payments" USING btree (UPPER(TRIM("trx_id"))) WHERE "payments"."trx_id" IS NOT NULL AND "payments"."status" IN ('pending', 'verified');