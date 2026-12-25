-- +goose Up

-- How many categories the group "Used lately" shows to a person; 0 leaves the group out.
ALTER TABLE users ADD COLUMN recent_categories INTEGER NOT NULL DEFAULT 4
    CHECK (recent_categories BETWEEN 0 AND 10);
