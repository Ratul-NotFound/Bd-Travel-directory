import {
  BOOST_SLOTS,
  DISTRICT_PRICING_TIERS,
  PARTNER_CATEGORIES,
  PAYMENT_PROVIDERS,
} from "@64places/config";
import { sql } from "drizzle-orm";
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const adminRoleEnum = pgEnum("admin_role", ["super_admin", "moderator", "finance"]);
export const districtPricingTierEnum = pgEnum("district_pricing_tier", [...DISTRICT_PRICING_TIERS]);
export const boostSlotEnum = pgEnum("boost_slot", [...BOOST_SLOTS]);
export const partnerCategoryEnum = pgEnum("partner_category", [...PARTNER_CATEGORIES]);
export const campaignStatusEnum = pgEnum("campaign_status", [
  "pending_payment",
  "pending_review",
  "scheduled",
  "active",
  "paused",
  "expired",
  "rejected",
]);
export const paymentProviderEnum = pgEnum("payment_provider", [...PAYMENT_PROVIDERS]);
export const paymentStatusEnum = pgEnum("payment_status", [
  "pending",
  "verified",
  "failed",
  "refunded",
]);
export const overrideTypeEnum = pgEnum("override_type", [
  "advisory",
  "fare_update",
  "seasonal_notice",
  "permit_alert",
]);
export const overrideSeverityEnum = pgEnum("override_severity", ["info", "warning", "critical"]);
export const proposalSourceEnum = pgEnum("proposal_source", [
  "user_report",
  "freshness_cron",
  "link_checker",
  "ai_drafter",
]);
export const proposalSeverityEnum = pgEnum("proposal_severity", ["low", "medium", "high"]);
export const proposalStatusEnum = pgEnum("proposal_status", ["open", "approved", "dismissed"]);
export const cronTriggerSourceEnum = pgEnum("cron_trigger_source", [
  "vercel_cron",
  "github_actions",
  "admin_manual",
]);
export const cronRunStatusEnum = pgEnum("cron_run_status", ["success", "partial", "failed"]);

export const adminUsers = pgTable("admin_users", {
  id: uuid("id").defaultRandom().primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: adminRoleEnum("role").notNull().default("moderator"),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const adminSessions = pgTable(
  "admin_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    adminUserId: uuid("admin_user_id")
      .notNull()
      .references(() => adminUsers.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    ipHash: text("ip_hash").notNull(),
    userAgent: text("user_agent").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("admin_sessions_token_hash_idx").on(table.tokenHash),
    index("admin_sessions_expires_at_idx").on(table.expiresAt),
  ],
);

export const pricingPackages = pgTable("pricing_packages", {
  id: uuid("id").defaultRandom().primaryKey(),
  slug: text("slug").notNull().unique(),
  nameEn: text("name_en").notNull(),
  nameBn: text("name_bn").notNull(),
  districtTier: districtPricingTierEnum("district_tier").notNull(),
  slot: boostSlotEnum("slot").notNull(),
  durationDays: integer("duration_days").notNull(),
  priceBdt: integer("price_bdt").notNull(),
  maxSlotsPerDistrict: integer("max_slots_per_district").notNull().default(2),
  featuresJson: jsonb("features_json").$type<string[]>().notNull().default([]),
  isActive: boolean("is_active").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const partners = pgTable(
  "partners",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    districtSlug: text("district_slug").notNull(),
    category: partnerCategoryEnum("category").notNull(),
    nameEn: text("name_en").notNull(),
    nameBn: text("name_bn").notNull(),
    taglineEn: text("tagline_en").notNull(),
    taglineBn: text("tagline_bn").notNull(),
    addressEn: text("address_en").notNull(),
    addressBn: text("address_bn").notNull(),
    priceRangeBdt: text("price_range_bdt").notNull(),
    phone: text("phone").notNull(),
    whatsapp: text("whatsapp"),
    mapsUrl: text("maps_url"),
    websiteUrl: text("website_url"),
    imageUrl: text("image_url"),
    ownerName: text("owner_name").notNull(),
    ownerEmail: text("owner_email"),
    ownerPhone: text("owner_phone").notNull(),
    verified: boolean("verified").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("partners_district_category_idx").on(table.districtSlug, table.category)],
);

export const boostCampaigns = pgTable(
  "boost_campaigns",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    trackingCode: text("tracking_code").notNull().unique(),
    partnerId: uuid("partner_id")
      .notNull()
      .references(() => partners.id, { onDelete: "cascade" }),
    packageId: uuid("package_id")
      .notNull()
      .references(() => pricingPackages.id),
    districtSlug: text("district_slug").notNull(),
    slot: boostSlotEnum("slot").notNull(),
    priorityWeight: integer("priority_weight").notNull().default(100),
    status: campaignStatusEnum("status").notNull().default("pending_review"),
    rejectionReason: text("rejection_reason"),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    reminder7dSentAt: timestamp("reminder_7d_sent_at", { withTimezone: true }),
    reminder1dSentAt: timestamp("reminder_1d_sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("boost_campaigns_district_slot_status_ends_idx").on(
      table.districtSlug,
      table.slot,
      table.status,
      table.endsAt,
    ),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => boostCampaigns.id, { onDelete: "cascade" }),
    provider: paymentProviderEnum("provider").notNull(),
    amountBdt: integer("amount_bdt").notNull(),
    currency: text("currency").notNull().default("BDT"),
    senderNumber: text("sender_number"),
    trxId: text("trx_id"),
    gatewayTranId: text("gateway_tran_id").unique(),
    gatewayValId: text("gateway_val_id"),
    gatewayRawJson: jsonb("gateway_raw_json").$type<Record<string, unknown>>(),
    status: paymentStatusEnum("status").notNull().default("pending"),
    verifiedBy: uuid("verified_by").references(() => adminUsers.id),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("payments_campaign_id_idx").on(table.campaignId),
    uniqueIndex("payments_active_trx_id_uidx")
      .on(sql`UPPER(TRIM(${table.trxId}))`)
      .where(sql`${table.trxId} IS NOT NULL AND ${table.status} IN ('pending', 'verified')`),
  ],
);

export const placementEventsDaily = pgTable(
  "placement_events_daily",
  {
    campaignId: uuid("campaign_id")
      .notNull()
      .references(() => boostCampaigns.id, { onDelete: "cascade" }),
    eventDate: date("event_date").notNull(),
    impressions: integer("impressions").notNull().default(0),
    clicks: integer("clicks").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.campaignId, table.eventDate] })],
);

