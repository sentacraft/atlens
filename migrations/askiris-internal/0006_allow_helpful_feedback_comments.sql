-- SQLite cannot alter an existing table CHECK constraint, so rebuild the table to allow comments with helpful ratings.
CREATE TABLE askiris_response_feedback_new (
  feedback_id TEXT PRIMARY KEY,
  turn_id TEXT NOT NULL,
  response_message_id TEXT NOT NULL UNIQUE,
  rating TEXT NOT NULL CHECK (rating IN ('helpful', 'unhelpful')),
  reason_codes_json TEXT CHECK (
    reason_codes_json IS NULL OR (
      json_valid(reason_codes_json)
      AND json_type(reason_codes_json) = 'array'
    )
  ),
  comment TEXT CHECK (comment IS NULL OR length(comment) <= 2000),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL CHECK (updated_at >= created_at),
  CHECK (rating = 'unhelpful' OR reason_codes_json IS NULL)
);

INSERT INTO askiris_response_feedback_new (
  feedback_id,
  turn_id,
  response_message_id,
  rating,
  reason_codes_json,
  comment,
  created_at,
  updated_at
)
SELECT
  feedback_id,
  turn_id,
  response_message_id,
  rating,
  reason_codes_json,
  comment,
  created_at,
  updated_at
FROM askiris_response_feedback;

DROP TABLE askiris_response_feedback;

ALTER TABLE askiris_response_feedback_new RENAME TO askiris_response_feedback;

CREATE INDEX askiris_response_feedback_turn_updated_at
  ON askiris_response_feedback (turn_id, updated_at);

CREATE INDEX askiris_response_feedback_rating_updated_at
  ON askiris_response_feedback (rating, updated_at);
