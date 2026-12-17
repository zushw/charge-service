-- When the charge last moved: an attempt to process it, or announcing it again.
alter table charge add column last_attempt_at timestamptz;

-- Charges given up on, waiting for a person to replay them.
create table parked_charge (
    charge_id uuid         primary key references charge (id),
    reason    varchar(200) not null,
    parked_at timestamptz  not null
);

create index charge_unfinished on charge ((coalesce(last_attempt_at, created_at)))
    where status in ('PENDING', 'PROCESSING');
