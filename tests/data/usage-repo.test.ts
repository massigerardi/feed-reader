import { describe, expect, it } from 'vitest';
import { createUsageRepo, localDay } from '../../src/data/repos/usage';
import { createMigratedDatabase } from './testDatabase';

async function setup() {
  const test = await createMigratedDatabase();
  return { ...test, usage: createUsageRepo(test.db) };
}

const rows = (sqlite: Awaited<ReturnType<typeof setup>>['sqlite']) =>
  sqlite
    .prepare(
      'SELECT day, provider_id, input_tokens, output_tokens, reserved_tokens, requests, articles FROM usage_ledger ORDER BY day, provider_id',
    )
    .all();

// A daily cap no test reaches but the cap tests.
const NO_CAP = Number.MAX_SAFE_INTEGER;

const ZERO = { articles: 0, tokens: 0, estimated: 0, requests: 0 };

describe('localDay', () => {
  it('gives the device-local date as YYYY-MM-DD', () => {
    expect(localDay(new Date(2026, 0, 5, 0, 0).getTime())).toBe('2026-01-05');
    expect(localDay(new Date(2026, 10, 28, 23, 59, 59, 999).getTime())).toBe('2026-11-28');
    expect(localDay(new Date(2026, 10, 29, 0, 0).getTime())).toBe('2026-11-29');
  });
});

describe('usage repository', () => {
  it('reserves an estimate and a request, adding to the day and provider', async () => {
    const { usage, sqlite } = await setup();
    await usage.reserve({
      day: '2026-11-28',
      providerId: 'anthropic',
      tokens: 900,
      dailyCap: NO_CAP,
    });
    await usage.reserve({
      day: '2026-11-28',
      providerId: 'anthropic',
      tokens: 100,
      dailyCap: NO_CAP,
    });
    expect(rows(sqlite)).toEqual([
      {
        day: '2026-11-28',
        provider_id: 'anthropic',
        input_tokens: 0,
        output_tokens: 0,
        reserved_tokens: 1000,
        requests: 2,
        articles: 0,
      },
    ]);
  });

  it('settles actual: adds the reported counts and the articles, and removes the booking', async () => {
    const { usage } = await setup();
    const day = '2026-11-28';
    await usage.reserve({ day, providerId: 'openai', tokens: 900, dailyCap: NO_CAP });
    await usage.settle(
      { day, providerId: 'openai', reserved: 900, articles: 3 },
      { kind: 'actual', input: 250, output: 60 },
    );
    expect(await usage.dayUsage(day)).toEqual({
      articles: 3,
      tokens: 310,
      estimated: 0,
      requests: 1,
    });
  });

  it('settles release: removes the booking, counting no tokens', async () => {
    const { usage } = await setup();
    const day = '2026-11-28';
    await usage.reserve({ day, providerId: 'openai', tokens: 900, dailyCap: NO_CAP });
    await usage.settle(
      { day, providerId: 'openai', reserved: 900, articles: 0 },
      { kind: 'release' },
    );
    expect(await usage.dayUsage(day)).toEqual({ ...ZERO, requests: 1 });
  });

  it('settles keep: the booking stays counted as an estimate', async () => {
    const { usage } = await setup();
    const day = '2026-11-28';
    await usage.reserve({ day, providerId: 'openai', tokens: 900, dailyCap: NO_CAP });
    await usage.settle({ day, providerId: 'openai', reserved: 900, articles: 0 }, { kind: 'keep' });
    expect(await usage.dayUsage(day)).toEqual({
      articles: 0,
      tokens: 900,
      estimated: 900,
      requests: 1,
    });
  });

  it('keeps a booking left unsettled counted as estimated', async () => {
    const { usage } = await setup();
    const day = '2026-11-28';
    await usage.reserve({ day, providerId: 'openai', tokens: 700, dailyCap: NO_CAP });
    await usage.reserve({ day, providerId: 'openai', tokens: 300, dailyCap: NO_CAP });
    await usage.settle(
      { day, providerId: 'openai', reserved: 300, articles: 1 },
      { kind: 'actual', input: 100, output: 20 },
    );
    expect(await usage.dayUsage(day)).toEqual({
      articles: 1,
      tokens: 820,
      estimated: 700,
      requests: 2,
    });
  });

  it('counts articles copied without a request', async () => {
    const { usage, sqlite } = await setup();
    await usage.addArticles({ day: '2026-11-28', providerId: 'compatible', articles: 4 });
    await usage.addArticles({ day: '2026-11-28', providerId: 'compatible', articles: 1 });
    expect(await usage.dayUsage('2026-11-28')).toEqual({ ...ZERO, articles: 5 });
    expect(rows(sqlite)).toEqual([
      expect.objectContaining({ provider_id: 'compatible', requests: 0, articles: 5 }),
    ]);
  });

  it('sums a day and a month over every provider, and keeps other days and months out', async () => {
    const { usage } = await setup();
    const spend = async (day: string, providerId: string, input: number, articles: number) => {
      await usage.reserve({ day, providerId, tokens: 1000, dailyCap: NO_CAP });
      await usage.settle(
        { day, providerId, reserved: 1000, articles },
        { kind: 'actual', input, output: 10 },
      );
    };
    await spend('2026-10-31', 'anthropic', 1, 1);
    await spend('2026-11-01', 'anthropic', 100, 2);
    await spend('2026-11-28', 'anthropic', 200, 3);
    await spend('2026-11-28', 'openai', 300, 4);
    await spend('2026-11-30', 'compatible', 400, 5);
    await spend('2026-12-01', 'openai', 9, 9);
    expect(await usage.dayUsage('2026-11-28')).toEqual({
      articles: 7,
      tokens: 520,
      estimated: 0,
      requests: 2,
    });
    expect(await usage.monthUsage('2026-11')).toEqual({
      articles: 14,
      tokens: 1040,
      estimated: 0,
      requests: 4,
    });
    expect(await usage.monthUsage('2026-10')).toEqual({
      articles: 1,
      tokens: 11,
      estimated: 0,
      requests: 1,
    });
    expect(await usage.monthUsage('2026-12')).toEqual({
      articles: 9,
      tokens: 19,
      estimated: 0,
      requests: 1,
    });
  });

  it('gives 0 for a day or month with no rows, as integers under unique aliases', async () => {
    const { usage, queries } = await setup();
    expect(await usage.dayUsage('2026-11-28')).toEqual(ZERO);
    expect(await usage.monthUsage('2026-11')).toEqual(ZERO);
    await usage.reserve({ day: '2026-11-28', providerId: 'openai', tokens: 5, dailyCap: NO_CAP });
    expect(await usage.dayUsage('2026-11-27')).toEqual(ZERO);
    expect(await usage.monthUsage('2026-12')).toEqual(ZERO);
    const select = queries.at(-1)?.query ?? '';
    for (const alias of ['usage_articles', 'usage_tokens', 'usage_estimated', 'usage_requests']) {
      expect(select).toContain(`"${alias}"`);
    }
  });

  it('settles on the booking day after local midnight', async () => {
    const { usage } = await setup();
    const booked = new Date(2026, 10, 28, 23, 59, 59).getTime();
    const day = localDay(booked);
    await usage.reserve({ day, providerId: 'openai', tokens: 900, dailyCap: NO_CAP });
    // The reply arrives on the next day; the settlement still goes to the booking's day.
    await usage.settle(
      { day, providerId: 'openai', reserved: 900, articles: 2 },
      { kind: 'actual', input: 150, output: 40 },
    );
    expect(await usage.dayUsage('2026-11-28')).toEqual({
      articles: 2,
      tokens: 190,
      estimated: 0,
      requests: 1,
    });
    expect(await usage.dayUsage('2026-11-29')).toEqual(ZERO);
  });

  it('has rows once anything was booked or counted', async () => {
    const { usage } = await setup();
    expect(await usage.hasRows()).toBe(false);
    await usage.addArticles({ day: '2026-11-28', providerId: 'openai', articles: 1 });
    expect(await usage.hasRows()).toBe(true);
  });
});

