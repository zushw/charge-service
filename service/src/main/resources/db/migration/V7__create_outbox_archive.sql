-- Events sent long ago, moved out of the outbox so that it stays small. Nothing here is sent again.
create table outbox_archive (
    seq          bigint       primary key,
    event_id     uuid         not null unique,
    charge_id    uuid         not null references charge (id),
    payload      text         not null,
    created_at   timestamptz  not null,
    published_at timestamptz  not null,
    attempts     integer      not null,
    last_error   varchar(500),
    traceparent  text
);

-- The events of one charge.
create index outbox_archive_charge on outbox_archive (charge_id);

-- The longest sent first, without reading what is still waiting.
create index outbox_sent on outbox (published_at) where published_at is not null;
