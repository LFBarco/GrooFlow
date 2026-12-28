import { afterEach, expect, it, vi } from 'vitest';
import { restRepository } from './rest';

afterEach(() => vi.unstubAllGlobals());

it('limits an autosave burst and releases queued writes after a failed request', async () => {
  let active = 0;
  let peak = 0;
  const requests: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    requests.push(url);
    active++;
    peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active--;
    if (url.endsWith('data%3Afail')) throw new Error('Connection failed');
    return new Response('{"ok":true,"revision":"r1"}', { status: 200 });
  }));

  const keys = ['data:fail', 'data:users', ...Array.from({ length: 18 }, (_, i) => `data:${i}`)];
  const results = await Promise.allSettled(keys.map((key) => restRepository.kv.set(key, [])));

  expect(peak).toBeLessThanOrEqual(4);
  expect(peak).toBeGreaterThan(1);
  expect(requests).toHaveLength(keys.length);
  expect(requests[1]).toContain('/kv/data%3Ausers');
  expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(keys.length - 1);
  expect(results[0].status).toBe('rejected');
  await expect(restRepository.kv.set('data:users', [])).resolves.toBeUndefined();
});

it('refreshes revision and retries KV PUT after HTTP 409 conflict', async () => {
  let putCount = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'PUT') {
        putCount += 1;
        if (putCount === 1) {
          return new Response(
            JSON.stringify({ ok: false, error: 'Los datos cambiaron. Recarga antes de guardar; tu borrador se conserva.' }),
            { status: 409 }
          );
        }
        return new Response(JSON.stringify({ ok: true, revision: 'rev-new' }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true, value: [], revision: 'rev-fresh' }), { status: 200 });
    })
  );

  await expect(restRepository.kv.set('data:users', [{ id: 'u1' }])).resolves.toBeUndefined();
  expect(putCount).toBe(2);
});

it('on 409 merges remote-only list rows before retry', async () => {
  let putCount = 0;
  let secondBody: unknown;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'PUT') {
        putCount += 1;
        if (putCount === 1) {
          return new Response(JSON.stringify({ ok: false, error: 'Los datos cambiaron.' }), {
            status: 409,
          });
        }
        secondBody = JSON.parse(String(init?.body ?? '{}'));
        return new Response(JSON.stringify({ ok: true, revision: 'rev-2' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          ok: true,
          value: [{ id: 'remote-1', amount: 1 }],
          revision: 'rev-1',
        }),
        { status: 200 }
      );
    })
  );

  await restRepository.kv.set('data:pettyCash', [{ id: 'local-1', amount: 2 }]);
  expect(putCount).toBe(2);
  const value = (secondBody as { value: Array<{ id: string }> }).value;
  expect(value.map((r) => r.id).sort()).toEqual(['local-1', 'remote-1']);
});

it('setStrict no reintenta ante 409 (no reenvía datos viejos)', async () => {
  let putCount = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      if ((init?.method ?? 'GET').toUpperCase() === 'PUT') {
        putCount += 1;
        return new Response(JSON.stringify({ ok: false, error: 'Los datos cambiaron.' }), {
          status: 409,
        });
      }
      return new Response(JSON.stringify({ ok: true, value: {}, revision: 'r' }), { status: 200 });
    })
  );

  await expect(
    restRepository.kv.setStrict!('settings:accidentes-trabajo', { records: [] })
  ).rejects.toMatchObject({ status: 409 });
  expect(putCount).toBe(1);
});

it('on 409 for data:inventory preserves remote equipment added in another tab/session', async () => {
  let putCount = 0;
  let secondBody: unknown;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'PUT') {
        putCount += 1;
        if (putCount === 1) {
          return new Response(JSON.stringify({ ok: false, error: 'Los datos cambiaron.' }), {
            status: 409,
          });
        }
        secondBody = JSON.parse(String(init?.body ?? '{}'));
        return new Response(JSON.stringify({ ok: true, revision: 'rev-inv-2' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          ok: true,
          value: {
            equipment: [
              { id: 'eq-1', name: 'Viejo', updatedAt: '2026-11-29T22:10:00Z' },
              { id: 'eq-2', name: 'Masivo 1', updatedAt: '2026-11-29T23:00:00Z' },
              { id: 'eq-3', name: 'Masivo 2', updatedAt: '2026-11-29T23:00:00Z' },
            ],
            maintenance: [],
            categoryConfig: [{ id: 'imagen', label: 'Imagen' }],
          },
          revision: 'rev-inv-1',
        }),
        { status: 200 }
      );
    })
  );

  // Pestaña desactualizada con solo eq-1 intenta guardar
  await restRepository.kv.set('data:inventory', {
    equipment: [{ id: 'eq-1', name: 'Viejo', updatedAt: '2026-11-29T22:10:00Z' }],
    maintenance: [],
    categoryConfig: [{ id: 'imagen', label: 'Imagen' }],
  });

  expect(putCount).toBe(2);
  const val = (secondBody as { value: { equipment: Array<{ id: string }> } }).value;
  expect(val.equipment.map((e) => e.id).sort()).toEqual(['eq-1', 'eq-2', 'eq-3']);
});

