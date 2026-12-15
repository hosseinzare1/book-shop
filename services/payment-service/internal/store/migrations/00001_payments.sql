-- +goose Up
CREATE TABLE payments (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    order_id uuid NOT NULL,
    user_id uuid NOT NULL,
    idempotency_key varchar(100) NOT NULL UNIQUE,
    request_hash char(64) NOT NULL,
    amount_minor bigint NOT NULL CHECK (amount_minor > 0),
    currency char(3) NOT NULL CHECK (currency = 'IRR'),
    status text NOT NULL CHECK (status IN ('PROCESSING','SUCCEEDED','DECLINED','FAILED','REFUNDED')),
    method text NOT NULL DEFAULT 'card' CHECK (method = 'card'),
    card_last4 char(4) NOT NULL CHECK (card_last4 ~ '^[0-9]{4}$'),
    failure_code text,
    failure_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    refunded_at timestamptz
);
CREATE INDEX payments_order_idx ON payments(order_id);
CREATE INDEX payments_user_idx ON payments(user_id);

CREATE TABLE payment_events (
    id uuid PRIMARY KEY DEFAULT uuidv7(),
    payment_id uuid NOT NULL REFERENCES payments(id),
    type text NOT NULL CHECK (type IN ('created','succeeded','declined','failed','refunded')),
    data jsonb NOT NULL,
    at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX payment_events_history ON payment_events(payment_id, at);
REVOKE ALL ON payment_events FROM CURRENT_USER;
GRANT INSERT, SELECT ON payment_events TO CURRENT_USER;

CREATE TABLE simulation_config (
    id smallint PRIMARY KEY CHECK (id = 1),
    mode text NOT NULL CHECK (mode IN ('normal','always_fail','timeout','flaky','down')),
    failure_rate numeric NOT NULL CHECK (failure_rate BETWEEN 0 AND 1),
    latency_ms integer NOT NULL CHECK (latency_ms BETWEEN 0 AND 10000),
    jitter_ms integer NOT NULL CHECK (jitter_ms BETWEEN 0 AND 5000),
    updated_by uuid,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE simulation_config, payment_events, payments;
