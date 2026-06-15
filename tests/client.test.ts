import { describe, it, expect, vi } from 'vitest';
import { ParlanceClient } from '../src/client.js';
import { ParlanceApiError, ParlanceAuthError } from '../src/errors.js';

// ---------------------------------------------------------------------------
// Fake fetch factory helpers
// ---------------------------------------------------------------------------

function makeFetch(status: number, body: unknown): typeof fetch {
  return vi.fn().mockResolvedValue({
    status,
    ok: status >= 200 && status < 300,
    json: () => Promise.resolve(body),
    text: () => Promise.resolve(JSON.stringify(body)),
  }) as unknown as typeof fetch;
}

function makeNetworkErrorFetch(): typeof fetch {
  return vi.fn().mockRejectedValue(new TypeError('Network error')) as unknown as typeof fetch;
}

// Convenience factory
function client(fakeFetch: typeof fetch) {
  return new ParlanceClient({
    apiKey: 'test-key-abc',
    baseUrl: 'https://api.parlance.example',
    clientName: 'test-client/1.0.0',
    fetch: fakeFetch,
  });
}

// ---------------------------------------------------------------------------
// request<T> — envelope + error handling
// ---------------------------------------------------------------------------

describe('request<T> — envelope handling', () => {
  it('unwraps { data } on 2xx success', async () => {
    const fakeFetch = makeFetch(200, { data: [{ id: '1', name: 'Alpha' }], error: null });
    const c = client(fakeFetch);
    const result = await c.listProjects();
    expect(result).toEqual([{ id: '1', name: 'Alpha' }]);
  });

  it('throws ParlanceApiError when envelope contains error field', async () => {
    const fakeFetch = makeFetch(200, { data: null, error: 'Something went wrong' });
    const c = client(fakeFetch);
    await expect(c.listProjects()).rejects.toThrow(ParlanceApiError);
    await expect(c.listProjects()).rejects.toThrow('Something went wrong');
  });

  it('sets status on ParlanceApiError for non-2xx responses', async () => {
    const fakeFetch = makeFetch(500, { data: null, error: 'Server exploded' });
    const c = client(fakeFetch);
    try {
      await c.listProjects();
      expect.fail('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(ParlanceApiError);
      expect((err as ParlanceApiError).status).toBe(500);
    }
  });

  it('throws ParlanceAuthError on 401', async () => {
    const fakeFetch = makeFetch(401, { data: null, error: 'Unauthorized' });
    const c = client(fakeFetch);
    await expect(c.listProjects()).rejects.toBeInstanceOf(ParlanceAuthError);
  });

  it('ParlanceAuthError carries status 401', async () => {
    const fakeFetch = makeFetch(401, { data: null, error: 'Invalid or revoked API key' });
    const c = client(fakeFetch);
    try {
      await c.listProjects();
      expect.fail('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(ParlanceAuthError);
      expect((err as ParlanceAuthError).status).toBe(401);
    }
  });

  it('throws ParlanceApiError when 2xx but data is missing', async () => {
    const fakeFetch = makeFetch(200, { error: null }); // no data key at all
    const c = client(fakeFetch);
    await expect(c.listProjects()).rejects.toThrow(ParlanceApiError);
    await expect(c.listProjects()).rejects.toThrow('No data returned');
  });

  it('throws ParlanceApiError when 2xx but data is null', async () => {
    const fakeFetch = makeFetch(200, { data: null, error: null });
    const c = client(fakeFetch);
    await expect(c.listProjects()).rejects.toThrow(ParlanceApiError);
  });
});

// ---------------------------------------------------------------------------
// request<T> — header injection
// ---------------------------------------------------------------------------

describe('request<T> — header injection', () => {
  it('sends Authorization: Bearer header', async () => {
    const fakeFetch = makeFetch(200, { data: [], error: null });
    const c = client(fakeFetch);
    await c.listProjects();
    const [, init] = (fakeFetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['Authorization']).toBe('Bearer test-key-abc');
  });

  it('sends X-Parlance-Client header', async () => {
    const fakeFetch = makeFetch(200, { data: [], error: null });
    const c = client(fakeFetch);
    await c.listProjects();
    const [, init] = (fakeFetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['X-Parlance-Client']).toBe('test-client/1.0.0');
  });

  it('sends Content-Type: application/json', async () => {
    const fakeFetch = makeFetch(200, { data: [], error: null });
    const c = client(fakeFetch);
    await c.listProjects();
    const [, init] = (fakeFetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    const headers = init.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
  });
});

// ---------------------------------------------------------------------------
// Per-method — path, verb, body
// ---------------------------------------------------------------------------

describe('listProjects', () => {
  it('calls GET /api/v1/projects', async () => {
    const fakeFetch = makeFetch(200, { data: [], error: null });
    const c = client(fakeFetch);
    await c.listProjects();
    const [url, init] = (fakeFetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.parlance.example/api/v1/projects');
    expect(init.method).toBeUndefined(); // default GET
  });
});

describe('getContracts', () => {
  it('calls GET /api/v1/projects/:id/contracts', async () => {
    const fakeFetch = makeFetch(200, { data: [], error: null });
    const c = client(fakeFetch);
    await c.getContracts('proj-1');
    const [url, init] = (fakeFetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.parlance.example/api/v1/projects/proj-1/contracts');
    expect(init.method).toBeUndefined();
  });
});

describe('getContractDetail', () => {
  it('calls GET /api/v1/projects/:id/contracts/:cid', async () => {
    const detail = {
      id: 'c1', name: 'Button', description: null, category: 'atom',
      status: 'active', design_intent: {}, origin: null,
      platform_specs: [], standards: null, glossary_terms: [],
      created_at: '', updated_at: '',
    };
    const fakeFetch = makeFetch(200, { data: detail, error: null });
    const c = client(fakeFetch);
    await c.getContractDetail('proj-1', 'c1');
    const [url] = (fakeFetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.parlance.example/api/v1/projects/proj-1/contracts/c1');
  });
});

describe('createContract', () => {
  it('calls POST /api/v1/projects/:id/contracts with body', async () => {
    const contract = {
      id: 'c2', name: 'Badge', description: 'A badge', category: 'atom',
      status: 'draft', design_intent: {}, origin: null,
      platform_specs: [], standards: null, glossary_terms: [],
      created_at: '', updated_at: '',
    };
    const fakeFetch = makeFetch(201, { data: contract, error: null });
    const c = client(fakeFetch);
    await c.createContract('proj-1', { name: 'Badge', description: 'A badge', category: 'atom' });
    const [url, init] = (fakeFetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.parlance.example/api/v1/projects/proj-1/contracts');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({
      name: 'Badge',
      description: 'A badge',
      category: 'atom',
    });
  });
});

describe('updateContract', () => {
  it('calls PUT /api/v1/projects/:id/contracts/:cid with partial body', async () => {
    const updated = {
      id: 'c1', name: 'Button Updated', description: null, category: 'atom',
      status: 'active', design_intent: {}, origin: null,
      platform_specs: [], standards: null, glossary_terms: [],
      created_at: '', updated_at: '',
    };
    const fakeFetch = makeFetch(200, { data: updated, error: null });
    const c = client(fakeFetch);
    await c.updateContract('proj-1', 'c1', { status: 'active' });
    const [url, init] = (fakeFetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.parlance.example/api/v1/projects/proj-1/contracts/c1');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body as string)).toEqual({ status: 'active' });
  });
});

describe('deleteContract', () => {
  it('calls DELETE /api/v1/projects/:id/contracts/:cid and resolves void', async () => {
    const fakeFetch = makeFetch(200, { data: { deleted: true, id: 'c1' }, error: null });
    const c = client(fakeFetch);
    const result = await c.deleteContract('proj-1', 'c1');
    expect(result).toBeUndefined();
    const [url, init] = (fakeFetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.parlance.example/api/v1/projects/proj-1/contracts/c1');
    expect(init.method).toBe('DELETE');
  });
});

describe('getGlossary', () => {
  it('calls GET /api/v1/projects/:id/glossary', async () => {
    const fakeFetch = makeFetch(200, { data: [], error: null });
    const c = client(fakeFetch);
    await c.getGlossary('proj-1');
    const [url, init] = (fakeFetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.parlance.example/api/v1/projects/proj-1/glossary');
    expect(init.method).toBeUndefined();
  });
});

describe('createGlossaryTerm', () => {
  it('calls POST /api/v1/projects/:id/glossary with body', async () => {
    const term = {
      id: 't1', name: 'spacing-md', raw_value: '16px',
      category: 'General', translations: {}, created_at: '', updated_at: '',
    };
    const fakeFetch = makeFetch(200, { data: term, error: null });
    const c = client(fakeFetch);
    await c.createGlossaryTerm('proj-1', { name: 'spacing-md', raw_value: '16px' });
    const [url, init] = (fakeFetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.parlance.example/api/v1/projects/proj-1/glossary');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ name: 'spacing-md', raw_value: '16px' });
  });
});

describe('updateGlossaryTerm', () => {
  it('calls PUT /api/v1/projects/:id/glossary/:termId with partial body', async () => {
    const term = {
      id: 't1', name: 'spacing-md', raw_value: '20px',
      category: 'General', translations: {}, created_at: '', updated_at: '',
    };
    const fakeFetch = makeFetch(200, { data: term, error: null });
    const c = client(fakeFetch);
    await c.updateGlossaryTerm('proj-1', 't1', { raw_value: '20px' });
    const [url, init] = (fakeFetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.parlance.example/api/v1/projects/proj-1/glossary/t1');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body as string)).toEqual({ raw_value: '20px' });
  });
});

describe('deleteGlossaryTerm', () => {
  it('calls DELETE /api/v1/projects/:id/glossary/:termId and resolves void', async () => {
    const fakeFetch = makeFetch(200, { data: { deleted: true, id: 't1' }, error: null });
    const c = client(fakeFetch);
    const result = await c.deleteGlossaryTerm('proj-1', 't1');
    expect(result).toBeUndefined();
    const [url, init] = (fakeFetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.parlance.example/api/v1/projects/proj-1/glossary/t1');
    expect(init.method).toBe('DELETE');
  });
});

describe('pushAuditResults', () => {
  it('calls POST /api/v1/projects/:id/audit-results with body', async () => {
    const fakeFetch = makeFetch(201, { data: { inserted: 2 }, error: null });
    const c = client(fakeFetch);
    await c.pushAuditResults('proj-1', {
      results: [
        { rule_id: 'WCAG_1_1_1', severity: 'error', message: 'Missing alt text' },
        { rule_id: 'WCAG_1_4_3', severity: 'warning', message: 'Contrast ratio low' },
      ],
    });
    const [url, init] = (fakeFetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.parlance.example/api/v1/projects/proj-1/audit-results');
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body as string) as { results: { rule_id: string }[] };
    expect(body.results).toHaveLength(2);
    expect(body.results[0]?.rule_id).toBe('WCAG_1_1_1');
  });

  it('returns the inserted count', async () => {
    const fakeFetch = makeFetch(201, { data: { inserted: 3 }, error: null });
    const c = client(fakeFetch);
    const result = await c.pushAuditResults('proj-1', {
      results: [
        { rule_id: 'R1', severity: 'info', message: 'FYI' },
        { rule_id: 'R2', severity: 'warning', message: 'Heads up' },
        { rule_id: 'R3', severity: 'error', message: 'Broken' },
      ],
    });
    expect(result.inserted).toBe(3);
  });
});

describe('validate', () => {
  it('calls POST /api/v1/validate with body', async () => {
    const validationResult = {
      contract_name: 'Button',
      overall_pass: true,
      score: 100,
      checks: [],
    };
    const fakeFetch = makeFetch(200, { data: validationResult, error: null });
    const c = client(fakeFetch);
    await c.validate({
      contract_id: 'c1',
      design_data: {
        component_name: 'Button',
        properties: { has_focus_ring: true },
        states_present: ['default', 'hover'],
        platform: 'web',
      },
    });
    const [url, init] = (fakeFetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.parlance.example/api/v1/validate');
    expect(init.method).toBe('POST');
    const body = JSON.parse(init.body as string) as { contract_id: string };
    expect(body.contract_id).toBe('c1');
  });
});

describe('getStandards', () => {
  it('calls GET /api/v1/projects/:id/standards', async () => {
    const standards = {
      project_id: 'proj-1',
      average_score: 87,
      total_contracts: 5,
      by_wcag_level: { A: { pass: 5, total: 5 }, AA: { pass: 4, total: 5 }, AAA: { pass: 1, total: 5 } },
      worst_performing: [],
      trend: [],
    };
    const fakeFetch = makeFetch(200, { data: standards, error: null });
    const c = client(fakeFetch);
    await c.getStandards('proj-1');
    const [url, init] = (fakeFetch as ReturnType<typeof vi.fn>).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.parlance.example/api/v1/projects/proj-1/standards');
    expect(init.method).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Error class inheritance
// ---------------------------------------------------------------------------

describe('error class hierarchy', () => {
  it('ParlanceAuthError is instanceof ParlanceApiError', () => {
    const err = new ParlanceAuthError('bad key');
    expect(err).toBeInstanceOf(ParlanceApiError);
    expect(err).toBeInstanceOf(ParlanceAuthError);
  });

  it('ParlanceApiError is instanceof Error', () => {
    const err = new ParlanceApiError('oops', 500, 'ERR_CODE');
    expect(err).toBeInstanceOf(Error);
    expect(err.status).toBe(500);
    expect(err.code).toBe('ERR_CODE');
  });
});

// ---------------------------------------------------------------------------
// testConnection
// ---------------------------------------------------------------------------

describe('testConnection', () => {
  it('returns { ok: true } when health + projects both succeed', async () => {
    const fakeFetch = vi.fn()
      .mockResolvedValueOnce({
        status: 200, ok: true,
        json: () => Promise.resolve({ data: { status: 'healthy' }, error: null }),
        text: () => Promise.resolve(''),
      })
      .mockResolvedValueOnce({
        status: 200, ok: true,
        json: () => Promise.resolve({ data: [], error: null }),
        text: () => Promise.resolve(''),
      }) as unknown as typeof fetch;
    const c = client(fakeFetch);
    const result = await c.testConnection();
    expect(result).toEqual({ ok: true });
  });

  it('throws ParlanceAuthError when projects returns 401', async () => {
    const fakeFetch = vi.fn()
      .mockResolvedValueOnce({
        status: 200, ok: true,
        json: () => Promise.resolve({ data: { status: 'healthy' }, error: null }),
        text: () => Promise.resolve(''),
      })
      .mockResolvedValueOnce({
        status: 401, ok: false,
        json: () => Promise.resolve({ data: null, error: 'Unauthorized' }),
        text: () => Promise.resolve(''),
      }) as unknown as typeof fetch;
    const c = client(fakeFetch);
    await expect(c.testConnection()).rejects.toBeInstanceOf(ParlanceAuthError);
  });

  it('throws ParlanceApiError when health endpoint returns non-200', async () => {
    const fakeFetch = vi.fn().mockResolvedValueOnce({
      status: 503, ok: false,
      json: () => Promise.resolve({}),
      text: () => Promise.resolve(''),
    }) as unknown as typeof fetch;
    const c = client(fakeFetch);
    await expect(c.testConnection()).rejects.toBeInstanceOf(ParlanceApiError);
  });
});

// ---------------------------------------------------------------------------
// Network error propagation
// ---------------------------------------------------------------------------

describe('network errors', () => {
  it('propagates a TypeError from fetch (network failure)', async () => {
    const fakeFetch = makeNetworkErrorFetch();
    const c = client(fakeFetch);
    await expect(c.listProjects()).rejects.toThrow(TypeError);
  });
});
