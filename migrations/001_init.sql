create table if not exists messages (
    external_id text        primary key,
    subject     text        not null,
    sender      text        not null,
    recipients  text[]      not null,
    sent_at     timestamptz not null,
    in_reply_to text,
    refs        text[]      not null default '{}',
    thread_key  text,
    parent_id   text
);

create index if not exists messages_thread_key_idx on messages (thread_key);

-- одна строка на все состояние обхода, check id = 1 не даст завести вторую
create table if not exists ingest_state (
    id                smallint primary key default 1 check (id = 1),
    next_cursor       text,
    feed_completed_at timestamptz,
    resolved_at       timestamptz
);

insert into ingest_state (id) values (1) on conflict (id) do nothing;
