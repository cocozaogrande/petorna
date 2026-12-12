import pg from 'pg';

const { Pool } = pg;

export function connectionOptions(value) {
  const url = new URL(value);
  if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error('PostgreSQL URL inválida.');
  // pg-connection-string lets sslmode and sslrootcert replace the explicit TLS
  // options below. Keep certificate verification under our control.
  for (const key of ['sslmode','sslrootcert','sslcert','sslkey']) url.searchParams.delete(key);
  const ca = process.env.SUPABASE_DB_CA?.replace(/\\n/g, '\n');
  return {connectionString:url.toString(),ssl:{rejectUnauthorized:true,...(ca?{ca}:{})}};
}

export function createSupabaseStateStore(connectionString) {
  if (!connectionString) throw new Error('SUPABASE_DB_URL is required.');

  const pool = new Pool({
    ...connectionOptions(connectionString),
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
        if (initialState == null) throw new Error('Supabase vazio. Migre e confira o estado antes de selecionar este backend.');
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
