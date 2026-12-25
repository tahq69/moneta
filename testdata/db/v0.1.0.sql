-- An invented household, as version 0.1.0 (schema 00001) stored it. The upgrade test applies
-- 00001, then these rows, then every later migration. Never change it to fit a newer schema.

INSERT INTO households (id, name, language, categories_seeded) VALUES (1, 'Test home', 'lv', 1);

INSERT INTO users (id, household_id, username, display_name, password_hash, language, active) VALUES
    (1, 1, 'anna', 'Anna', 'not-a-real-hash', 'lv', 1),
    (2, 1, NULL, 'Mia', NULL, 'lv', 0);

INSERT INTO accounts (id, household_id, owner_id, bank, type, opening_balance, since) VALUES
    (1, 1, 1, 'Swedbank', 'checking', 10000, NULL),
    (2, 1, 1, '', 'cash', 0, '2026-11-01');

INSERT INTO categories (id, household_id, parent_id, kind, name_en, icon, color, seed_key) VALUES
    (1, 1, NULL, 'spending', 'Home', 'house', 1, 'home'),
    (2, 1, 1, 'spending', 'Repairs', 'hammer', 1, 'repairs');

INSERT INTO import_batches (id, household_id, account_id, file_name, format_name, date_from, date_to, added, known, skipped) VALUES
    (1, 1, 1, 'statement.csv', 'Swedbank', '2026-11-02', '2026-11-03', 2, 0, 0);

INSERT INTO rules (id, household_id, position, conditions, action, category_id, pack, seed_key) VALUES
    (1, 1, 0, '[{"kind":"text","place":"any","fit":"contains","words":["depo","optimera","ksenukai","būvmateriāl","k-rauta","ligo-"]}]',
     'category', 2, 'latvia', 'latvia/repairs'),
    (2, 1, 1, '[{"kind":"text","place":"who","fit":"contains","words":["depo"]}]', 'category', 2, NULL, NULL);

INSERT INTO debts (id, household_id, name, kind, reference, balance, as_of, rate, payment, day) VALUES
    (1, 1, 'Car loan', 'loan', 'QL-9032', 100000, '2026-11-01', 1200, 10000, 15);

INSERT INTO series (id, household_id, name, kind, every, next_on, amount) VALUES
    (1, 1, 'Fit Club', 'out', 'month', '2026-12-05', 999);

INSERT INTO transactions (id, household_id, account_id, batch_id, booked_on, amount, counterparty, external_id, category_id, source, locked, classified_by_rule_id) VALUES
    (1, 1, 1, 1, '2026-11-02', -1250, 'DEPO-VEIKALS', 'a', 2, 'rule', 0, 1),
    (2, 1, 1, 1, '2026-11-03', -3000, 'Deposit', 'b', 2, 'manual', 1, NULL),
    (3, 1, 2, NULL, '2026-11-20', -500, 'Market', NULL, NULL, NULL, 0, NULL);

INSERT INTO tags (id, household_id, name, color) VALUES (1, 1, 'Vacation 2026', 1);

INSERT INTO transaction_tags (transaction_id, tag_id, state) VALUES (3, 1, 'manual');
