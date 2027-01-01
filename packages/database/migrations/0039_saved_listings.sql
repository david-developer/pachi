CREATE TABLE saved_listings (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id uuid NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  saved_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (user_id, listing_id)
);
CREATE INDEX saved_listings_listing_idx ON saved_listings (listing_id);

-- Keep operation outcomes after unsave, without retaining listing content.
CREATE TABLE saved_listing_receipts (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  operation_id uuid NOT NULL,
  request_hash text NOT NULL CHECK (length(request_hash) = 64),
  saved boolean NOT NULL,
  version integer NOT NULL CHECK (version >= 0),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (user_id, operation_id)
);

-- Survives removal of the last listing and any future receipt cleanup.
CREATE TABLE saved_listing_revisions (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0)
);
