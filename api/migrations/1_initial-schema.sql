-- Up Migration

CREATE TABLE events (
  id         text PRIMARY KEY,
  name       text NOT NULL,
  starts_at  timestamptz NOT NULL,
  timezone   text NOT NULL
);

CREATE TABLE holds (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id       text NOT NULL REFERENCES events (id),
  user_id        text NOT NULL,
  status         text NOT NULL CHECK (status IN ('active', 'confirmed', 'expired', 'cancelled')),
  from_waitlist  boolean NOT NULL DEFAULT false,
  created_at     timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at     timestamptz NOT NULL,
  -- Cancelled while people were waiting: a worker must still offer the seats.
  release_pending  boolean NOT NULL DEFAULT false
);

-- R2: a user has at most one active hold per event.
CREATE UNIQUE INDEX one_active_hold_per_user ON holds (event_id, user_id) WHERE status = 'active';
-- Workers find their work with these two.
CREATE INDEX active_holds_by_expiry ON holds (expires_at) WHERE status = 'active';
CREATE INDEX holds_to_release ON holds (id) WHERE release_pending;

-- GET /me reads by user.
CREATE INDEX holds_by_user ON holds (user_id);

-- R1: a seat has one hold_id column, so it can never belong to two holds.
-- The seat status is not stored. It follows from the hold:
--   hold_id is null -> free, hold confirmed -> booked, anything else -> held.
CREATE TABLE seats (
  event_id  text NOT NULL REFERENCES events (id),
  id        text NOT NULL,
  section   text NOT NULL,
  row       int  NOT NULL,
  number    int  NOT NULL,
  hold_id   uuid REFERENCES holds (id),
  PRIMARY KEY (event_id, id)
);
CREATE INDEX seats_by_hold ON seats (hold_id) WHERE hold_id IS NOT NULL;

-- Which seats each hold was given. Rows are never changed, so this is also the
-- history that the double booking check reads.
CREATE TABLE hold_seats (
  hold_id   uuid NOT NULL REFERENCES holds (id),
  event_id  text NOT NULL,
  seat_id   text NOT NULL,
  PRIMARY KEY (hold_id, seat_id),
  FOREIGN KEY (event_id, seat_id) REFERENCES seats (event_id, id)
);

CREATE TABLE bookings (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  hold_id     uuid NOT NULL UNIQUE REFERENCES holds (id),
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE TABLE waitlist_entries (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq       bigint GENERATED ALWAYS AS IDENTITY, -- join order
  event_id  text NOT NULL REFERENCES events (id),
  user_id   text NOT NULL,
  section   text NOT NULL,
  count     int  NOT NULL CHECK (count BETWEEN 1 AND 6),
  status    text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'offered', 'cancelled')),
  hold_id   uuid UNIQUE REFERENCES holds (id) -- the offer, once there is one
);

CREATE UNIQUE INDEX one_waiting_entry_per_section
  ON waitlist_entries (event_id, user_id, section) WHERE status = 'waiting';
CREATE INDEX waiting_entries_in_order
  ON waitlist_entries (event_id, section, seq) WHERE status = 'waiting';

CREATE INDEX waitlist_entries_by_user ON waitlist_entries (user_id);

CREATE TABLE idempotency_keys (
  user_id       text NOT NULL,
  key           text NOT NULL,
  request_hash  text NOT NULL,
  error_status  int,   -- null when the request succeeded
  response      json,  -- not jsonb, which would change the order of the fields
  created_at    timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (user_id, key)
);

-- Down Migration

DROP TABLE idempotency_keys, waitlist_entries, bookings, hold_seats, seats, holds, events;
