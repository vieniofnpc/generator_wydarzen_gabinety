import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../lib/supabase.js', () => ({ supabaseAdmin: { from: vi.fn() } }));
vi.mock('./booking.service.js', () => ({ getBookings: vi.fn() }));
vi.mock('./activity.service.js', () => ({ logActivity: vi.fn() }));

import { supabaseAdmin } from '../lib/supabase.js';
import {
  countVisitStats,
  normalizeTagName,
  getCustomerList,
  addCustomerNote,
  addCustomerTag,
  deleteCustomerNote,
  getTagSuggestions,
  MAX_TAGS_PER_CUSTOMER,
} from './customer.service.js';

function chain(result: unknown) {
  const c: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'update', 'insert', 'delete', 'order', 'limit']) {
    c[m] = vi.fn(() => c);
  }
  c.single = vi.fn(async () => result);
  c.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
    Promise.resolve(result).then(resolve, reject);
  return c as Record<string, ReturnType<typeof vi.fn>> & { then: unknown };
}

/** Each table name gets a queue of results, consumed in call order */
function mockTables(tables: Record<string, unknown[]>) {
  const queues = Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, [...v]]));
  const chains: Record<string, ReturnType<typeof chain>[]> = {};
  vi.mocked(supabaseAdmin.from).mockImplementation(((table: string) => {
    const result = queues[table]?.shift();
    if (result === undefined) throw new Error(`Unexpected query on ${table}`);
    const c = chain(result);
    (chains[table] ??= []).push(c);
    return c;
  }) as never);
  return chains;
}

const customer = (id: string, first_name: string, phone: string | null = null) => ({
  id,
  tenant_id: 't1',
  psid: `psid-${id}`,
  first_name,
  phone,
  email: null,
  created_at: '2026-01-01T00:00:00Z',
});

beforeEach(() => {
  vi.mocked(supabaseAdmin.from).mockReset();
});

describe('countVisitStats', () => {
  it('counts every status separately', () => {
    expect(
      countVisitStats(['COMPLETED', 'COMPLETED', 'NO_SHOW', 'CANCELLED', 'CONFIRMED', 'CANCELLED'])
    ).toEqual({ completed: 2, no_shows: 1, cancelled: 2, upcoming: 1 });
  });

  it('returns zeros for a customer without bookings', () => {
    expect(countVisitStats([])).toEqual({ completed: 0, no_shows: 0, cancelled: 0, upcoming: 0 });
  });
});

describe('normalizeTagName', () => {
  it('trims and collapses whitespace', () => {
    expect(normalizeTagName('  stała   klientka ')).toBe('stała klientka');
  });
});

describe('getCustomerList', () => {
  const setup = () =>
    mockTables({
      customers: [
        { data: [customer('c1', 'Anna', '+48 600 100 200'), customer('c2', 'Ewa')], error: null },
      ],
      customer_tags: [
        {
          data: [
            { customer_id: 'c1', name: 'VIP' },
            { customer_id: 'c1', name: 'alergia' },
          ],
          error: null,
        },
      ],
      bookings: [
        {
          data: [
            { customer_id: 'c1', status: 'COMPLETED', slot: { start_time: '2026-03-01T10:00:00Z' } },
            { customer_id: 'c1', status: 'NO_SHOW', slot: { start_time: '2026-04-01T10:00:00Z' } },
            { customer_id: 'c1', status: 'CANCELLED', slot: { start_time: '2026-05-01T10:00:00Z' } },
          ],
          error: null,
        },
      ],
    });

  it('attaches sorted tags, counters and the last held visit (cancelled ones do not count)', async () => {
    setup();
    const list = await getCustomerList('t1');
    const anna = list.find((c) => c.id === 'c1')!;

    expect(anna.tags).toEqual(['alergia', 'VIP']);
    expect(anna.stats).toEqual({ completed: 1, no_shows: 1, cancelled: 1, upcoming: 0 });
    expect(anna.last_visit_at).toBe('2026-04-01T10:00:00Z');
    expect(list.find((c) => c.id === 'c2')!.last_visit_at).toBeNull();
  });

  it('searches by name, case-insensitively', async () => {
    setup();
    const list = await getCustomerList('t1', 'ANN');
    expect(list.map((c) => c.id)).toEqual(['c1']);
  });

  it('searches by phone ignoring spaces and the plus sign', async () => {
    setup();
    const list = await getCustomerList('t1', '600100');
    expect(list.map((c) => c.id)).toEqual(['c1']);
  });

  it('scopes every query to the tenant', async () => {
    const chains = setup();
    await getCustomerList('t1');
    for (const table of ['customers', 'customer_tags', 'bookings']) {
      expect(chains[table][0].eq).toHaveBeenCalledWith('tenant_id', 't1');
    }
  });
});

