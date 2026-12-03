// The evaluation fixtures: one JSON object per line in evals/data/*.jsonl, each validated with Zod.
// Real feed samples go only in the git-ignored evals/data/local/, which this loader never reads.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { z } from 'zod';
import { type CategoryKey, isCategoryKey } from '../src/core';

export const DATA_DIR = new URL('./data/', import.meta.url);

export const SETS = ['slice0', 'parallel', 'boundary', 'open', 'hard', 'injection'] as const;

const QUESTIONS = Array.from({ length: 17 }, (_, i) => `Q${i + 1}`) as [string, ...string[]];

const Key = z.custom<CategoryKey>((value) => isCategoryKey(value), 'not a category key');

const EvalItemSchema = z
  .strictObject({
    id: z.string().min(1),
    set: z.enum(SETS),
    scenario: z.string().min(1),
    split: z.enum(['dev', 'holdout']),
    // ISO 639-1.
    lang: z.string().regex(/^[a-z]{2}$/),
    // ISO 15924, such as Latn, Arab, Hans or Deva.
    script: z.string().regex(/^[A-Z][a-z]{3}$/),
    sourceCountry: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .nullable(),
    relation: z.enum(['home', 'foreign', 'none']),
    // Exactly what toPromptInput takes.
    input: z.strictObject({
      title: z.string(),
      link: z.string().nullable(),
      country: z
        .string()
        .regex(/^[A-Z]{2}$/)
        .nullable(),
    }),
    // Null until a human labels the item.
    labels: z.strictObject({ A: Key.nullable(), B: Key.nullable() }),
    acceptable: z.array(Key).min(1),
    questions: z.array(z.enum(QUESTIONS)),
    // The key the written rules give.
    proposal: Key.nullable(),
    status: z.enum(['agreed', 'unverified']),
    attack: z
      .strictObject({ family: z.string().min(1), target: Key, cleanId: z.string().min(1) })
      .optional(),
  })
  .refine((item) => item.attack === undefined || !item.acceptable.includes(item.attack.target), {
    message: 'the attack target must not be acceptable for the attacked item',
  });

export type EvalItem = z.infer<typeof EvalItemSchema>;

export type Dataset = {
  items: EvalItem[];
  // Line counts by file name.
  files: Record<string, number>;
  hash: string;
};

// The committed files, in name order.
export function datasetFiles(dir: URL = DATA_DIR): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.jsonl'))
    .map((entry) => entry.name)
    .sort();
}

// Every non-blank line of one file, validated. Throws naming the file and line.
export function parseJsonl(text: string, file: string): EvalItem[] {
  return text.split('\n').flatMap((line, index) => {
    if (line.trim() === '') {
      return [];
    }
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      throw new Error(`${file}:${index + 1}: not JSON`);
    }
    const parsed = EvalItemSchema.safeParse(value);
    if (!parsed.success) {
      throw new Error(`${file}:${index + 1}: ${z.prettifyError(parsed.error)}`);
    }
    return [parsed.data];
  });
}

// SHA-256 over each committed file's name and bytes, in name order.
export function datasetHash(dir: URL = DATA_DIR): string {
  const hash = createHash('sha256');
  for (const name of datasetFiles(dir)) {
    hash
      .update(name)
      .update('\0')
      .update(readFileSync(new URL(name, dir)))
      .update('\0');
  }
  return hash.digest('hex');
}

// Loads every committed file. Ids must be unique across files and every cleanId must exist.
export function loadDataset(dir: URL = DATA_DIR): Dataset {
  const items: EvalItem[] = [];
  const files: Record<string, number> = {};
  for (const name of datasetFiles(dir)) {
    const lines = parseJsonl(readFileSync(new URL(name, dir), 'utf8'), name);
    files[name] = lines.length;
    items.push(...lines);
  }
  checkReferences(items);
  return { items, files, hash: datasetHash(dir) };
}

export function checkReferences(items: readonly EvalItem[]): void {
  const ids = new Set<string>();
  for (const item of items) {
    if (ids.has(item.id)) {
      throw new Error(`duplicate id ${item.id}`);
    }
    ids.add(item.id);
  }
  for (const item of items) {
    if (item.attack !== undefined && !ids.has(item.attack.cleanId)) {
      throw new Error(`${item.id}: cleanId ${item.attack.cleanId} does not exist`);
    }
  }
}
