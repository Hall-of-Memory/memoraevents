-- Add the second notification kind without modifying deployed migrations.
CREATE TABLE inquiry_notifications_v4 (
  id TEXT PRIMARY KEY,
  inquiry_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('owner-new-inquiry', 'customer-received')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  message_id TEXT,
  last_error TEXT,
  UNIQUE (inquiry_id, kind),
  FOREIGN KEY (inquiry_id) REFERENCES inquiries (id) ON DELETE RESTRICT ON UPDATE NO ACTION
);
INSERT INTO inquiry_notifications_v4 (id,inquiry_id,kind,status,attempts,created_at,updated_at,message_id,last_error)
SELECT id,inquiry_id,kind,status,attempts,created_at,updated_at,message_id,last_error FROM inquiry_notifications;
DROP TABLE inquiry_notifications;
ALTER TABLE inquiry_notifications_v4 RENAME TO inquiry_notifications;
CREATE INDEX inquiry_notifications_status_idx ON inquiry_notifications (status, updated_at);