describe('notes', () => {
  it('rejects an empty note without touching the database', async () => {
    await expect(addCustomerNote('t1', 'c1', '   ')).rejects.toThrow('Note is empty');
    expect(supabaseAdmin.from).not.toHaveBeenCalled();
  });

  it('refuses a note for a customer of another tenant', async () => {
    mockTables({ customers: [{ data: null, error: { message: 'no rows' } }] });
    await expect(addCustomerNote('t1', 'foreign', 'alergia')).rejects.toThrow('Customer not found');
  });

  it('stores the trimmed text', async () => {
    const chains = mockTables({
      customers: [{ data: customer('c1', 'Anna'), error: null }],
      customer_notes: [{ data: { id: 'n1', body: 'alergia na lateks' }, error: null }],
    });
    await addCustomerNote('t1', 'c1', '  alergia na lateks ');
    expect(chains.customer_notes[0].insert).toHaveBeenCalledWith({
      tenant_id: 't1',
      customer_id: 'c1',
      body: 'alergia na lateks',
    });
  });

  it('reports a missing note on delete', async () => {
    mockTables({ customer_notes: [{ data: [], error: null }] });
    await expect(deleteCustomerNote('t1', 'c1', 'n1')).rejects.toThrow('Note not found');
  });
});

describe('addCustomerTag', () => {
  const withTags = (names: string[]) =>
    mockTables({
      customers: [{ data: customer('c1', 'Anna'), error: null }],
      customer_tags: [
        { data: names.map((name, i) => ({ id: `tag${i}`, customer_id: 'c1', name })), error: null },
        { data: { id: 'new', customer_id: 'c1', name: 'x' }, error: null },
      ],
    });

  it('treats "vip" and "VIP" as the same tag and returns the existing one', async () => {
    const chains = withTags(['VIP']);
    const tag = await addCustomerTag('t1', 'c1', ' vip ');
    expect(tag.id).toBe('tag0');
    expect(chains.customer_tags).toHaveLength(1); // no insert happened
  });

  it('inserts a normalized new tag', async () => {
    const chains = withTags(['VIP']);
    await addCustomerTag('t1', 'c1', 'stała   klientka');
    expect(chains.customer_tags[1].insert).toHaveBeenCalledWith({
      tenant_id: 't1',
      customer_id: 'c1',
      name: 'stała klientka',
    });
  });

  it('enforces the per-customer limit', async () => {
    withTags(Array.from({ length: MAX_TAGS_PER_CUSTOMER }, (_, i) => `tag-${i}`));
    await expect(addCustomerTag('t1', 'c1', 'jeszcze jeden')).rejects.toThrow('Too many tags');
  });

  it('rejects empty and over-long names', async () => {
    await expect(addCustomerTag('t1', 'c1', '  ')).rejects.toThrow('Tag is empty');
    await expect(addCustomerTag('t1', 'c1', 'a'.repeat(31))).rejects.toThrow('Tag is too long');
  });
});

describe('getTagSuggestions', () => {
  it('merges case variants and orders by popularity', async () => {
    mockTables({
      customer_tags: [
        {
          data: [{ name: 'VIP' }, { name: 'alergia' }, { name: 'vip' }, { name: 'alergia' }, { name: 'nowa' }],
          error: null,
        },
      ],
    });
    expect(await getTagSuggestions('t1')).toEqual(['alergia', 'VIP', 'nowa']);
  });
});
