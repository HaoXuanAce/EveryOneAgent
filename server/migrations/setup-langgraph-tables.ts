import { PostgresSaver } from '@langchain/langgraph-checkpoint-postgres'
import pg from 'pg'
import 'dotenv/config'

const APP_TABLES_SQL = `
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  tenant_id TEXT NOT NULL DEFAULT 'default',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id ON refresh_tokens(user_id);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  model_id TEXT NOT NULL DEFAULT 'gpt-4o',
  pinned BOOLEAN NOT NULL DEFAULT FALSE,
  graph_version TEXT NOT NULL DEFAULT 'v1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conversations_user_updated
  ON conversations(user_id, pinned DESC, updated_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  reasoning TEXT,
  reasoning_duration_ms INTEGER,
  attachments JSONB,
  model_id TEXT,
  feedback TEXT CHECK (feedback IN ('up', 'down')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON messages(conversation_id, created_at ASC);
`

async function runMigrations(): Promise<void> {
  const connectionString
    = process.env.DATABASE_URL
      ?? 'postgresql://postgres:postgres@localhost:5432/everyone_agent'
  const checkpointSchema = process.env.PG_CHECKPOINT_SCHEMA ?? 'public'

  const pool = new pg.Pool({ connectionString })
  try {
    process.stdout.write('[Migration] Setting up application tables...\n')
    await pool.query(APP_TABLES_SQL)

    process.stdout.write(
      `[Migration] Setting up LangGraph PostgresSaver tables (schema=${checkpointSchema})...\n`,
    )
    const checkpointer = new PostgresSaver(pool, undefined, {
      schema: checkpointSchema,
    })
    await checkpointer.setup()

    process.stdout.write('[Migration] All tables initialized successfully.\n')
  }
  finally {
    await pool.end()
  }
}

runMigrations().catch((err) => {
  console.error('[Migration] Failed:', err)
  process.exit(1)
})
