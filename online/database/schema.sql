-- Esquema SQL base para o modo multijogador (GTA Caparica Online).
-- Compatível com SQLite e PostgreSQL standard.

CREATE TABLE IF NOT EXISTS accounts (
    account_id    INTEGER PRIMARY KEY,
    username      TEXT NOT NULL UNIQUE,
    email         TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS characters (
    character_id  INTEGER PRIMARY KEY,
    account_id    INTEGER NOT NULL,
    display_name  TEXT NOT NULL,
    level         INTEGER NOT NULL DEFAULT 1,
    cash_eur      INTEGER NOT NULL DEFAULT 500,
    bank_eur      INTEGER NOT NULL DEFAULT 2500,
    last_pos_x    REAL NOT NULL DEFAULT 0.0,
    last_pos_y    REAL NOT NULL DEFAULT 0.0,
    last_pos_z    REAL NOT NULL DEFAULT 0.0,
    updated_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (account_id) REFERENCES accounts(account_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS inventory_items (
    item_entry_id INTEGER PRIMARY KEY,
    character_id  INTEGER NOT NULL,
    item_code     TEXT NOT NULL,
    category      TEXT NOT NULL,
    quantity      INTEGER NOT NULL DEFAULT 1,
    ammo_count    INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (character_id) REFERENCES characters(character_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS owned_vehicles (
    vehicle_id    INTEGER PRIMARY KEY,
    character_id  INTEGER NOT NULL,
    model_name    TEXT NOT NULL,
    license_plate TEXT NOT NULL UNIQUE,
    primary_color TEXT NOT NULL DEFAULT '#1E1E1E',
    garage_slot   INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (character_id) REFERENCES characters(character_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS online_sessions (
    session_id    TEXT PRIMARY KEY,
    region        TEXT NOT NULL,
    max_players   INTEGER NOT NULL DEFAULT 32,
    player_count  INTEGER NOT NULL DEFAULT 0,
    status        TEXT NOT NULL DEFAULT 'OPEN',
    created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
