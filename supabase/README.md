# Supabase setup for Petorna

This integration keeps Petorna's current account and session behavior. Supabase stores the server-side application state; end users keep signing up and logging in at Petorna. The database connection must stay on the server and must never be placed in browser JavaScript.

## Database setup

1. In the Supabase dashboard for the Petorna project, open **SQL Editor**.
2. Run `migrations/202612110001_petorna_app_state.sql`.
3. In **Connect**, choose the **Transaction pooler** connection string. Use the database password created with the project. Do not paste the connection string into chat or commit it.
4. In Vercel, add `SUPABASE_DB_URL` with that connection string for **Production**. Keep the existing `BLOB_READ_WRITE_TOKEN` for the first deployment so the application can copy the current private Blob state into Supabase when the new database row is empty.
5. Deploy the application. On startup it seeds the private Supabase row from the existing Blob once; later reads and writes use PostgreSQL transactions. Existing Petorna login credentials and sessions are carried over in the state.
6. Confirm production works before removing the old Blob configuration. Do not remove `SUPABASE_DB_URL` after migration: doing so switches the server back to the old Blob store.

The state table is in a custom `petorna` schema, outside the Supabase Data API's default `public` schema. RLS is enabled and `anon`/`authenticated` have no grants. The server connects through the PostgreSQL pooler as the database owner.

## Current limits

This stores the application's current state object in one JSONB row to preserve the existing server API and account behavior during migration. It does not move login to Supabase Auth or convert application records into separate Postgres tables.
