-- SOLO base D1 de pruebas aislada. Nunca aplicar a la base de producción.
CREATE TABLE yape_pilot_intents (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL REFERENCES preview_accounts(username),
  requested_cents INTEGER NOT NULL CHECK(requested_cents BETWEEN 100 AND 49900),
  exact_cents INTEGER NOT NULL CHECK(exact_cents BETWEEN 101 AND 49999),
  payer_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','credited','expired','review')),
  receipt_id TEXT UNIQUE REFERENCES yape_pilot_receipts(id),
  CHECK((status = 'credited' AND receipt_id IS NOT NULL) OR (status <> 'credited' AND receipt_id IS NULL))
);
CREATE TABLE yape_pilot_receipts (
  id TEXT PRIMARY KEY,
  fingerprint TEXT NOT NULL UNIQUE,
  payer_hash TEXT NOT NULL,
  cents INTEGER NOT NULL CHECK(cents BETWEEN 101 AND 49999),
  observed_at INTEGER NOT NULL,
  received_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX yape_pilot_one_pending_user ON yape_pilot_intents(username) WHERE status='pending';
CREATE UNIQUE INDEX yape_pilot_one_pending_amount ON yape_pilot_intents(exact_cents) WHERE status='pending';
CREATE INDEX yape_pilot_recent_amount ON yape_pilot_intents(exact_cents, created_at);
CREATE INDEX yape_pilot_history ON yape_pilot_intents(username, created_at);
-- A credit and the unique receipt reservation are a single SQLite statement/transaction.
-- Existing wallet trigger applies the balance change; a constraint failure rolls back both.
CREATE TRIGGER yape_pilot_credit AFTER UPDATE OF status ON yape_pilot_intents
WHEN OLD.status='pending' AND NEW.status='credited'
BEGIN
  INSERT INTO preview_wallet_movements(code, username, kind, cents)
  VALUES(NEW.id, NEW.username, 'credit', NEW.exact_cents);
END;
