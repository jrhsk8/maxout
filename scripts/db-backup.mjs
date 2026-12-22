/**
 * Backs up every table in the database to one gzipped file, and puts one back.
 *
 *   npm run db:backup                                      save a backup
 *   node scripts/db-backup.mjs --restore <file> --into <url>   load one
 *
 * The file holds rows only. The tables themselves come from
 * packages/data/schema.sql, so apply that to the target first.
 */
import { createReadStream, createWriteStream, mkdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { createGunzip, createGzip } from 'node:zlib';

const ROWS_AT_ONCE = 500;
const quote = (name) => `"${name.replaceAll('"', '""')}"`;

/** Reads one KEY=value from the ops env file, which can't be sourced by a shell. */
function envValue(key) {
  if (process.env[key]) return process.env[key];
  const file = join(homedir(), '.config', 'nes-tetris-trainer', 'env');
  const line = readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${key}=`));
  return line
    ?.slice(key.length + 1)
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2');
}

/** Yields the backup line by line: a header for each table, then its rows. */
export async function* dumpLines(db) {
  // One snapshot, so a game saved halfway through can't leave tables disagreeing.
  await db.query('begin transaction isolation level repeatable read read only');
  const { rows: tables } = await db.query(
    `select c.relname as name,
            json_agg(json_build_array(a.attname, format_type(a.atttypid, a.atttypmod))
                     order by a.attnum) as columns
       from pg_class c join pg_attribute a on a.attrelid = c.oid
      where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
        and a.attnum > 0 and not a.attisdropped
      group by c.relname order by c.relname`,
  );
  for (const table of tables) {
    yield JSON.stringify({ table: table.name, columns: table.columns });
    await db.query(
      `declare rows no scroll cursor for select to_jsonb(t)::text as row from public.${quote(table.name)} t`,
    );
    for (;;) {
      const { rows } = await db.query(`fetch ${ROWS_AT_ONCE} from rows`);
      if (rows.length === 0) break;
      for (const { row } of rows) yield row;
    }
    await db.query('close rows');
  }
  await db.query('commit');
}

/** Loads a backup into an empty database that already has the schema. All or nothing. */
export async function restoreLines(db, lines) {
  let table = null;
  let names = '';
  let batch = [];
  const counts = {};
  const flush = async () => {
    if (batch.length === 0) return;
    await db.query(
      `insert into public.${table} (${names})
       select ${names} from jsonb_populate_recordset(null::public.${table}, $1::jsonb)`,
      [`[${batch.join(',')}]`],
    );
    counts[table] += batch.length;
    batch = [];
  };
  const { rows: played } = await db.query('select 1 from public.attempts limit 1');
  if (played.length > 0)
    throw new Error('That database already has players in it. Use an empty one.');
  await db.query('begin');
  try {
    // Triggers and foreign keys stay quiet, so rows can arrive in any order.
    await db.query('set local session_replication_role = replica');
    for await (const line of lines) {
      if (!line.startsWith('{"table":')) {
        batch.push(line);
        if (batch.length === ROWS_AT_ONCE) await flush();
        continue;
      }
      await flush();
      const header = JSON.parse(line);
      table = quote(header.table);
      counts[table] = 0;
      names = header.columns.map(([name]) => quote(name)).join(', ');
      await db.query(`create table if not exists public.${table} ()`);
      // The live tables can have old columns that schema.sql no longer mentions.
      for (const [name, type] of header.columns) {
        await db.query(
          `alter table public.${table} add column if not exists ${quote(name)} ${type}`,
        );
      }
      // The schema puts a few starter rows in, and the backup has its own copies.
      await db.query(`delete from public.${table}`);
    }
    await flush();
    await db.query(
      `select setval('public.puzzles_number_seq', coalesce((select max(number) from public.puzzles), 1))`,
    );
    await db.query('commit');
  } catch (err) {
    await db.query('rollback');
    throw err;
  }
  return counts;
}

async function connect(connectionString) {
  const { default: pg } = await import('pg');
  const local = /@(localhost|127\.0\.0\.1)/.test(connectionString);
  const db = new pg.Client({
    connectionString,
    ssl: local ? false : { rejectUnauthorized: false },
  });
  await db.connect();
  return db;
}

async function backup() {
  const url = envValue('DATABASE_URL');
  if (!url) throw new Error('DATABASE_URL is missing from ~/.config/nes-tetris-trainer/env');
  const dir = join(homedir(), '.local', 'share', 'nes-tetris-trainer', 'backups');
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const file = join(dir, `maxout-${stamp}.jsonl.gz`);
  const db = await connect(url);
  const gzip = createGzip();
  const out = gzip.pipe(createWriteStream(file, { flags: 'wx' }));
  const written = new Promise((resolve, reject) => out.on('finish', resolve).on('error', reject));
  let tables = 0;
  let rows = 0;
  for await (const line of dumpLines(db)) {
    if (line.startsWith('{"table":')) tables++;
    else rows++;
    if (!gzip.write(`${line}\n`)) await new Promise((resolve) => gzip.once('drain', resolve));
  }
  gzip.end();
  await written;
  await db.end();
  console.log(`Saved ${rows} rows from ${tables} tables to ${file}`);
  console.log(`${(statSync(file).size / 1e6).toFixed(1)} MB`);
}

async function restore(file, url) {
  const db = await connect(url);
  const lines = createInterface({ input: createReadStream(file).pipe(createGunzip()) });
  console.log(await restoreLines(db, lines));
  await db.end();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (name) => {
    const at = process.argv.indexOf(name);
    return at === -1 ? undefined : process.argv[at + 1];
  };
  const file = arg('--restore');
  const into = arg('--into');
  // Never falls back to the live database when the target is left out.
  if (file && !into) throw new Error('Say where to restore with --into <postgres url>');
  await (file ? restore(file, into) : backup());
}
