import { describe, expect, it } from 'vitest';
import { migrate, migrations } from '../../src/data/migrate';
import { createTestDatabase } from './testDatabase';

function tables(sqlite: ReturnType<typeof createTestDatabase>['sqlite']): string[] {
  return (
    sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as {
      name: string;
    }[]
  ).map((row) => row.name);
}

describe('migration runner', () => {
  it('loads the drizzle-kit migrations in journal order', () => {
    expect(migrations.map((migration) => migration.version)).toEqual(migrations.map((_, i) => i));
    expect(migrations[0].statements.length).toBeGreaterThan(0);
  });

  it('creates the schema on a fresh database', async () => {
    const { db, sqlite } = createTestDatabase();
    await migrate(db);
    expect(tables(sqlite)).toEqual([
      'analysis_state',
      'article_classification',
      'article_content',
      'article_override',
      'articles',
      'criteria',
      'criterion_matches',
      'feeds',
      'image_cache',
      'schema_migrations',
      'usage_ledger',
    ]);
  });

  it('adds the read-state columns to articles', async () => {
    const { db, sqlite } = createTestDatabase();
    await migrate(db);
    const columns = sqlite
      .prepare('SELECT name, "notnull", dflt_value FROM pragma_table_info(\'articles\')')
      .all();
    expect(columns).toEqual(
      expect.arrayContaining([
        { name: 'is_read', notnull: 1, dflt_value: 'false' },
        { name: 'read_at', notnull: 0, dflt_value: null },
      ]),
    );
  });

  it('adds the saved-state columns to articles', async () => {
    const { db, sqlite } = createTestDatabase();
    await migrate(db);
    const columns = sqlite
      .prepare('SELECT name, "notnull", dflt_value FROM pragma_table_info(\'articles\')')
      .all();
    expect(columns).toEqual(
      expect.arrayContaining([
        { name: 'is_starred', notnull: 1, dflt_value: 'false' },
        { name: 'starred_at', notnull: 0, dflt_value: null },
      ]),
    );
  });

  it('adds the partial sort index over saved articles', async () => {
    const { db, sqlite } = createTestDatabase();
    await migrate(db);
    const index = sqlite
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?")
      .get('idx_articles_starred_sort_key') as { sql: string } | undefined;
    expect(index?.sql).toContain('is_starred');
    expect(index?.sql).toContain('= 1');
  });

  it('lists the saved-state migrations in the journal', () => {
    expect(migrations.map((migration) => migration.tag)).toEqual(
      expect.arrayContaining(['0004_saved', '0005_saved_sort_key']),
    );
  });

  it('adds the nullable health columns to feeds', async () => {
    const { db, sqlite } = createTestDatabase();
    await migrate(db);
    const columns = sqlite
      .prepare('SELECT name, type, "notnull", dflt_value FROM pragma_table_info(\'feeds\')')
      .all();
    expect(columns).toEqual(
      expect.arrayContaining([
        { name: 'last_fetched_at', type: 'INTEGER', notnull: 0, dflt_value: null },
        { name: 'last_error', type: 'TEXT', notnull: 0, dflt_value: null },
        { name: 'last_error_status', type: 'INTEGER', notnull: 0, dflt_value: null },
        { name: 'last_new_article_at', type: 'INTEGER', notnull: 0, dflt_value: null },
      ]),
    );
    expect(migrations.map((migration) => migration.tag)).toContain('0006_feed_health');
  });

  it('adds the per-feed sort index, led by feed_id', async () => {
    const { db, sqlite } = createTestDatabase();
    await migrate(db);
    const columns = sqlite
      .prepare('SELECT seqno, name FROM pragma_index_xinfo(?) WHERE key = 1 ORDER BY seqno')
      .all('idx_articles_feed_sort_key') as { seqno: number; name: string | null }[];
    // The middle column is the COALESCE expression, which has no name.
    expect(columns.map((column) => column.name)).toEqual(['feed_id', null, 'id']);
    const index = sqlite
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?")
      .get('idx_articles_feed_sort_key') as { sql: string } | undefined;
    expect(index?.sql).toContain('COALESCE(`published_at`, `fetched_at`)');
    expect(migrations.map((migration) => migration.tag)).toContain('0007_feed_sort_key');
  });

  it('adds the nullable feed settings columns to feeds, without rebuilding a table', async () => {
    const { db, sqlite } = createTestDatabase();
    await migrate(db);
    const columns = sqlite
      .prepare('SELECT name, type, "notnull", dflt_value FROM pragma_table_info(\'feeds\')')
      .all();
    expect(columns).toEqual(
      expect.arrayContaining([
        { name: 'custom_title', type: 'TEXT', notnull: 0, dflt_value: null },
        { name: 'removed_at', type: 'INTEGER', notnull: 0, dflt_value: null },
      ]),
    );
    const migration = migrations.find((candidate) => candidate.tag === '0008_feed_settings');
    expect(migration?.statements).toEqual([
      'ALTER TABLE `feeds` ADD `custom_title` text;',
      'ALTER TABLE `feeds` ADD `removed_at` integer;',
    ]);
  });

  it('adds the nullable extracted_at column to article_content, without rebuilding a table', async () => {
    const { db, sqlite } = createTestDatabase();
    await migrate(db);
    const columns = sqlite
      .prepare(
        'SELECT name, type, "notnull", dflt_value FROM pragma_table_info(\'article_content\')',
      )
      .all();
    expect(columns).toEqual(
      expect.arrayContaining([
        { name: 'extracted_at', type: 'INTEGER', notnull: 0, dflt_value: null },
      ]),
    );
    const migration = migrations.find((candidate) => candidate.tag === '0009_extracted_at');
    expect(migration?.statements).toEqual([
      'ALTER TABLE `article_content` ADD `extracted_at` integer;',
    ]);
  });

  it('adds full_article to feeds, off by default, without rebuilding a table', async () => {
    const { db, sqlite } = createTestDatabase();
    await migrate(db);
    const columns = sqlite
      .prepare('SELECT name, type, "notnull", dflt_value FROM pragma_table_info(\'feeds\')')
      .all();
    expect(columns).toEqual(
      expect.arrayContaining([
        { name: 'full_article', type: 'INTEGER', notnull: 1, dflt_value: 'false' },
      ]),
    );
    sqlite
      .prepare("INSERT INTO feeds (url, url_key, title, created_at) VALUES ('u', 'k', 't', 0)")
      .run();
    expect(sqlite.prepare('SELECT full_article FROM feeds').get()).toEqual({ full_article: 0 });
    const migration = migrations.find((candidate) => candidate.tag === '0010_full_article');
    expect(migration?.statements).toEqual([
      'ALTER TABLE `feeds` ADD `full_article` integer DEFAULT false NOT NULL;',
    ]);
  });

  it('adds the image cache with its LRU index, after full_article and without a DROP', async () => {
    const { db, sqlite } = createTestDatabase();
    await migrate(db);
    const columns = sqlite
      .prepare(
        'SELECT name, type, "notnull", dflt_value, pk FROM pragma_table_info(\'image_cache\')',
      )
      .all();
    expect(columns).toEqual([
      { name: 'url', type: 'TEXT', notnull: 1, dflt_value: null, pk: 1 },
      { name: 'kind', type: 'TEXT', notnull: 1, dflt_value: null, pk: 2 },
      { name: 'data_uri', type: 'TEXT', notnull: 0, dflt_value: null, pk: 0 },
      { name: 'bytes', type: 'INTEGER', notnull: 1, dflt_value: '0', pk: 0 },
      { name: 'status', type: 'TEXT', notnull: 1, dflt_value: null, pk: 0 },
      { name: 'fetched_at', type: 'INTEGER', notnull: 1, dflt_value: null, pk: 0 },
      { name: 'last_used_at', type: 'INTEGER', notnull: 1, dflt_value: null, pk: 0 },
    ]);
    const index = sqlite
      .prepare('SELECT name FROM pragma_index_info(?)')
      .all('idx_image_cache_last_used') as { name: string }[];
    expect(index.map((column) => column.name)).toEqual(['last_used_at']);
    const tags = migrations.map((migration) => migration.tag);
    expect(tags.indexOf('0011_images')).toBe(tags.indexOf('0010_full_article') + 1);
    const migration = migrations.find((candidate) => candidate.tag === '0011_images');
    expect(migration?.statements.join('\n')).not.toMatch(/DROP TABLE/i);
  });

  it('adds the nullable image_url to articles after the image cache, without rebuilding a table', async () => {
    const { db, sqlite } = createTestDatabase();
    await migrate(db);
    const columns = sqlite
      .prepare('SELECT name, type, "notnull", dflt_value FROM pragma_table_info(\'articles\')')
      .all();
    expect(columns).toEqual(
      expect.arrayContaining([{ name: 'image_url', type: 'TEXT', notnull: 0, dflt_value: null }]),
    );
    const tags = migrations.map((migration) => migration.tag);
    expect(tags.indexOf('0012_article_image')).toBe(tags.indexOf('0011_images') + 1);
    const migration = migrations.find((candidate) => candidate.tag === '0012_article_image');
    expect(migration?.statements).toEqual(['ALTER TABLE `articles` ADD `image_url` text;']);
  });

  it('adds the language and source-country columns with ALTER TABLE ADD only', async () => {
    const { db, sqlite } = createTestDatabase();
    await migrate(db);
    const columns = (table: string) =>
      sqlite
        .prepare('SELECT name, type, "notnull", dflt_value FROM pragma_table_info(?)')
        .all(table);
    expect(columns('feeds')).toEqual(
      expect.arrayContaining([
        { name: 'language', type: 'TEXT', notnull: 0, dflt_value: null },
        { name: 'source_country', type: 'TEXT', notnull: 0, dflt_value: null },
        { name: 'source_country_chosen', type: 'INTEGER', notnull: 1, dflt_value: 'false' },
      ]),
    );
    expect(columns('article_classification')).toEqual(
      expect.arrayContaining([
        { name: 'source_country', type: 'TEXT', notnull: 0, dflt_value: null },
      ]),
    );
    const tags = migrations.map((migration) => migration.tag);
    expect(tags.indexOf('0013_source_country')).toBe(tags.indexOf('0012_article_image') + 1);
    const migration = migrations.find((candidate) => candidate.tag === '0013_source_country');
    expect(migration?.statements).toEqual([
      'ALTER TABLE `article_classification` ADD `source_country` text;',
      'ALTER TABLE `feeds` ADD `language` text;',
      'ALTER TABLE `feeds` ADD `source_country` text;',
      'ALTER TABLE `feeds` ADD `source_country_chosen` integer DEFAULT false NOT NULL;',
    ]);
  });

  it('keeps the rows of a database at 0012 when 0013 applies', async () => {
    const { db, sqlite } = createTestDatabase();
    const upTo12 = migrations.filter((migration) => migration.version <= 12);
    for (const statement of upTo12.flatMap((migration) => migration.statements)) {
      sqlite.exec(statement);
    }
    sqlite.exec(
      'CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, tag TEXT NOT NULL, applied_at INTEGER NOT NULL)',
    );
    for (const { version, tag } of upTo12) {
      sqlite.prepare('INSERT INTO schema_migrations VALUES (?, ?, 0)').run(version, tag);
    }
    sqlite
      .prepare(
        "INSERT INTO feeds (id, url, url_key, title, created_at) VALUES (1, 'u', 'k', 't', 0)",
      )
      .run();
    sqlite
      .prepare(
        "INSERT INTO articles (id, feed_id, identity_key, title, fetched_at) VALUES (1, 1, 'i', 'a', 0)",
      )
      .run();
    sqlite
      .prepare(
        "INSERT INTO article_classification (article_id, category_key, provider_id, model_id, prompt_version, taxonomy_version, analyzed_at) VALUES (1, 'sport', 'p', 'm', 1, 1, 0)",
      )
      .run();
    await migrate(db);
    expect(
      sqlite.prepare('SELECT language, source_country, source_country_chosen FROM feeds').get(),
    ).toEqual({ language: null, source_country: null, source_country_chosen: 0 });
    expect(
      sqlite.prepare('SELECT category_key, source_country FROM article_classification').get(),
    ).toEqual({ category_key: 'sport', source_country: null });
  });

  it('adds the plain link index to articles in its own migration', async () => {
    const { db, sqlite } = createTestDatabase();
    await migrate(db);
    const index = sqlite
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'index' AND name = ?")
      .get('idx_articles_link') as { sql: string } | undefined;
    expect(index?.sql).toBe('CREATE INDEX `idx_articles_link` ON `articles` (`link`)');
    const tags = migrations.map((migration) => migration.tag);
    expect(tags.indexOf('0014_articles_link')).toBe(tags.indexOf('0013_source_country') + 1);
    const migration = migrations.find((candidate) => candidate.tag === '0014_articles_link');
    expect(migration?.statements).toEqual([
      'CREATE INDEX `idx_articles_link` ON `articles` (`link`);',
    ]);
  });

  it('adds the usage ledger in its own migration, one CREATE TABLE and no DROP', async () => {
    const { db, sqlite } = createTestDatabase();
    await migrate(db);
    const columns = sqlite
      .prepare(
        'SELECT name, type, "notnull", dflt_value, pk FROM pragma_table_info(\'usage_ledger\')',
      )
      .all();
    expect(columns).toEqual([
      { name: 'day', type: 'TEXT', notnull: 1, dflt_value: null, pk: 1 },
      { name: 'provider_id', type: 'TEXT', notnull: 1, dflt_value: null, pk: 2 },
      { name: 'input_tokens', type: 'INTEGER', notnull: 1, dflt_value: '0', pk: 0 },
      { name: 'output_tokens', type: 'INTEGER', notnull: 1, dflt_value: '0', pk: 0 },
      { name: 'reserved_tokens', type: 'INTEGER', notnull: 1, dflt_value: '0', pk: 0 },
      { name: 'requests', type: 'INTEGER', notnull: 1, dflt_value: '0', pk: 0 },
      { name: 'articles', type: 'INTEGER', notnull: 1, dflt_value: '0', pk: 0 },
    ]);
    const tags = migrations.map((migration) => migration.tag);
    expect(tags.indexOf('0015_usage_ledger')).toBe(tags.indexOf('0014_articles_link') + 1);
    const migration = migrations.find((candidate) => candidate.tag === '0015_usage_ledger');
    expect(migration?.statements).toEqual([
      [
        'CREATE TABLE `usage_ledger` (',
        '\t`day` text NOT NULL,',
        '\t`provider_id` text NOT NULL,',
        '\t`input_tokens` integer DEFAULT 0 NOT NULL,',
        '\t`output_tokens` integer DEFAULT 0 NOT NULL,',
        '\t`reserved_tokens` integer DEFAULT 0 NOT NULL,',
        '\t`requests` integer DEFAULT 0 NOT NULL,',
        '\t`articles` integer DEFAULT 0 NOT NULL,',
        '\tPRIMARY KEY(`day`, `provider_id`)',
        ');',
      ].join('\n'),
    ]);
    expect(migration?.statements.join('\n')).not.toMatch(/DROP/i);
  });

  it('keeps the rows of a database at 0014 when 0015 applies', async () => {
    const { db, sqlite } = createTestDatabase();
    const upTo14 = migrations.filter((migration) => migration.version <= 14);
    for (const statement of upTo14.flatMap((migration) => migration.statements)) {
      sqlite.exec(statement);
    }
    sqlite.exec(
      'CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, tag TEXT NOT NULL, applied_at INTEGER NOT NULL)',
    );
    for (const { version, tag } of upTo14) {
      sqlite.prepare('INSERT INTO schema_migrations VALUES (?, ?, 0)').run(version, tag);
    }
    sqlite
      .prepare(
        "INSERT INTO feeds (id, url, url_key, title, created_at, source_country) VALUES (1, 'u', 'k', 't', 0, 'IT')",
      )
      .run();
    sqlite
      .prepare(
        "INSERT INTO articles (id, feed_id, identity_key, title, link, fetched_at) VALUES (1, 1, 'i', 'a', 'https://example.com/a', 0)",
      )
      .run();
    sqlite
      .prepare(
        "INSERT INTO article_classification (article_id, category_key, provider_id, model_id, prompt_version, taxonomy_version, analyzed_at, source_country) VALUES (1, 'sport', 'p', 'm', 1, 1, 0, 'IT')",
      )
      .run();
    sqlite.prepare('INSERT INTO analysis_state (article_id, attempts) VALUES (1, 2)').run();
    await migrate(db);
    expect(sqlite.prepare('SELECT source_country FROM feeds').get()).toEqual({
      source_country: 'IT',
    });
    expect(sqlite.prepare('SELECT link FROM articles').get()).toEqual({
      link: 'https://example.com/a',
    });
    expect(
      sqlite.prepare('SELECT category_key, source_country FROM article_classification').get(),
    ).toEqual({ category_key: 'sport', source_country: 'IT' });
    expect(sqlite.prepare('SELECT attempts FROM analysis_state').get()).toEqual({ attempts: 2 });
    expect(sqlite.prepare('SELECT count(*) AS n FROM usage_ledger').get()).toEqual({ n: 0 });
  });

  it('is a no-op when run twice', async () => {
    const { db, sqlite } = createTestDatabase();
    await migrate(db);
    await migrate(db);
    expect(sqlite.prepare('SELECT version, tag FROM schema_migrations').all()).toEqual(
      migrations.map(({ version, tag }) => ({ version, tag })),
    );
  });
});
