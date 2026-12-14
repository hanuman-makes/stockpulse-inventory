-- Digital Inventory & Sales Management System (PostgreSQL Schema)
-- Matches the JPA entities in com.inventory.entity.*

CREATE TABLE IF NOT EXISTS users (
    id                BIGSERIAL PRIMARY KEY,
    username          VARCHAR(50)  NOT NULL UNIQUE,
    full_name         VARCHAR(100) NOT NULL,
    password_hash     VARCHAR(255) NOT NULL,
    role              VARCHAR(30)  NOT NULL DEFAULT 'ADMIN',
    shop_name         VARCHAR(120),
    email             VARCHAR(120),
    subscription_plan VARCHAR(30)  DEFAULT 'TRIAL',
    active            BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at        TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS categories (
    id          BIGSERIAL PRIMARY KEY,
    name        VARCHAR(80)  NOT NULL UNIQUE,
    description VARCHAR(255),
    created_at  TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
    id                  BIGSERIAL PRIMARY KEY,
    sku                 VARCHAR(40)    NOT NULL UNIQUE,
    name                VARCHAR(120)   NOT NULL,
    category_id         BIGINT         NOT NULL REFERENCES categories(id),
    price               NUMERIC(12, 2) NOT NULL CHECK (price > 0),
    cost_price          NUMERIC(12, 2) NOT NULL DEFAULT 0.00 CHECK (cost_price >= 0),
    quantity            INTEGER        NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    low_stock_threshold INTEGER        NOT NULL DEFAULT 10 CHECK (low_stock_threshold >= 0),
    unit                VARCHAR(30)    DEFAULT 'pcs',
    active              BOOLEAN        NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS stock_movements (
    id                BIGSERIAL PRIMARY KEY,
    product_id        BIGINT      NOT NULL REFERENCES products(id),
    movement_type     VARCHAR(20) NOT NULL CHECK (movement_type IN ('STOCK_IN', 'STOCK_OUT', 'ADJUSTMENT')),
    quantity_change   INTEGER     NOT NULL,
    previous_quantity INTEGER     NOT NULL,
    new_quantity      INTEGER     NOT NULL,
    reason            VARCHAR(255),
    reference_code    VARCHAR(60),
    performed_by      VARCHAR(60),
    created_at        TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sales (
    id              BIGSERIAL PRIMARY KEY,
    invoice_number  VARCHAR(40)    NOT NULL UNIQUE,
    customer_name   VARCHAR(100),
    customer_phone  VARCHAR(25),
    payment_method  VARCHAR(30)    NOT NULL DEFAULT 'CASH',
    subtotal        NUMERIC(12, 2) NOT NULL,
    discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    tax_amount      NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
    total_amount    NUMERIC(12, 2) NOT NULL,
    created_by      VARCHAR(60),
    created_at      TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS sale_items (
    id           BIGSERIAL PRIMARY KEY,
    sale_id      BIGINT         NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    product_id   BIGINT         NOT NULL REFERENCES products(id),
    product_name VARCHAR(120)   NOT NULL,
    quantity     INTEGER        NOT NULL CHECK (quantity > 0),
    unit_price   NUMERIC(12, 2) NOT NULL,
    line_total   NUMERIC(12, 2) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_active ON products(active);
CREATE INDEX IF NOT EXISTS idx_stock_movements_product ON stock_movements(product_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_created_at ON stock_movements(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_created_at ON sales(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON sale_items(sale_id);