export const monetizationSettings = pgTable("monetization_settings", {
  key: text("key").primaryKey(),
  valueJson: jsonb("value_json").$type<Record<string, unknown>>().notNull(),
  updatedBy: uuid("updated_by").references(() => adminUsers.id),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const districtLiveOverrides = pgTable(
  "district_live_overrides",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    districtSlug: text("district_slug").notNull(),
    overrideType: overrideTypeEnum("override_type").notNull(),
    titleEn: text("title_en").notNull(),
    titleBn: text("title_bn").notNull(),
    bodyEn: text("body_en").notNull(),
    bodyBn: text("body_bn").notNull(),
    severity: overrideSeverityEnum("severity").notNull().default("info"),
    active: boolean("active").notNull().default(true),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => adminUsers.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("district_live_overrides_lookup_idx").on(
      table.districtSlug,
      table.active,
      table.expiresAt,
    ),
  ],
);

export const autonomousProposals = pgTable(
  "autonomous_proposals",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    source: proposalSourceEnum("source").notNull(),
    districtSlug: text("district_slug"),
    entityRef: text("entity_ref"),
    severity: proposalSeverityEnum("severity").notNull().default("medium"),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    proposedPayloadJson: jsonb("proposed_payload_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    status: proposalStatusEnum("status").notNull().default("open"),
    reviewedBy: uuid("reviewed_by").references(() => adminUsers.id),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("autonomous_proposals_status_idx").on(table.status, table.createdAt)],
);

export const cronRuns = pgTable("cron_runs", {
  id: uuid("id").defaultRandom().primaryKey(),
  jobName: text("job_name").notNull(),
  triggerSource: cronTriggerSourceEnum("trigger_source").notNull(),
  status: cronRunStatusEnum("status").notNull(),
  metricsJson: jsonb("metrics_json").$type<Record<string, unknown>>().notNull().default({}),
  errorMessage: text("error_message"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  adminUserId: uuid("admin_user_id").references(() => adminUsers.id),
  action: text("action").notNull(),
  targetType: text("target_type").notNull(),
  targetId: text("target_id").notNull(),
  diffJson: jsonb("diff_json").$type<Record<string, unknown>>().notNull().default({}),
  ipHash: text("ip_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type AdminUserRow = typeof adminUsers.$inferSelect;
export type AdminSessionRow = typeof adminSessions.$inferSelect;
export type PricingPackageRow = typeof pricingPackages.$inferSelect;
export type PartnerRow = typeof partners.$inferSelect;
export type BoostCampaignRow = typeof boostCampaigns.$inferSelect;
export type PaymentRow = typeof payments.$inferSelect;
export type PlacementEventsDailyRow = typeof placementEventsDaily.$inferSelect;
export type MonetizationSettingRow = typeof monetizationSettings.$inferSelect;
export type DistrictLiveOverrideRow = typeof districtLiveOverrides.$inferSelect;
export type AutonomousProposalRow = typeof autonomousProposals.$inferSelect;
export type CronRunRow = typeof cronRuns.$inferSelect;
export type AuditLogRow = typeof auditLogs.$inferSelect;
