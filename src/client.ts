import { ParlanceApiError, ParlanceAuthError } from './errors.js';
import type {
  Project,
  Contract,
  ContractSummary,
  ContractInput,
  GlossaryTerm,
  GlossaryTermInput,
  AuditResult,
  AuditResultInput,
  ValidateInput,
  ValidationResult,
  Standard,
} from './types.js';

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface ParlanceClientConfig {
  /** Parlance API key (Bearer token). */
  apiKey: string;
  /** Override the API base URL. Defaults to https://api.parlance.business */
  baseUrl?: string;
  /** Identifies the caller, e.g. 'vscode-extension/0.2.0'. Sent as X-Parlance-Client. */
  clientName: string;
  /** Injectable fetch implementation (useful in tests and non-browser runtimes). */
  fetch?: typeof fetch;
}

// ---------------------------------------------------------------------------
// Internal envelope shape
// ---------------------------------------------------------------------------

interface ApiEnvelope<T> {
  data?: T | null;
  error?: string | null;
}

// ---------------------------------------------------------------------------
// Client
// ---------------------------------------------------------------------------

export class ParlanceClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly clientName: string;
  private readonly _fetch: typeof fetch;

  constructor(config: ParlanceClientConfig) {
    this.apiKey = config.apiKey;
    this.baseUrl = (config.baseUrl ?? 'https://api.parlance.business').replace(/\/$/, '');
    this.clientName = config.clientName;
    this._fetch = config.fetch ?? globalThis.fetch.bind(globalThis);
  }

  // -------------------------------------------------------------------------
  // Core request helper
  // -------------------------------------------------------------------------

  private async request<T>(path: string, options: RequestInit = {}): Promise<T> {
    const url = `${this.baseUrl}${path}`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${this.apiKey}`,
      'X-Parlance-Client': this.clientName,
      ...((options.headers as Record<string, string>) ?? {}),
    };

    const res = await this._fetch(url, { ...options, headers });

    if (res.status === 401) {
      let msg = 'Invalid or revoked API key';
      try {
        const json = (await res.json()) as ApiEnvelope<unknown>;
        if (json.error) msg = json.error;
      } catch { /* ignore parse errors */ }
      throw new ParlanceAuthError(msg);
    }

    // Parse JSON for all responses (including non-2xx, which carry error messages)
    let json: ApiEnvelope<T>;
    try {
      json = (await res.json()) as ApiEnvelope<T>;
    } catch {
      throw new ParlanceApiError(
        `HTTP ${res.status} from ${path} — response body is not JSON`,
        res.status,
      );
    }

    if (!res.ok || json.error) {
      throw new ParlanceApiError(
        json.error ?? `HTTP ${res.status} from ${path}`,
        res.status,
      );
    }

    if (json.data === undefined || json.data === null) {
      // Some endpoints return { data: null } intentionally only on error paths;
      // for successful GETs/POSTs we always expect data.
      throw new ParlanceApiError(`No data returned from ${path}`, res.status);
    }

    return json.data;
  }

  // -------------------------------------------------------------------------
  // Connection / auth
  // -------------------------------------------------------------------------

  /**
   * Validates connectivity and API key.
   * Hits GET /api/v1/health (no auth required) then GET /api/v1/projects (requires auth).
   * Returns { ok: true } on success; throws ParlanceApiError / ParlanceAuthError on failure.
   */
  async testConnection(): Promise<{ ok: true }> {
    // Health check — no auth
    const healthRes = await this._fetch(`${this.baseUrl}/api/v1/health`);
    if (!healthRes.ok) {
      throw new ParlanceApiError(
        `Cannot reach Parlance API (${healthRes.status})`,
        healthRes.status,
      );
    }
    // Auth check — will throw ParlanceAuthError if key is bad
    await this.request<Project[]>('/api/v1/projects');
    return { ok: true };
  }

  // -------------------------------------------------------------------------
  // Projects
  // -------------------------------------------------------------------------

  /** GET /api/v1/projects */
  listProjects(): Promise<Project[]> {
    return this.request<Project[]>('/api/v1/projects');
  }

  // -------------------------------------------------------------------------
  // Contracts
  // -------------------------------------------------------------------------

  /** GET /api/v1/projects/:projectId/contracts */
  getContracts(projectId: string): Promise<ContractSummary[]> {
    return this.request<ContractSummary[]>(`/api/v1/projects/${projectId}/contracts`);
  }

  /** GET /api/v1/projects/:projectId/contracts/:contractId */
  getContractDetail(projectId: string, contractId: string): Promise<Contract> {
    return this.request<Contract>(`/api/v1/projects/${projectId}/contracts/${contractId}`);
  }

  /** POST /api/v1/projects/:projectId/contracts */
  createContract(projectId: string, input: ContractInput): Promise<Contract> {
    return this.request<Contract>(`/api/v1/projects/${projectId}/contracts`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** PUT /api/v1/projects/:projectId/contracts/:contractId */
  updateContract(
    projectId: string,
    contractId: string,
    input: Partial<ContractInput>,
  ): Promise<Contract> {
    return this.request<Contract>(`/api/v1/projects/${projectId}/contracts/${contractId}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  }

  /** DELETE /api/v1/projects/:projectId/contracts/:contractId */
  async deleteContract(projectId: string, contractId: string): Promise<void> {
    await this.request<{ deleted: boolean; id: string }>(
      `/api/v1/projects/${projectId}/contracts/${contractId}`,
      { method: 'DELETE' },
    );
  }

  // -------------------------------------------------------------------------
  // Glossary
  // -------------------------------------------------------------------------

  /** GET /api/v1/projects/:projectId/glossary */
  getGlossary(projectId: string): Promise<GlossaryTerm[]> {
    return this.request<GlossaryTerm[]>(`/api/v1/projects/${projectId}/glossary`);
  }

  /** POST /api/v1/projects/:projectId/glossary */
  createGlossaryTerm(projectId: string, input: GlossaryTermInput): Promise<GlossaryTerm> {
    return this.request<GlossaryTerm>(`/api/v1/projects/${projectId}/glossary`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  /** PUT /api/v1/projects/:projectId/glossary/:termId */
  updateGlossaryTerm(
    projectId: string,
    termId: string,
    input: Partial<GlossaryTermInput>,
  ): Promise<GlossaryTerm> {
    return this.request<GlossaryTerm>(`/api/v1/projects/${projectId}/glossary/${termId}`, {
      method: 'PUT',
      body: JSON.stringify(input),
    });
  }

  /** DELETE /api/v1/projects/:projectId/glossary/:termId */
  async deleteGlossaryTerm(projectId: string, termId: string): Promise<void> {
    await this.request<{ deleted: boolean; id: string }>(
      `/api/v1/projects/${projectId}/glossary/${termId}`,
      { method: 'DELETE' },
    );
  }

  // -------------------------------------------------------------------------
  // Audit results
  // -------------------------------------------------------------------------

  /** POST /api/v1/projects/:projectId/audit-results */
  pushAuditResults(projectId: string, input: AuditResultInput): Promise<AuditResult> {
    return this.request<AuditResult>(`/api/v1/projects/${projectId}/audit-results`, {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  // -------------------------------------------------------------------------
  // Validate
  // -------------------------------------------------------------------------

  /** POST /api/v1/validate */
  validate(input: ValidateInput): Promise<ValidationResult> {
    return this.request<ValidationResult>('/api/v1/validate', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  }

  // -------------------------------------------------------------------------
  // Standards
  // -------------------------------------------------------------------------

  /** GET /api/v1/projects/:projectId/standards */
  getStandards(projectId: string): Promise<Standard> {
    return this.request<Standard>(`/api/v1/projects/${projectId}/standards`);
  }
}
