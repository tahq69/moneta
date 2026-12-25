-- +goose Up

-- People put their categories in their own order. It starts as the order the lists had until
-- now, that of the ids, so nothing moves by itself.
ALTER TABLE categories ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
UPDATE categories SET position = id;
