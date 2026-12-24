CREATE TABLE IF NOT EXISTS users(
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL,
  password TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('ADMIN','USER')),
  saldo INTEGER NOT NULL DEFAULT 0 CHECK(saldo >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower ON users(lower(username));

CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS push_subscriptions(
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions(user_id);

CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value INTEGER NOT NULL);
INSERT INTO settings VALUES('rate', 4000) ON CONFLICT DO NOTHING;
INSERT INTO settings VALUES('buka', 1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS sandi_opsi(nama TEXT PRIMARY KEY, urut INTEGER NOT NULL DEFAULT 0);
INSERT INTO sandi_opsi(nama, urut)
  SELECT * FROM (VALUES('prabujaya',1),('sgsg1122',2),('fineirga',3)) AS v(nama, urut)
  WHERE NOT EXISTS (SELECT 1 FROM sandi_opsi);

CREATE TABLE IF NOT EXISTS setoran(
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  gmail TEXT UNIQUE NOT NULL,
  sandi TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Menunggu' CHECK(status IN ('Menunggu','Dicek','Disetujui','Ditolak','Dikembalikan')),
  room TEXT NOT NULL DEFAULT 'good' CHECK(room IN ('good','captcha')),
  nominal INTEGER NOT NULL DEFAULT 0,
  deposit_amount INTEGER NOT NULL DEFAULT 0,
  rate INTEGER NOT NULL DEFAULT 0,
  credited_amount INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS setoran_user ON setoran(user_id);
CREATE INDEX IF NOT EXISTS setoran_status ON setoran(status);

CREATE TABLE IF NOT EXISTS setoran_status_history (
  id BIGSERIAL PRIMARY KEY,
  setoran_id INTEGER NOT NULL REFERENCES setoran(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS setoran_status_history_setoran_idx ON setoran_status_history(setoran_id, changed_at, id);

CREATE OR REPLACE FUNCTION record_setoran_status_history() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO setoran_status_history(setoran_id, status, changed_at) VALUES (NEW.id, NEW.status, NEW.created_at);
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    INSERT INTO setoran_status_history(setoran_id, status, changed_at) VALUES (NEW.id, NEW.status, now());
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'setoran_status_history_trigger' AND tgrelid = 'setoran'::regclass) THEN
    EXECUTE 'CREATE TRIGGER setoran_status_history_trigger AFTER INSERT OR UPDATE ON setoran FOR EACH ROW EXECUTE FUNCTION record_setoran_status_history()';
  END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS penarikan(
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  metode TEXT NOT NULL CHECK(metode IN ('DANA','SeaBank')),
  tujuan TEXT NOT NULL,
  nominal INTEGER NOT NULL CHECK(nominal > 0),
  status TEXT NOT NULL DEFAULT 'Menunggu' CHECK(status IN ('Menunggu','Diproses','Disetujui','Ditolak')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS penarikan_user ON penarikan(user_id);

CREATE TABLE IF NOT EXISTS announcements(
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS app_content(key TEXT PRIMARY KEY, value TEXT NOT NULL);

ALTER TABLE sandi_opsi ADD COLUMN IF NOT EXISTS room TEXT NOT NULL DEFAULT 'good';
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid
    WHERE c.relname = 'sandi_opsi' AND i.indisprimary AND array_length(i.indkey, 1) = 2
  ) THEN
    ALTER TABLE sandi_opsi DROP CONSTRAINT IF EXISTS sandi_opsi_pkey;
    ALTER TABLE sandi_opsi ADD CONSTRAINT sandi_opsi_pkey PRIMARY KEY (nama, room);
  END IF;
END $$;
INSERT INTO settings(key, value) VALUES ('buka_good', 1), ('buka_captcha', 1), ('rate_captcha', 2000) ON CONFLICT (key) DO NOTHING;