it('on 409 for settings:system merges all nested domain sub-objects without clobbering other modules', async () => {
  let putCount = 0;
  let secondBody: unknown;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'PUT') {
        putCount += 1;
        if (putCount === 1) {
          return new Response(JSON.stringify({ ok: false, error: 'Los datos cambiaron.' }), {
            status: 409,
          });
        }
        secondBody = JSON.parse(String(init?.body ?? '{}'));
        return new Response(JSON.stringify({ ok: true, revision: 'rev-sys-2' }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          ok: true,
          value: {
            accounting: { igvAccount: '40111' },
            pettyCash: { totalFundLimit: 1500 },
            buk: { domain: 'groomers.buk.pe' },
            productCatalog: { lines: ['Alimentos'] },
          },
          revision: 'rev-sys-1',
        }),
        { status: 200 }
      );
    })
  );

  await restRepository.kv.set('settings:system', {
    accounting: { cashbackAccount: '75991' },
    pettyCash: { maxTicketAmount: 300 },
    sunat: { enabled: true },
  });

  expect(putCount).toBe(2);
  const val = (secondBody as { value: Record<string, Record<string, unknown>> }).value;
  expect(val.accounting).toEqual({ igvAccount: '40111', cashbackAccount: '75991' });
  expect(val.pettyCash).toEqual({ totalFundLimit: 1500, maxTicketAmount: 300 });
  expect(val.buk).toEqual({ domain: 'groomers.buk.pe' });
  expect(val.productCatalog).toEqual({ lines: ['Alimentos'] });
  expect(val.sunat).toEqual({ enabled: true });
});

it('on 409 for data:pettyCashMeta and settings:alertReadState preserves remote entries', async () => {
  let putCount = 0;
  let metaBody: unknown;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'PUT') {
        putCount += 1;
        if (putCount === 1 || putCount === 3) {
          return new Response(JSON.stringify({ ok: false, error: 'Los datos cambiaron.' }), {
            status: 409,
          });
        }
        metaBody = JSON.parse(String(init?.body ?? '{}'));
        return new Response(JSON.stringify({ ok: true, revision: `rev-${putCount}` }), { status: 200 });
      }
      if (url.includes('pettyCashMeta')) {
        return new Response(
          JSON.stringify({
            ok: true,
            value: {
              weekClosures: [{ weekKey: '2026-W47', sedeId: 's1' }],
              weekPreClosures: [],
              fundDeliveries: [{ id: 'fd-remote', amount: 500 }],
            },
            revision: 'rev-m1',
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          value: { readIds: ['alert-1', 'alert-2'] },
          revision: 'rev-a1',
        }),
        { status: 200 }
      );
    })
  );

  await restRepository.kv.set('data:pettyCashMeta', {
    weekClosures: [{ weekKey: '2026-W48', sedeId: 's1' }],
    weekPreClosures: [],
    fundDeliveries: [{ id: 'fd-local', amount: 700 }],
  });
  const mVal = (metaBody as {
    value: { weekClosures: Array<{ weekKey: string }>; fundDeliveries: Array<{ id: string }> };
  }).value;
  expect(mVal.weekClosures.map((w) => w.weekKey).sort()).toEqual(['2026-W47', '2026-W48']);
  expect(mVal.fundDeliveries.map((f) => f.id).sort()).toEqual(['fd-local', 'fd-remote']);

  await restRepository.kv.set('settings:alertReadState', {
    readIds: ['alert-2', 'alert-3'],
  });
  const aVal = (metaBody as { value: { readIds: string[] } }).value;
  expect(aVal.readIds.sort()).toEqual(['alert-1', 'alert-2', 'alert-3']);
});

it('on 409 for data:pettyCashMeta a reopen tombstone drops the remote closure', async () => {
  let putCount = 0;
  let metaBody: unknown;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = (init?.method ?? 'GET').toUpperCase();
      if (method === 'PUT') {
        putCount += 1;
        if (putCount === 1) {
          return new Response(JSON.stringify({ ok: false, error: 'Los datos cambiaron.' }), {
            status: 409,
          });
        }
        metaBody = JSON.parse(String(init?.body ?? '{}'));
        return new Response(JSON.stringify({ ok: true, revision: `rev-${putCount}` }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          ok: true,
          value: {
            weekClosures: [
              {
                id: 'c-w47',
                custodianId: 'u1',
                weekNumber: '2026-W47',
                closedAt: '2026-11-20T10:00:00.000Z',
              },
            ],
            weekPreClosures: [],
            fundDeliveries: [],
            weekReopens: [],
          },
          revision: 'rev-m1',
        }),
        { status: 200 }
      );
    })
  );

  await restRepository.kv.set('data:pettyCashMeta', {
    weekClosures: [],
    weekPreClosures: [],
    fundDeliveries: [],
    weekReopens: [
      {
        id: 'reopen-u1-2026-W47',
        custodianId: 'u1',
        weekNumber: '2026-W47',
        reopenedAt: '2026-11-21T10:00:00.000Z',
      },
    ],
  });
  const mVal = (metaBody as {
    value: { weekClosures: Array<{ id: string }>; weekReopens: Array<{ id: string }> };
  }).value;
  expect(mVal.weekClosures).toEqual([]);
  expect(mVal.weekReopens.map((r) => r.id)).toEqual(['reopen-u1-2026-W47']);
});
