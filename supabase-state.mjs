import pg from 'pg';

const { Pool } = pg;

function normalizeConnectionString(value) {
  const match = String(value).match(/^(postgres(?:ql):\/\/[^:]+:)(.+)(@[^/]+\/.*)$/);
  if (!match) return value;
  let password = match[2];
  if (password.startsWith('[') && password.endsWith(']')) password = password.slice(1, -1);
  try { password = decodeURIComponent(password); } catch {}
  return `${match[1]}${encodeURIComponent(password)}${match[3]}`;
}

export function createSupabaseStateStore(connectionString) {
  if (!connectionString) throw new Error('SUPABASE_DB_URL is required.');

  const pool = new Pool({
    connectionString: normalizeConnectionString(connectionString),
    ssl: { rejectUnauthorized: true },
    max: 1,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 10_000,
    keepAlive: true,
  });

  async function initialize(initialState) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query(
        'SELECT data FROM petorna.app_state WHERE id = 1 FOR UPDATE',
      );
      if (!current.rows.length) {
        throw new Error('Petorna Supabase migration is missing: petorna.app_state was not found.');
      }
      if (current.rows[0].data == null) {
        await client.query(
          'UPDATE petorna.app_state SET data = $1::jsonb, updated_at = now() WHERE id = 1',
          [JSON.stringify(initialState)],
        );
        await client.query('COMMIT');
        return structuredClone(initialState);
      }
      await client.query('COMMIT');
      return current.rows[0].data;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  async function read() {
    const { rows } = await pool.query('SELECT data FROM petorna.app_state WHERE id = 1');
    if (!rows.length || rows[0].data == null) {
      throw new Error('Petorna Supabase state is not initialized.');
    }
    return rows[0].data;
  }

  async function mutate(mutator) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const current = await client.query(
        'SELECT data FROM petorna.app_state WHERE id = 1 FOR UPDATE',
      );
      if (!current.rows.length || current.rows[0].data == null) {
        throw new Error('Petorna Supabase state is not initialized.');
      }
      const state = structuredClone(current.rows[0].data);
      const result = await mutator(state);
      await client.query(
        'UPDATE petorna.app_state SET data = $1::jsonb, updated_at = now() WHERE id = 1',
        [JSON.stringify(state)],
      );
      await client.query('COMMIT');
      return { state, result };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  return { initialize, read, mutate, end: () => pool.end() };
}
