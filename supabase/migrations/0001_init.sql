-- AI Professor: schema for Supabase or any PostgreSQL 14 or newer.
-- Only the FastAPI backend talks to these tables, over a direct database connection.
-- Row-level security is on with no policies, so Supabase's public data API can read nothing.

create table users (
  id         text primary key,                 -- Clerk user id
  rev        bigint not null default 0,        -- change counter; also the lock that orders one user's syncs
  created_at timestamptz not null default now()
);

-- Conversations, notes, quizzes, decks, planner events, progress: one JSON document each.
create table items (
  user_id    text   not null references users on delete cascade,
  kind       text   not null,
  id         text   not null,
  data       jsonb  not null,
  updated_at bigint not null,                  -- client clock in ms; the newest write wins
  deleted    boolean not null default false,
  rev        bigint not null,
  primary key (user_id, kind, id)
);
create index items_by_rev on items (user_id, rev);

-- Text of uploaded PDFs, page by page. The PDF file itself stays on the student's device.
create table documents (
  user_id    text not null references users on delete cascade,
  id         text not null,
  body       jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table study_groups (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  code       text not null unique,
  created_at timestamptz not null default now()
);

create table group_members (
  group_id  uuid not null references study_groups on delete cascade,
  user_id   text not null references users on delete cascade,
  name      text not null,
  xp        integer not null default 0,        -- XP in the week named by xp_week
  xp_week   text not null default '',
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_by_user on group_members (user_id);

create table group_messages (
  id         bigint generated always as identity primary key,
  group_id   uuid not null references study_groups on delete cascade,
  user_id    text references users on delete set null,
  name       text not null,
  from_ai    boolean not null default false,
  body       text not null,
  attachment jsonb,
  created_at timestamptz not null default now()
);
create index group_messages_by_group on group_messages (group_id, id);

-- AI answers per person per day. The row '*' counts everyone.
create table ai_usage (
  day   date    not null,
  who   text    not null,
  calls integer not null default 0,
  primary key (day, who)
);

alter table users          enable row level security;
alter table items          enable row level security;
alter table documents      enable row level security;
alter table study_groups   enable row level security;
alter table group_members  enable row level security;
alter table group_messages enable row level security;
alter table ai_usage       enable row level security;
