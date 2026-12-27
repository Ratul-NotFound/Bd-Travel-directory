export {
  createDbFromUrl,
  generateTrackingCode,
  getDb,
  isDbConfigured,
  resetDbCache,
  type DbClient,
  type DbLike,
  type DbTransaction,
} from "./client.js";

export { hashPassword, verifyPassword } from "./crypto.js";

export {
  adminRoleEnum,
  adminSessions,
  adminUsers,
  auditLogs,
  autonomousProposals,
  boostCampaigns,
  boostSlotEnum,
  campaignStatusEnum,
  cronRuns,
  cronRunStatusEnum,
  cronTriggerSourceEnum,
  districtLiveOverrides,
  districtPricingTierEnum,
  monetizationSettings,
  overrideSeverityEnum,
  overrideTypeEnum,
  partnerCategoryEnum,
  partners,
  paymentProviderEnum,
  payments,
  paymentStatusEnum,
  placementEventsDaily,
  pricingPackages,
  proposalSeverityEnum,
  proposalSourceEnum,
  proposalStatusEnum,
  type AdminSessionRow,
  type AdminUserRow,
  type AuditLogRow,
  type AutonomousProposalRow,
  type BoostCampaignRow,
  type CronRunRow,
  type DistrictLiveOverrideRow,
  type MonetizationSettingRow,
  type PartnerRow,
  type PaymentRow,
  type PlacementEventsDailyRow,
  type PricingPackageRow,
} from "./schema.js";

export {
  DuplicateTrxIdError,
  InvalidPackageError,
  SlotFullError,
  checkSlotAvailability,
  computeSlotAvailability,
  getPublicPlacementsForDistrict,
  submitPartnerApplication,
  verifyGatewayPayment,
  type SlotAvailability,
  type SubmitPartnerApplicationResult,
  type VerifyGatewayPaymentResult,
} from "./repos/campaigns.js";

export { findActiveOrPendingPaymentByTrxId } from "./repos/payments.js";

export { getPartnerStatusByTrackingCode, type PartnerTrackingStatus } from "./repos/partners.js";

export { recordPlacementEvent } from "./repos/analytics.js";

export {
  buildPackageSlug,
  buildSeedPricingPackages,
  getFullMonetizationSettings,
  getPublicMonetizationSettings,
  listPricingPackages,
  stripMonetizationSecrets,
  type SeedPricingPackage,
} from "./repos/settings.js";

export { listActiveDistrictOverrides } from "./repos/overrides.js";

export {
  ADMIN_LOCKOUT_DURATION_MS,
  ADMIN_MAX_FAILED_ATTEMPTS,
  ADMIN_SESSION_TTL_MS,
  authenticateAdmin,
  getSessionAdmin,
  hasAdminRole,
  hashSessionToken,
  revokeSession,
  type AdminAuthMeta,
  type AdminAuthResult,
  type AdminRole,
  type SafeAdminUser,
} from "./repos/auth.js";

export {
  computeExecutiveMetrics,
  getAdminNavCounts,
  getExecutiveKpis,
  writeAuditLog,
  type AdminNavCounts,
  type ComputeExecutiveMetricsInput,
  type ExecutiveCampaignInput,
  type ExecutiveEventInput,
  type ExecutiveKpis,
  type ExecutivePaymentInput,
  type RecentAuditLogEntry,
  type TopDistrictKpi,
  type WriteAuditLogInput,
} from "./repos/admin-ops.js";

export { seedDatabase, type SeedDatabaseOptions, type SeedDatabaseSummary } from "./seed.js";
