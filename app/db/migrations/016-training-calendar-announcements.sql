-- Calendario por grupo, asistencia individual y centro de anuncios.
CREATE TABLE IF NOT EXISTS training_events (
  id BIGSERIAL PRIMARY KEY,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  title VARCHAR(160) NOT NULL,
  description VARCHAR(1000),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ,
  status VARCHAR(16) NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','cancelled')),
  created_by_user_id INTEGER NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  updated_by_user_id INTEGER NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT training_events_end_after_start CHECK (ends_at IS NULL OR ends_at > starts_at),
  CONSTRAINT training_events_group_association_fk FOREIGN KEY (group_id, association_id)
    REFERENCES groups(id, association_id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE UNIQUE INDEX IF NOT EXISTS groups_id_association_unique_idx ON groups(id, association_id);
CREATE INDEX IF NOT EXISTS training_events_association_starts_idx ON training_events(association_id, starts_at DESC);
CREATE INDEX IF NOT EXISTS training_events_group_starts_idx ON training_events(group_id, starts_at DESC);

CREATE TABLE IF NOT EXISTS training_attendance (
  id BIGSERIAL PRIMARY KEY,
  event_id BIGINT NOT NULL REFERENCES training_events(id) ON UPDATE CASCADE ON DELETE CASCADE,
  athlete_id INTEGER NOT NULL REFERENCES athletes(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','present','absent','justified')),
  note VARCHAR(500),
  marked_by_user_id INTEGER REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  marked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(event_id, athlete_id)
);
CREATE INDEX IF NOT EXISTS training_attendance_athlete_idx ON training_attendance(athlete_id, event_id);
CREATE INDEX IF NOT EXISTS training_attendance_event_status_idx ON training_attendance(event_id, status);

CREATE OR REPLACE FUNCTION praxen_guard_training_attendance() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_assoc INTEGER; event_group INTEGER; athlete_user INTEGER;
BEGIN
  SELECT association_id, group_id INTO event_assoc, event_group FROM training_events WHERE id = NEW.event_id;
  SELECT user_id INTO athlete_user FROM athletes WHERE id = NEW.athlete_id;
  IF event_assoc IS NULL OR athlete_user IS NULL OR
     NOT EXISTS (SELECT 1 FROM association_memberships WHERE user_id=athlete_user AND association_id=event_assoc AND is_active=TRUE) OR
     NOT EXISTS (SELECT 1 FROM user_groups WHERE user_id=athlete_user AND group_id=event_group) THEN
    RAISE EXCEPTION 'El deportista no pertenece al grupo y asociación del entrenamiento' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS training_attendance_membership_guard ON training_attendance;
CREATE TRIGGER training_attendance_membership_guard BEFORE INSERT OR UPDATE OF event_id, athlete_id ON training_attendance
FOR EACH ROW EXECUTE FUNCTION praxen_guard_training_attendance();

CREATE TABLE IF NOT EXISTS announcements (
  id BIGSERIAL PRIMARY KEY,
  scope VARCHAR(16) NOT NULL CHECK (scope IN ('global','association')),
  association_id INTEGER REFERENCES associations(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  group_id INTEGER REFERENCES groups(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  category VARCHAR(16) NOT NULL CHECK (category IN ('praxen','association')),
  title VARCHAR(160) NOT NULL,
  body TEXT NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  published_at TIMESTAMPTZ,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  created_by_user_id INTEGER NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  updated_by_user_id INTEGER NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT announcements_scope_consistency CHECK (
    (scope='global' AND association_id IS NULL AND group_id IS NULL AND category='praxen') OR
    (scope='association' AND association_id IS NOT NULL AND category='association')
  ),
  CONSTRAINT announcements_expiry_after_start CHECK (expires_at IS NULL OR expires_at > starts_at),
  CONSTRAINT announcements_group_association_fk FOREIGN KEY (group_id, association_id)
    REFERENCES groups(id, association_id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS announcements_global_feed_idx ON announcements(status, starts_at DESC, published_at DESC) WHERE scope='global';
CREATE INDEX IF NOT EXISTS announcements_association_feed_idx ON announcements(association_id, status, starts_at DESC) WHERE scope='association';
CREATE INDEX IF NOT EXISTS announcements_group_idx ON announcements(group_id) WHERE group_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS announcement_reads (
  announcement_id BIGINT NOT NULL REFERENCES announcements(id) ON UPDATE CASCADE ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON UPDATE CASCADE ON DELETE CASCADE,
  read_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (announcement_id, user_id)
);
CREATE INDEX IF NOT EXISTS announcement_reads_user_idx ON announcement_reads(user_id, read_at DESC);
