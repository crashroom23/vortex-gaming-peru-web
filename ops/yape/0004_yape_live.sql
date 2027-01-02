-- Create only in the dedicated VORTEX_WALLET_DB (or an isolated staging copy). Never use shared ORDERS_DB.
CREATE TABLE yape_live_intents (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL REFERENCES preview_accounts(username),
  requested_cents INTEGER NOT NULL CHECK(requested_cents BETWEEN 1000 AND 1900),
  exact_cents INTEGER NOT NULL CHECK(exact_cents BETWEEN 1001 AND 1999),
  payer_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','verified','credited','expired','review')),
  receipt_id TEXT UNIQUE REFERENCES yape_live_receipts(id),
  bank_reference_hash TEXT UNIQUE,
  credited_at INTEGER,
  CHECK((status IN ('verified','credited') AND receipt_id IS NOT NULL) OR (status NOT IN ('verified','credited') AND receipt_id IS NULL)),
  CHECK((status='credited' AND credited_at IS NOT NULL) OR (status<>'credited' AND credited_at IS NULL))
);
CREATE TABLE yape_live_receipts (
  id TEXT PRIMARY KEY,
  fingerprint TEXT NOT NULL UNIQUE,
  payer_hash TEXT NOT NULL,
  cents INTEGER NOT NULL CHECK(cents BETWEEN 1001 AND 1999),
  observed_at INTEGER NOT NULL,
  received_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX yape_live_one_pending_user ON yape_live_intents(username) WHERE status IN ('pending','verified');
CREATE UNIQUE INDEX yape_live_one_pending_amount ON yape_live_intents(exact_cents) WHERE status='pending';
CREATE INDEX yape_live_recent_amount ON yape_live_intents(exact_cents, created_at);
CREATE INDEX yape_live_history ON yape_live_intents(username, created_at);
-- Receipt reservation precedes credit. The latter transition and wallet update are atomic.
-- On balance/cap failure the reserved receipt remains verified for review.
CREATE TRIGGER yape_live_credit AFTER UPDATE OF status ON yape_live_intents
WHEN OLD.status='verified' AND NEW.status='credited'
BEGIN
  INSERT INTO preview_wallet_movements(code, username, kind, cents)
  VALUES('yape-live:'||NEW.id, NEW.username, 'credit', NEW.exact_cents);
END;
CREATE INDEX yape_live_credits_recent ON yape_live_intents(credited_at,username) WHERE status='credited';
CREATE TRIGGER yape_live_credit_limits BEFORE UPDATE OF status ON yape_live_intents
WHEN NEW.status='credited' AND OLD.status<>'credited'
BEGIN
  SELECT CASE WHEN OLD.status<>'verified' THEN RAISE(ABORT,'unverified payment') END;
  SELECT CASE WHEN NEW.bank_reference_hash IS NULL AND
    ((SELECT COALESCE(SUM(exact_cents),0) FROM yape_live_intents WHERE status='credited'
       AND username=NEW.username AND credited_at>NEW.credited_at-86400)+NEW.exact_cents>5000
     OR (SELECT COALESCE(SUM(exact_cents),0) FROM yape_live_intents WHERE status='credited'
       AND credited_at>NEW.credited_at-86400)+NEW.exact_cents>20000)
    THEN RAISE(ABORT,'automatic credit limit') END;
END;
CREATE TABLE yape_live_receiver (
  id INTEGER PRIMARY KEY CHECK(id=1),
  last_seen INTEGER NOT NULL,
  credential_hash TEXT NOT NULL CHECK(length(credential_hash)=64)
);
