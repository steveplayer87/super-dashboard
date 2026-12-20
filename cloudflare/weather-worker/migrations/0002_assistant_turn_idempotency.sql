ALTER TABLE messages ADD COLUMN turn_id TEXT;
ALTER TABLE assistant_items ADD COLUMN source_turn_id TEXT;
ALTER TABLE memories ADD COLUMN source_turn_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_turn_role ON messages(conversation_id, turn_id, role) WHERE turn_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_assistant_items_source_turn ON assistant_items(source_turn_id) WHERE source_turn_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_memories_source_turn ON memories(source_turn_id) WHERE source_turn_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_memories_content_unique ON memories(lower(trim(content)));
