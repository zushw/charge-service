-- The trace context of the request that wrote the event (W3C traceparent), so that sending it,
-- which happens later and elsewhere, continues the same trace. Null when nothing was tracing.
alter table outbox add column traceparent text;
