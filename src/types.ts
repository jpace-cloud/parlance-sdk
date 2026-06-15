// ---------------------------------------------------------------------------
// Origin — local definition; re-exported for consumers
// ---------------------------------------------------------------------------

/**
 * Where a design artefact originated (which design tool or platform).
 * Mirrors the value stored in the `origin` column on the `contracts` table.
 * The `& Record<never, never>` trick keeps string literals in IDE autocomplete
 * while still accepting arbitrary strings (future-proof).
 */
export type Origin = ('figma' | 'code' | 'manual') | (string & Record<never, never>);

// ---------------------------------------------------------------------------
// Project
// ---------------------------------------------------------------------------

/** A Parlance project returned by GET /api/v1/projects */
export interface Project {
  id: string;
  name: string;
  description: string | null;
  platforms: string[];
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Contract
// ---------------------------------------------------------------------------

export type ContractCategory = ('atom' | 'molecule' | 'organism' | 'template' | 'page') | (string & Record<never, never>);

/**
 * Canonical contract statuses.
 *
 * SOURCE OF TRUTH: the platform's `contract_status` Postgres enum and
 * `@parlance/shared-types` `ContractStatusSchema` (repo `jpace-cloud/parlance`).
 * This is hand-mirrored here because the SDK does not depend on the platform —
 * `tests/contract.test.ts` drift-checks these values against the platform's real
 * definitions when that repo is available, so a divergence (e.g. the old
 * `'agreed'`) fails CI instead of shipping silently.
 */
export const CONTRACT_STATUSES = ['draft', 'active', 'archived', 'deprecated'] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

/** Platform-specific implementation detail embedded in a contract detail response. */
export interface PlatformSpec {
  platform: string;
  framework: string;
  component_name: string;
  props: Record<string, unknown>;
  a11y: Record<string, unknown>;
}

/** Standards (WCAG/accessibility) summary embedded in a contract detail response. */
export interface ContractStandardsSummary {
  wcag_score: number;
  criteria_passed: number;
  criteria_total: number;
  issues: unknown[];
}

/** Glossary term embedded in a contract detail response. */
export interface EmbeddedGlossaryTerm {
  name: string;
  raw_value: string;
  description: string | null;
  category: string;
  translations: Record<string, string>;
}

/**
 * Full contract — returned by GET /api/v1/projects/:id/contracts/:contractId.
 * The list endpoint (GET /api/v1/projects/:id/contracts) returns ContractSummary.
 */
export interface Contract {
  id: string;
  name: string;
  description: string | null;
  category: ContractCategory | null;
  status: ContractStatus;
  design_intent: Record<string, unknown>;
  origin: Origin | null;
  platform_specs: PlatformSpec[];
  standards: ContractStandardsSummary | null;
  glossary_terms: EmbeddedGlossaryTerm[];
  created_at: string;
  updated_at: string;
}

/**
 * Lighter shape returned by the list endpoint.
 * Use `getContractDetail` for the full Contract shape.
 */
export interface ContractSummary {
  id: string;
  name: string;
  description: string | null;
  category: ContractCategory | null;
  status: ContractStatus;
  created_at: string;
  updated_at: string;
  platform_count: number;
  latest_score: number | null;
}

/** Input for createContract / updateContract */
export interface ContractInput {
  name: string;
  description: string;
  category?: ContractCategory;
  status?: ContractStatus;
}

// ---------------------------------------------------------------------------
// GlossaryTerm
// ---------------------------------------------------------------------------

/** A glossary term returned by the glossary list/detail endpoints. */
export interface GlossaryTerm {
  id: string;
  name: string;
  raw_value: string;
  /** Human description of the token (platform `glossary_values.description`); null when unset. */
  description: string | null;
  /** The parent glossary's type (spacing, colour, typography, …). */
  category: string;
  translations: Record<string, string>;
  created_at: string;
  updated_at: string;
}

/** Input for createGlossaryTerm / updateGlossaryTerm */
export interface GlossaryTermInput {
  name: string;
  raw_value: string;
  description?: string;
  category?: string;
}

// ---------------------------------------------------------------------------
// AuditResult
// ---------------------------------------------------------------------------

export type AuditSeverity = 'critical' | 'error' | 'warning' | 'info';

/** A single audit finding sent to POST /api/v1/projects/:id/audit-results */
export interface AuditResultItem {
  rule_id: string;
  severity: AuditSeverity;
  message: string;
  file_path?: string;
  element_selector?: string;
  /** Concrete remediation for this finding, persisted server-side. */
  suggested_fix?: string;
}

/** The input payload for pushAuditResults */
export interface AuditResultInput {
  results: AuditResultItem[];
  /** The audited page URL — recorded as the audit's target server-side. */
  page_url?: string;
  /** Overall audit score 0–100 — recorded as the audit's overall score. */
  score?: number;
}

/** Response from pushAuditResults (POST audit-results returns 201 with `{ inserted: number }`) */
export interface AuditResult {
  inserted: number;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

/** Colour in RGBA 0–255 format */
export interface DesignColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

/** Design data properties passed in a validate request */
export interface DesignProperties {
  width?: number;
  height?: number;
  padding_top?: number;
  padding_bottom?: number;
  padding_left?: number;
  padding_right?: number;
  font_size?: number;
  font_weight?: number;
  line_height?: number;
  corner_radius?: number;
  fill_colors?: DesignColor[];
  text_colors?: DesignColor[];
  has_focus_ring?: boolean;
  min_touch_target?: number;
}

/** A single check result inside a ValidationResult */
export interface ValidationCheck {
  property: string;
  expected: unknown;
  actual: unknown;
  pass: boolean;
  missing?: unknown[];
  note?: string;
}

/** Input for validate */
export interface ValidateInput {
  contract_id: string;
  design_data: {
    component_name: string;
    properties: DesignProperties;
    states_present: string[];
    platform: string;
  };
}

/** Response from validate (POST /api/v1/validate) */
export interface ValidationResult {
  contract_name: string;
  overall_pass: boolean;
  score: number;
  checks: ValidationCheck[];
}

// ---------------------------------------------------------------------------
// Standards (GET /api/v1/projects/:id/standards)
// ---------------------------------------------------------------------------

export type WcagLevel = 'A' | 'AA' | 'AAA';

export interface StandardsLevelSummary {
  pass: number;
  total: number;
}

export interface WorstPerformingContract {
  contract_id: string;
  contract_name: string;
  score: number;
  wcag_level: string;
}

/** Response from getStandards (GET /api/v1/projects/:id/standards) */
export interface Standard {
  project_id: string;
  average_score: number | null;
  total_contracts: number;
  by_wcag_level: Record<WcagLevel, StandardsLevelSummary>;
  worst_performing: WorstPerformingContract[];
  trend: unknown[];
}
