create table outbox (
    seq          bigint       generated always as identity primary key,
    event_id     uuid         not null unique,
    charge_id    uuid         not null references charge (id),
    payload      text         not null,
    created_at   timestamptz  not null,
    published_at timestamptz,
    attempts     integer      not null default 0,
    last_error   varchar(500)
);

create index outbox_pending on outbox (attempts, seq) where published_at is null;
