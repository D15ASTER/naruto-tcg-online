-- Cloudflare D1 schema for naruto-tcg-db (accounts, sessions, PvP matches, admin content).
-- Player accounts need only username + password; email is optional (NULL when not provided).

CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        username_lower TEXT UNIQUE NOT NULL,
        email TEXT UNIQUE,
        email_lower TEXT UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'player',
        banned INTEGER NOT NULL DEFAULT 0,
        ban_reason TEXT,
        wins INTEGER NOT NULL DEFAULT 0,
        losses INTEGER NOT NULL DEFAULT 0,
        elo INTEGER NOT NULL DEFAULT 1000,
        created_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        referred_by TEXT,
        referral_count INTEGER NOT NULL DEFAULT 0,
        alt_leaders_unlocked INTEGER NOT NULL DEFAULT 0,
        username_changes INTEGER NOT NULL DEFAULT 0,
        red_wins INTEGER NOT NULL DEFAULT 0,
        blue_wins INTEGER NOT NULL DEFAULT 0,
        signup_ip_hash TEXT,
        device_id_hash TEXT,
        last_ip_hash TEXT,
        last_device_id_hash TEXT
      );
CREATE INDEX IF NOT EXISTS idx_users_signup_ip ON users(signup_ip_hash, created_at);
CREATE INDEX IF NOT EXISTS idx_users_device ON users(device_id_hash);
CREATE INDEX IF NOT EXISTS idx_users_last_device ON users(last_device_id_hash);
-- Online Win Rewards: red_wins / blue_wins count Online PvP wins with a Red / Blue Leader (5 unlocks Custom Naruto / Custom Sasuke).
-- Referral unlock for Leader Alt Arts (live D1 migrated with ALTER TABLE; every account that existed before was grandfathered with alt_leaders_unlocked = 1).

CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

CREATE TABLE IF NOT EXISTS matches (
        id TEXT PRIMARY KEY,
        room_code TEXT NOT NULL,
        format TEXT NOT NULL,
        p1_user_id TEXT,
        p1_name TEXT NOT NULL,
        p2_user_id TEXT,
        p2_name TEXT NOT NULL,
        winner_seat INTEGER,
        winner_user_id TEXT,
        reason TEXT,
        created_at INTEGER NOT NULL
      );
CREATE INDEX IF NOT EXISTS idx_matches_created_at ON matches(created_at DESC);

CREATE TABLE IF NOT EXISTS site_config (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

CREATE TABLE IF NOT EXISTS custom_assets (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL,
        name TEXT NOT NULL,
        mime_type TEXT NOT NULL,
        data_b64 TEXT NOT NULL,
        image_url TEXT,
        created_at INTEGER NOT NULL,
        created_by TEXT
      );

CREATE TABLE IF NOT EXISTS card_overrides (
        card_id TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        subtitle TEXT,
        notes TEXT,
        updated_at INTEGER NOT NULL,
        updated_by TEXT
      );

CREATE TABLE IF NOT EXISTS bug_reports (
        id TEXT PRIMARY KEY,
        username TEXT,
        category TEXT NOT NULL,
        message TEXT NOT NULL,
        context TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        created_at TEXT NOT NULL
      );
CREATE INDEX IF NOT EXISTS idx_bug_reports_created_at ON bug_reports(created_at DESC);

CREATE TABLE IF NOT EXISTS custom_cards (
        id TEXT PRIMARY KEY,
        card_type TEXT NOT NULL,
        name TEXT NOT NULL,
        image_data TEXT NOT NULL,
        created_by TEXT,
        created_at TEXT NOT NULL
      );

-- Admin-created cosmetic reward events (Create & Manage Events). Drafts are saved until the admin sends them live (one-way).
CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        reward_type TEXT NOT NULL,
        reward_id TEXT NOT NULL,
        reward_label TEXT NOT NULL,
        condition_type TEXT NOT NULL,
        condition_target INTEGER NOT NULL DEFAULT 0,
        starts_at TEXT,
        ends_at TEXT,
        show_popup INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'draft',
        pushed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

-- Latest admin-only iOS beta build.
CREATE TABLE IF NOT EXISTS ipa_beta_chunks (
      build_id TEXT NOT NULL, idx INTEGER NOT NULL, data TEXT NOT NULL,
      size INTEGER NOT NULL, created_at INTEGER NOT NULL, published INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (build_id, idx));

CREATE TABLE IF NOT EXISTS ipa_beta_latest (
      slot INTEGER PRIMARY KEY CHECK (slot = 1), build_id TEXT NOT NULL,
      run_id INTEGER NOT NULL, run_attempt INTEGER NOT NULL, metadata TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS ipa_beta_tickets (
      token_hash TEXT PRIMARY KEY, build_id TEXT NOT NULL,
      session_hash TEXT NOT NULL, expires_at INTEGER NOT NULL);

-- Aggregate stats for finished games, visible only in the Admin Portal.
CREATE TABLE IF NOT EXISTS game_stats (
        id TEXT PRIMARY KEY,
        mode TEXT NOT NULL,
        result TEXT NOT NULL,
        difficulty TEXT,
        format TEXT,
        ruleset TEXT,
        user_id TEXT,
        stats TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
CREATE INDEX IF NOT EXISTS idx_game_stats_created_at ON game_stats(created_at);
CREATE INDEX IF NOT EXISTS idx_game_stats_user_id ON game_stats(user_id);
INSERT OR IGNORE INTO site_config (key, value, updated_at)
      VALUES ('game_stats_tracking_since', CAST(CAST(strftime('%s','now') AS INTEGER) * 1000 AS TEXT), CAST(strftime('%s','now') AS INTEGER) * 1000);

-- Private, one-time Creator messages shown on a player's next login or app open.
CREATE TABLE IF NOT EXISTS user_messages (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        sender TEXT NOT NULL DEFAULT 'Creator',
        created_at INTEGER NOT NULL,
        seen_at INTEGER
      );
CREATE INDEX IF NOT EXISTS idx_user_messages_user ON user_messages(user_id, seen_at);

-- Deterministic match replays (online PvP + logged-in solo vs AI).
CREATE TABLE IF NOT EXISTS match_replays (
        id TEXT PRIMARY KEY,
        match_id TEXT UNIQUE,
        mode TEXT NOT NULL,
        format TEXT NOT NULL,
        ruleset TEXT NOT NULL,
        difficulty TEXT,
        p1_user_id TEXT,
        p1_name TEXT NOT NULL,
        p2_user_id TEXT,
        p2_name TEXT NOT NULL,
        winner_seat INTEGER,
        winner_user_id TEXT,
        reason TEXT,
        engine_version TEXT NOT NULL,
        action_count INTEGER NOT NULL DEFAULT 0,
        encoding TEXT NOT NULL DEFAULT 'json',
        payload TEXT NOT NULL,
        size_bytes INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );
CREATE INDEX IF NOT EXISTS idx_match_replays_p1 ON match_replays(p1_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_match_replays_p2 ON match_replays(p2_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_match_replays_match ON match_replays(match_id);
CREATE INDEX IF NOT EXISTS idx_match_replays_created ON match_replays(created_at DESC);
