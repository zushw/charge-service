create table charge (
    id              uuid          primary key,
    client_id       uuid          not null references api_client (id),
    amount          numeric(19,4) not null check (amount > 0),
    currency        char(3)       not null,
    description     varchar(200),
    status          varchar(20)   not null,
    idempotency_key varchar(255)  not null,
    request_hash    char(64)      not null,
    created_at      timestamptz   not null,
    constraint charge_idempotency_key unique (client_id, idempotency_key)
);
