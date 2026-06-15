import { describe, it, expect, vi } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ParlanceClient } from '../src/client.js';
import { CONTRACT_STATUSES } from '../src/types.js';

// ---------------------------------------------------------------------------
// API <-> SDK contract tests
//
// The SDK hand-maintains enums (e.g. ContractStatus) that must stay in lockstep
// with the platform's wire format. This suite is the seed of that contract
// layer: it pins the canonical vocabulary and, when the platform repo is
// available, drift-checks the SDK against the platform's real source of truth.
//
// Full version (future): record representative real API responses into shared
// fixtures and decode them here + in a Swift mirror, so every wire shape — not
// just enums — is verified end to end.
// ---------------------------------------------------------------------------

// Hard-coded expectation so any intended change to the vocabulary is a visible,
// reviewed diff in this file (not a silent edit elsewhere).
const CANONICAL_CONTRACT_STATUSES = ['draft', 'active', 'archived', 'deprecated'];

function makeFetch(status: number, body: unknown): typeof fetch {
  return vi.fn().mockResolvedValue({
    status,
    ok: status >= 200 && status < 300,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  }) as unknown as typeof fetch;
}

function client(fakeFetch: typeof fetch) {
  return new ParlanceClient({
    apiKey: 'test-key',
    baseUrl: 'https://api.parlance.example',
    clientName: 'contract-test/1.0.0',
    fetch: fakeFetch,
  });
}

describe('contract: canonical vocabulary', () => {
  it('CONTRACT_STATUSES matches the documented canonical set', () => {
    expect([...CONTRACT_STATUSES]).toEqual(CANONICAL_CONTRACT_STATUSES);
  });
});

// ---------------------------------------------------------------------------
// Drift check vs the platform's real source of truth.
// Locates the platform repo (PARLANCE_PLATFORM_DIR env, or the sibling
// ../parlance). Skips — does NOT fail — when unavailable (e.g. a standalone CI
// checkout); enable it in CI by checking out jpace-cloud/parlance and pointing
// PARLANCE_PLATFORM_DIR at it.
// ---------------------------------------------------------------------------

function findPlatformDir(): string | null {
  const candidates = [
    process.env.PARLANCE_PLATFORM_DIR,
    resolve(process.cwd(), '../parlance'),
  ].filter((c): c is string => Boolean(c));
  for (const c of candidates) {
    if (existsSync(join(c, 'packages/shared-types/src/enums.ts'))) return c;
  }
  return null;
}

function parseZodEnum(src: string, schemaName: string): string[] | null {
  const m = src.match(new RegExp(`${schemaName}\\s*=\\s*z\\.enum\\(\\[([^\\]]+)\\]\\)`));
  if (!m) return null;
  const vals = m[1].match(/'([^']+)'/g);
  return vals ? vals.map((s) => s.replace(/'/g, '')) : null;
}

const platformDir = findPlatformDir();

describe('contract: SDK enums match the platform source of truth', () => {
  const run = platformDir ? it : it.skip;
  if (!platformDir) {
    console.warn(
      '[contract] platform repo not found — skipping drift check. Set PARLANCE_PLATFORM_DIR or place jpace-cloud/parlance at ../parlance to enable.',
    );
  }

  run('ContractStatus matches @parlance/shared-types ContractStatusSchema', () => {
    const src = readFileSync(join(platformDir!, 'packages/shared-types/src/enums.ts'), 'utf8');
    const platformStatuses = parseZodEnum(src, 'ContractStatusSchema');
    expect(platformStatuses, 'could not parse ContractStatusSchema from the platform').not.toBeNull();
    expect([...CONTRACT_STATUSES]).toEqual(platformStatuses);
  });

  run('ContractStatus matches the contract_status Postgres enum', () => {
    const migDir = join(platformDir!, 'supabase/migrations');
    const schemaFile = readdirSync(migDir).find((f) => f.endsWith('schema.sql'));
    expect(schemaFile, 'no *schema.sql migration found in the platform').toBeTruthy();
    const sql = readFileSync(join(migDir, schemaFile!), 'utf8');
    const m = sql.match(/create type contract_status as enum \(([^)]+)\)/i);
    expect(m, 'contract_status enum not found in the platform migration').not.toBeNull();
    const dbStatuses = (m![1].match(/'([^']+)'/g) ?? []).map((s) => s.replace(/'/g, ''));
    expect([...CONTRACT_STATUSES]).toEqual(dbStatuses);
  });
});

// ---------------------------------------------------------------------------
// Wire-decode: a real-shaped contract-detail envelope decodes for every status.
// Field names mirror the API's contract-detail response.
// ---------------------------------------------------------------------------

describe('contract: getContractDetail decodes a real-shaped envelope', () => {
  for (const status of CONTRACT_STATUSES) {
    it(`decodes a "${status}" contract`, async () => {
      const data = {
        id: 'c1',
        name: 'Button',
        description: null,
        category: 'atom',
        status,
        design_intent: {},
        origin: null,
        platform_specs: [],
        standards: null,
        glossary_terms: [],
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      };
      const c = client(makeFetch(200, { data, error: null }));
      const result = await c.getContractDetail('proj-1', 'c1');
      expect(result.id).toBe('c1');
      expect(result.status).toBe(status);
      expect(CONTRACT_STATUSES).toContain(result.status);
    });
  }
});
