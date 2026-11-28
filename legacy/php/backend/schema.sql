CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTO_INCREMENT,
    name VARCHAR(80) NOT NULL,
    email VARCHAR(254) NOT NULL UNIQUE,
    phone VARCHAR(20) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(12) NOT NULL DEFAULT 'customer',
    verified_at VARCHAR(19) NULL,
    session_version INTEGER NOT NULL DEFAULT 0,
    created_at VARCHAR(19) NOT NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    category VARCHAR(40) NOT NULL,
    description VARCHAR(500) NOT NULL,
    price DECIMAL(10,2) NOT NULL,
    stock INTEGER NOT NULL DEFAULT 0,
    available INTEGER NOT NULL DEFAULT 1
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS reservations (
    id VARCHAR(32) PRIMARY KEY,
    user_id INTEGER NOT NULL,
    item INTEGER NOT NULL,
    customer VARCHAR(80) NOT NULL,
    phone VARCHAR(20) NOT NULL,
    quantity INTEGER NOT NULL,
    pickup VARCHAR(10) NOT NULL,
    unit_price DECIMAL(10,2) NOT NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'Pending',
    created_at VARCHAR(19) NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id),
    FOREIGN KEY (item) REFERENCES products(id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS inquiries (
    id VARCHAR(32) PRIMARY KEY,
    user_id INTEGER NOT NULL,
    subject VARCHAR(100) NOT NULL,
    question VARCHAR(1000) NOT NULL,
    reply VARCHAR(1000) NOT NULL DEFAULT '',
    created_at VARCHAR(19) NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS email_tokens (
    token_hash CHAR(64) PRIMARY KEY,
    user_id INTEGER NOT NULL,
    purpose VARCHAR(12) NOT NULL,
    expires_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS rate_limits (
    bucket CHAR(64) PRIMARY KEY,
    hits INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
) ENGINE=InnoDB;

