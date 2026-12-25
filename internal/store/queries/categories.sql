-- name: ListCategories :many
SELECT * FROM categories WHERE household_id = ? ORDER BY position, id;

-- name: GetCategory :one
SELECT * FROM categories WHERE id = ? AND household_id = ?;

-- name: CreateCategory :one
INSERT INTO categories (household_id, parent_id, kind, name_en, name_lv, name_ru, icon, color, tax, seed_key)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
RETURNING *;

-- name: UpdateCategory :one
UPDATE categories SET parent_id = ?, name_en = ?, name_lv = ?, name_ru = ?, icon = ?, color = ?, tax = ?
WHERE id = ? AND household_id = ?
RETURNING *;

-- A new category, and one moved into or out of another, comes after all the others.
-- name: PutCategoryLast :exec
UPDATE categories SET position = (
    SELECT max(c.position) + 1 FROM categories c WHERE c.household_id = categories.household_id
)
WHERE categories.id = ? AND categories.household_id = ?;

-- name: SetCategoryPosition :exec
UPDATE categories SET position = ? WHERE id = ? AND household_id = ?;

-- A category inside another one has the colour of its parent.
-- name: SetChildrenColor :exec
UPDATE categories SET color = ? WHERE parent_id = ? AND household_id = ?;

-- name: CountChildren :one
SELECT count(*) FROM categories WHERE parent_id = ? AND household_id = ?;

-- name: DeleteCategory :execrows
DELETE FROM categories WHERE id = ? AND household_id = ?;

-- name: CountPaymentsByCategory :many
SELECT category_id, count(*) AS payments FROM transactions
WHERE household_id = ? AND category_id IS NOT NULL
GROUP BY category_id;

-- The payments of a deleted category go to another one; who chose them stays.
-- name: MoveCategoryPayments :exec
UPDATE transactions SET category_id = sqlc.arg(to_id)
WHERE category_id = sqlc.arg(from_id) AND household_id = sqlc.arg(household_id);

-- The categories chosen by hand last, the newest first.
-- name: RecentCategories :many
SELECT category_id FROM transactions
WHERE household_id = ? AND source = 'manual' AND category_id IS NOT NULL
GROUP BY category_id
ORDER BY max(classified_at) DESC, category_id
LIMIT sqlc.arg(most);

-- name: CategoriesSeeded :one
SELECT categories_seeded FROM households WHERE id = ?;

-- name: SetCategoriesSeeded :exec
UPDATE households SET categories_seeded = 1 WHERE id = ?;
