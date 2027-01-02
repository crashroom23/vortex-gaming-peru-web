-- CANDIDATE ONLY: apply in an isolated copy of VORTEX_WALLET_DB after 0004.
-- NO public route or financial rail uses these tables yet.
CREATE TABLE guest_checkout_orders (
  id TEXT PRIMARY KEY,
  access_hash TEXT NOT NULL UNIQUE CHECK(length(access_hash)=64),
  proof_hash TEXT NOT NULL UNIQUE CHECK(length(proof_hash)=64),
  uid TEXT NOT NULL CHECK(length(uid) BETWEEN 8 AND 12 AND uid NOT GLOB '*[^0-9]*'),
  product_id INTEGER NOT NULL CHECK(product_id IN (100,310,520,1060,2180,5600)),
  provider_product_id INTEGER NOT NULL CHECK(provider_product_id=CASE product_id WHEN 100 THEN 5 WHEN 310 THEN 6 WHEN 520 THEN 7 WHEN 1060 THEN 8 WHEN 2180 THEN 9 WHEN 5600 THEN 10 END),
  base_cents INTEGER NOT NULL CHECK(base_cents BETWEEN 1 AND 9999999),
  exact_cents INTEGER NOT NULL CHECK(exact_cents-base_cents BETWEEN 1 AND 10),
  payer_hash TEXT NOT NULL CHECK(length(payer_hash)=64),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK(expires_at>created_at),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','matched','approved','dispatching','delivery_unknown','delivered','expired','review')),
  receipt_id TEXT UNIQUE REFERENCES guest_checkout_receipts(id),
  bank_reference_hash TEXT UNIQUE CHECK(bank_reference_hash IS NULL OR length(bank_reference_hash)=64),
  provider_order_id TEXT UNIQUE,
  CHECK((status IN ('matched','approved','dispatching','delivery_unknown','delivered'))=(receipt_id IS NOT NULL)),
  CHECK((status IN ('approved','dispatching','delivery_unknown','delivered'))=(bank_reference_hash IS NOT NULL)),
  CHECK((status='delivered')=(provider_order_id IS NOT NULL))
);
CREATE TABLE guest_checkout_receipts (
  id TEXT PRIMARY KEY CHECK(length(id)=64),
  fingerprint TEXT NOT NULL UNIQUE CHECK(length(fingerprint)=64),
  payer_hash TEXT NOT NULL CHECK(length(payer_hash)=64),
  cents INTEGER NOT NULL CHECK(cents>0),
  observed_at INTEGER NOT NULL,
  received_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX guest_checkout_pending_uid ON guest_checkout_orders(uid)
  WHERE status IN ('pending','matched','approved','dispatching','delivery_unknown','review');
CREATE UNIQUE INDEX guest_checkout_pending_amount ON guest_checkout_orders(exact_cents) WHERE status='pending';
CREATE INDEX guest_checkout_recent_amount ON guest_checkout_orders(exact_cents,created_at);

CREATE TABLE guest_checkout_dispatch (
  order_id TEXT PRIMARY KEY REFERENCES guest_checkout_orders(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);

-- Orders may progress only through the explicit state machine. Unknown provider
-- results are deliberately non-retryable; reconcile the same original reference.
CREATE TRIGGER guest_checkout_initial BEFORE INSERT ON guest_checkout_orders
WHEN NEW.status<>'pending' OR NEW.attempts<>0
BEGIN SELECT RAISE(ABORT,'new order must be pending'); END;
CREATE TRIGGER guest_checkout_transition BEFORE UPDATE OF status ON guest_checkout_orders
WHEN OLD.status<>NEW.status AND NOT (
  (OLD.status='pending' AND NEW.status IN ('matched','expired','review')) OR
  (OLD.status='matched' AND NEW.status='approved') OR
  (OLD.status='approved' AND NEW.status='dispatching') OR
  (OLD.status='dispatching' AND NEW.status IN ('delivered','delivery_unknown')) OR
  (OLD.status='delivery_unknown' AND NEW.status='delivered')
)
BEGIN SELECT RAISE(ABORT,'invalid order transition'); END;
CREATE TRIGGER guest_checkout_immutable BEFORE UPDATE ON guest_checkout_orders
WHEN OLD.id<>NEW.id OR OLD.access_hash<>NEW.access_hash OR OLD.proof_hash<>NEW.proof_hash OR
 OLD.uid<>NEW.uid OR OLD.product_id<>NEW.product_id OR OLD.provider_product_id<>NEW.provider_product_id OR
 OLD.base_cents<>NEW.base_cents OR OLD.exact_cents<>NEW.exact_cents OR OLD.payer_hash<>NEW.payer_hash OR
 OLD.created_at<>NEW.created_at OR OLD.expires_at<>NEW.expires_at OR NEW.attempts<OLD.attempts OR
 (OLD.receipt_id IS NOT NULL AND OLD.receipt_id IS NOT NEW.receipt_id) OR
 (OLD.bank_reference_hash IS NOT NULL AND OLD.bank_reference_hash IS NOT NEW.bank_reference_hash) OR
 (OLD.provider_order_id IS NOT NULL AND OLD.provider_order_id IS NOT NEW.provider_order_id)
BEGIN SELECT RAISE(ABORT,'immutable order identity'); END;
CREATE TRIGGER guest_checkout_match BEFORE UPDATE OF status ON guest_checkout_orders
WHEN OLD.status='pending' AND NEW.status='matched'
BEGIN
 SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM guest_checkout_receipts r
   WHERE r.id=NEW.receipt_id AND r.payer_hash=NEW.payer_hash AND r.cents=NEW.exact_cents
   AND r.observed_at>=NEW.created_at AND r.observed_at<NEW.expires_at)
 THEN RAISE(ABORT,'receipt mismatch') END;
END;

-- One trusted notification and one actual bank operation globally, including the legacy wallet.
CREATE TRIGGER guest_checkout_no_legacy_notification BEFORE INSERT ON guest_checkout_receipts
WHEN EXISTS(SELECT 1 FROM yape_live_receipts r WHERE r.id=NEW.id OR r.fingerprint=NEW.fingerprint)
BEGIN SELECT RAISE(ABORT,'legacy notification already recorded'); END;
CREATE TRIGGER legacy_no_guest_notification BEFORE INSERT ON yape_live_receipts
WHEN EXISTS(SELECT 1 FROM guest_checkout_receipts r WHERE r.id=NEW.id OR r.fingerprint=NEW.fingerprint)
BEGIN SELECT RAISE(ABORT,'guest notification already recorded'); END;
CREATE TRIGGER guest_checkout_no_legacy_reference BEFORE UPDATE OF bank_reference_hash ON guest_checkout_orders
WHEN NEW.bank_reference_hash IS NOT NULL AND EXISTS(SELECT 1 FROM yape_live_intents i WHERE i.bank_reference_hash=NEW.bank_reference_hash)
BEGIN SELECT RAISE(ABORT,'legacy bank reference already used'); END;
CREATE TRIGGER legacy_no_guest_reference BEFORE UPDATE OF bank_reference_hash ON yape_live_intents
WHEN NEW.bank_reference_hash IS NOT NULL AND EXISTS(SELECT 1 FROM guest_checkout_orders i WHERE i.bank_reference_hash=NEW.bank_reference_hash)
BEGIN SELECT RAISE(ABORT,'guest bank reference already used'); END;

-- Persistence of the delivery reservation is atomic with the state transition.
CREATE TRIGGER guest_checkout_one_dispatch AFTER UPDATE OF status ON guest_checkout_orders
WHEN OLD.status='approved' AND NEW.status='dispatching'
BEGIN
 INSERT INTO guest_checkout_dispatch(order_id,idempotency_key,created_at)
 VALUES(NEW.id,'vortex-guest-'||NEW.id,unixepoch());
END;
-- Refuse overlapping legacy reservations during guest checkout even if a legacy
-- entry point is accidentally re-enabled. Legacy histories remain readable.
CREATE TRIGGER legacy_no_guest_reservation BEFORE INSERT ON yape_live_intents
WHEN EXISTS(SELECT 1 FROM guest_checkout_orders g
 WHERE g.status IN ('pending','matched','approved','dispatching','delivery_unknown','review')
 OR (g.exact_cents=NEW.exact_cents AND g.created_at>NEW.created_at-86400))
BEGIN SELECT RAISE(ABORT,'guest checkout reservation exists'); END;
