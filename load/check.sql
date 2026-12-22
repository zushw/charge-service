-- Run after a load run, once the service has had a minute to drain. Every `problems` value is
-- expected to be zero. The first block is how many charges ended each way, for the record.

select 'charges by status' as what, status as detail, count(*) as total
from charge group by status order by status;

select 'charges parked' as what, '' as detail, count(*) as total from parked_charge;

select 'events not sent yet' as what, '' as detail, count(*) as total from outbox where published_at is null;

select 'problems: charge not final and not parked' as what, count(*) as problems
from charge c
where c.status in ('PENDING', 'PROCESSING')
  and not exists (select 1 from parked_charge p where p.charge_id = c.id);

select 'problems: charge with no event in the outbox' as what, count(*) as problems
from charge c
where not exists (select 1 from outbox o where o.charge_id = c.id)
  and not exists (select 1 from outbox_archive a where a.charge_id = c.id);

select 'problems: key that produced more than one charge' as what, count(*) as problems
from (select client_id, idempotency_key from charge group by 1, 2 having count(*) > 1) d;

select 'problems: event for a charge that does not exist' as what, count(*) as problems
from outbox o
where not exists (select 1 from charge c where c.id = o.charge_id);
