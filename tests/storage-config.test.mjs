import test from 'node:test';
import assert from 'node:assert/strict';
import {connectionOptions} from '../supabase-state.mjs';

test('Supabase connection retains certificate verification when URL specifies sslmode',()=>{
  const options=connectionOptions('postgresql://user:pass@db.example.test:6543/postgres?sslmode=require');
  assert.equal(options.ssl.rejectUnauthorized,true);
  assert.equal(new URL(options.connectionString).searchParams.has('sslmode'),false);
  assert.equal(new URL(options.connectionString).hostname,'db.example.test');
});

test('Supabase connection rejects non-PostgreSQL URLs',()=>{
  assert.throws(()=>connectionOptions('https://example.test/'),/PostgreSQL URL/);
});
