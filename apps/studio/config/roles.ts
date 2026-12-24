export interface StudioRolePolicy {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly canPublish: boolean;
  readonly documentTypes: readonly string[];
  readonly notes: string;
}

/**
 * Declarative RBAC matrix mirroring Spec §5.1 / §5.2 editorial controls.
 * Configure matching roles in Sanity Manage with SSO + 2FA enforced.
 */
export const STUDIO_ROLES: readonly StudioRolePolicy[] = [
  {
    id: "administrator",
    title: "Administrator",
    description: "Full workspace, dataset, webhook, and role management access.",
    canPublish: true,
    documentTypes: ["*"],
    notes: "Hardware or TOTP 2FA required; minimum two named owners for recovery.",
  },
  {
    id: "editor",
    title: "Senior Editor",
    description: "Reviews and publishes factual district, route, permit, and heritage content.",
    canPublish: true,
    documentTypes: [
      "district",
      "place",
      "food",
      "product",
      "route",
      "stay",
      "heritage",
      "itinerary",
      "tradition",
      "story",
      "event",
    ],
    notes: "Must dual-source fares, schedules, and foreign permit guidance before publishing.",
  },
  {
    id: "contributor",
    title: "Research Contributor",
    description: "Drafts bilingual narratives, photo metadata, and route updates for review.",
    canPublish: false,
    documentTypes: [
      "district",
      "place",
      "food",
      "product",
      "route",
      "stay",
      "heritage",
      "itinerary",
      "tradition",
      "story",
      "event",
    ],
    notes: "Draft-only; cannot auto-publish factual fares, schedules, or safety advice.",
  },
  {
    id: "sponsor-manager",
    title: "Sponsor Operations",
    description: "Manages partner records and clearly disclosed promotion slots.",
    canPublish: true,
    documentTypes: ["partner", "promotion"],
    notes: "Cannot modify editorial rankings, routes, or Must-See places.",
  },
  {
    id: "viewer",
    title: "Read-Only Auditor",
    description: "Inspects published and draft content for QA, translation, and license audits.",
    canPublish: false,
    documentTypes: ["*"],
    notes: "No write or publish permissions.",
  },
] as const;
