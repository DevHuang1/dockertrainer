import pg from 'pg';

const { Pool } = pg;

export const databaseUrl = process.env.DATABASE_URL || 'postgres://stacklab:stacklab@127.0.0.1:5432/stacklab';

export const pool = new Pool({
  connectionString: databaseUrl,
  max: 5,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

pool.on('error', error => console.error('PostgreSQL pool error:', error.message));

const schema = `
  create table if not exists profiles (
    id uuid primary key,
    created_at timestamptz not null default now()
  );

  create table if not exists learner_state (
    profile_id uuid primary key references profiles(id) on delete cascade,
    completed jsonb not null default '[]'::jsonb,
    appearance jsonb not null default '{}'::jsonb,
    activity jsonb not null default '[]'::jsonb,
    memorized jsonb not null default '[]'::jsonb,
    records jsonb not null default '{}'::jsonb,
    reviews jsonb not null default '{}'::jsonb,
    updated_at timestamptz not null default now()
  );

  create table if not exists lab_workspaces (
    profile_id uuid not null references profiles(id) on delete cascade,
    lab_id text not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    primary key (profile_id, lab_id)
  );

  create table if not exists lab_files (
    profile_id uuid not null,
    lab_id text not null,
    path text not null,
    kind text not null check (kind in ('file', 'dir', 'symlink')),
    content bytea,
    mode integer,
    link_target text,
    updated_at timestamptz not null default now(),
    primary key (profile_id, lab_id, path),
    foreign key (profile_id, lab_id) references lab_workspaces(profile_id, lab_id) on delete cascade
  );
`;

export async function initDb() {
  await pool.query(schema);
  await pool.query(`alter table learner_state add column if not exists records jsonb not null default '{}'::jsonb`);
  await pool.query(`alter table learner_state add column if not exists reviews jsonb not null default '{}'::jsonb`);
}

export async function ensureProfile(id) {
  await pool.query('insert into profiles (id) values ($1) on conflict (id) do nothing', [id]);
}

export async function getLearnerState(profileId) {
  const { rows } = await pool.query(
    'select completed, appearance, activity, memorized, records, reviews from learner_state where profile_id = $1',
    [profileId],
  );
  return rows[0] || { completed: [], appearance: {}, activity: [], memorized: [], records: {}, reviews: {} };
}

export async function saveLearnerState(profileId, state) {
  await pool.query(
    `insert into learner_state (profile_id, completed, appearance, activity, memorized, records, reviews, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, now())
     on conflict (profile_id) do update set
       completed = excluded.completed,
       appearance = excluded.appearance,
       activity = excluded.activity,
       memorized = excluded.memorized,
       records = excluded.records,
       reviews = excluded.reviews,
       updated_at = now()`,
    [profileId, JSON.stringify(state.completed), JSON.stringify(state.appearance), JSON.stringify(state.activity), JSON.stringify(state.memorized), JSON.stringify(state.records), JSON.stringify(state.reviews)],
  );
}

export async function workspaceInitialized(profileId, labId) {
  const { rowCount } = await pool.query(
    'select 1 from lab_workspaces where profile_id = $1 and lab_id = $2',
    [profileId, labId],
  );
  return rowCount > 0;
}

export async function loadWorkspaceFiles(profileId, labId) {
  const { rows } = await pool.query(
    'select path, kind, content, mode, link_target from lab_files where profile_id = $1 and lab_id = $2 order by path',
    [profileId, labId],
  );
  return rows;
}

export async function replaceWorkspaceFiles(profileId, labId, entries) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query(
      `insert into lab_workspaces (profile_id, lab_id, updated_at)
       values ($1, $2, now())
       on conflict (profile_id, lab_id) do update set updated_at = now()`,
      [profileId, labId],
    );
    await client.query('delete from lab_files where profile_id = $1 and lab_id = $2', [profileId, labId]);
    for (const entry of entries) {
      await client.query(
        `insert into lab_files (profile_id, lab_id, path, kind, content, mode, link_target)
         values ($1, $2, $3, $4, $5, $6, $7)`,
        [profileId, labId, entry.path, entry.kind, entry.content ?? null, entry.mode ?? null, entry.linkTarget ?? null],
      );
    }
    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function deleteWorkspace(profileId, labId) {
  await pool.query('delete from lab_workspaces where profile_id = $1 and lab_id = $2', [profileId, labId]);
}