describe('usage repository: the daily cap (SET-06)', () => {
  const DAY = '2026-11-28';

  it('allows a booking that brings the day exactly to the cap, and refuses one token more, writing nothing', async () => {
    const { usage, sqlite } = await setup();
    expect(
      await usage.reserve({ day: DAY, providerId: 'openai', tokens: 600, dailyCap: 1000 }),
    ).toBe(true);
    const before = rows(sqlite);
    expect(
      await usage.reserve({ day: DAY, providerId: 'openai', tokens: 401, dailyCap: 1000 }),
    ).toBe(false);
    expect(rows(sqlite)).toEqual(before);
    expect(
      await usage.reserve({ day: DAY, providerId: 'openai', tokens: 400, dailyCap: 1000 }),
    ).toBe(true);
    expect(await usage.dayUsage(DAY)).toEqual({
      articles: 0,
      tokens: 1000,
      estimated: 1000,
      requests: 2,
    });
  });

  it('allows a booking of the whole cap on an empty day, and refuses one over it', async () => {
    const { usage, sqlite } = await setup();
    expect(
      await usage.reserve({ day: DAY, providerId: 'openai', tokens: 1001, dailyCap: 1000 }),
    ).toBe(false);
    expect(rows(sqlite)).toEqual([]);
    expect(
      await usage.reserve({ day: DAY, providerId: 'openai', tokens: 1000, dailyCap: 1000 }),
    ).toBe(true);
  });

  it("sums the day's input, output and estimates over every provider, and no other day", async () => {
    const { usage } = await setup();
    await usage.reserve({ day: DAY, providerId: 'anthropic', tokens: 500, dailyCap: NO_CAP });
    await usage.settle(
      { day: DAY, providerId: 'anthropic', reserved: 500, articles: 1 },
      { kind: 'actual', input: 200, output: 100 },
    );
    // Left as an estimate.
    await usage.reserve({ day: DAY, providerId: 'openai', tokens: 400, dailyCap: NO_CAP });
    await usage.reserve({
      day: '2026-11-27',
      providerId: 'openai',
      tokens: 9000,
      dailyCap: NO_CAP,
    });
    // 300 settled + 400 reserved = 700 used.
    const reserve = (tokens: number) =>
      usage.reserve({ day: DAY, providerId: 'compatible', tokens, dailyCap: 1000 });
    expect(await reserve(301)).toBe(false);
    expect(await reserve(300)).toBe(true);
  });

  it('lets exactly one of two concurrent reservations take the last room', async () => {
    const { usage } = await setup();
    await usage.reserve({ day: DAY, providerId: 'openai', tokens: 600, dailyCap: 1000 });
    const results = await Promise.all([
      usage.reserve({ day: DAY, providerId: 'openai', tokens: 400, dailyCap: 1000 }),
      usage.reserve({ day: DAY, providerId: 'anthropic', tokens: 400, dailyCap: 1000 }),
    ]);
    expect(results.toSorted()).toEqual([false, true]);
    expect((await usage.dayUsage(DAY)).tokens).toBe(1000);
  });
});
