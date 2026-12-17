-- A caller of the API. The idempotency code of a charge is scoped to one client.
-- Only the hash of the key is stored.
create table api_client (
    id           uuid         primary key,
    name         varchar(100) not null,
    api_key_hash char(64)     not null unique,
    created_at   timestamptz  not null default now()
);
