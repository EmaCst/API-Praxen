-- Fase 1: ampliación de perfil y marcas de natación. Aditiva e idempotente.
ALTER TABLE athletes ADD COLUMN IF NOT EXISTS birth_date DATE, ADD COLUMN IF NOT EXISTS category VARCHAR(80), ADD COLUMN IF NOT EXISTS specialty VARCHAR(120);
CREATE TABLE IF NOT EXISTS swimming_records(id BIGSERIAL PRIMARY KEY,athlete_id INTEGER NOT NULL,association_id INTEGER NOT NULL,style VARCHAR(40) NOT NULL,distance_m INTEGER NOT NULL,time_ms INTEGER NOT NULL,recorded_at DATE NOT NULL,record_type VARCHAR(16) NOT NULL,source VARCHAR(16) NOT NULL DEFAULT 'manual',author_user_id INTEGER NOT NULL,notes VARCHAR(500),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW());
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='swimming_records_athlete_fk' AND conrelid='swimming_records'::regclass) THEN ALTER TABLE swimming_records ADD CONSTRAINT swimming_records_athlete_fk FOREIGN KEY(athlete_id) REFERENCES athletes(id) ON UPDATE CASCADE ON DELETE RESTRICT; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='swimming_records_association_fk' AND conrelid='swimming_records'::regclass) THEN ALTER TABLE swimming_records ADD CONSTRAINT swimming_records_association_fk FOREIGN KEY(association_id) REFERENCES associations(id) ON UPDATE CASCADE ON DELETE RESTRICT; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='swimming_records_author_fk' AND conrelid='swimming_records'::regclass) THEN ALTER TABLE swimming_records ADD CONSTRAINT swimming_records_author_fk FOREIGN KEY(author_user_id) REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='swimming_records_style_check' AND conrelid='swimming_records'::regclass) THEN ALTER TABLE swimming_records ADD CONSTRAINT swimming_records_style_check CHECK(length(btrim(style)) BETWEEN 1 AND 40); END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='swimming_records_distance_check' AND conrelid='swimming_records'::regclass) THEN ALTER TABLE swimming_records ADD CONSTRAINT swimming_records_distance_check CHECK(distance_m BETWEEN 1 AND 10000); END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='swimming_records_time_check' AND conrelid='swimming_records'::regclass) THEN ALTER TABLE swimming_records ADD CONSTRAINT swimming_records_time_check CHECK(time_ms BETWEEN 1 AND 86400000); END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='swimming_records_type_check' AND conrelid='swimming_records'::regclass) THEN ALTER TABLE swimming_records ADD CONSTRAINT swimming_records_type_check CHECK(record_type IN ('training','competition')); END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='swimming_records_source_check' AND conrelid='swimming_records'::regclass) THEN ALTER TABLE swimming_records ADD CONSTRAINT swimming_records_source_check CHECK(source IN ('manual','sensor')); END IF;
END $$;
CREATE INDEX IF NOT EXISTS swimming_records_athlete_event_best_idx ON swimming_records(athlete_id,association_id,style,distance_m,time_ms);
CREATE INDEX IF NOT EXISTS swimming_records_association_date_idx ON swimming_records(association_id,recorded_at DESC);
CREATE INDEX IF NOT EXISTS swimming_records_author_idx ON swimming_records(author_user_id,created_at DESC);
CREATE OR REPLACE FUNCTION praxen_check_swimming_record_membership() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE athlete_user_id INTEGER;
BEGIN
 SELECT user_id INTO athlete_user_id FROM athletes WHERE id=NEW.athlete_id;
 IF athlete_user_id IS NULL OR NOT EXISTS(SELECT 1 FROM association_memberships WHERE user_id=athlete_user_id AND association_id=NEW.association_id AND is_active=TRUE) THEN
  RAISE EXCEPTION 'El deportista no tiene membresía activa en la asociación indicada' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS swimming_records_membership_guard ON swimming_records;
CREATE TRIGGER swimming_records_membership_guard BEFORE INSERT OR UPDATE OF athlete_id,association_id ON swimming_records FOR EACH ROW EXECUTE FUNCTION praxen_check_swimming_record_membership();