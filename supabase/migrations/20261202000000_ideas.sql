create table if not exists public.ideas (
  id uuid primary key default gen_random_uuid(),
  dept text not null check (dept in (
    'Finanzas', 'Cartera', 'TI', 'Legal', 'Innovación', 'Recursos Humanos', 'Jurídico'
  )),
  author text not null check (char_length(trim(author)) between 1 and 100),
  title text not null check (char_length(trim(title)) between 1 and 140),
  idea text not null check (char_length(trim(idea)) between 1 and 3000),
  status text not null default 'pending' check (
    status in ('rejected', 'pending', 'accepted', 'in_development')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ideas_created_at_idx on public.ideas (created_at desc);
create index if not exists ideas_status_idx on public.ideas (status);

create or replace function public.set_ideas_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists ideas_updated_at on public.ideas;
create trigger ideas_updated_at
before update on public.ideas
for each row execute function public.set_ideas_updated_at();

alter table public.ideas enable row level security;
revoke all on public.ideas from anon, authenticated;
grant select on public.ideas to authenticated;
grant update (status) on public.ideas to authenticated;
grant select (id, status) on public.ideas to service_role;
grant insert on public.ideas to service_role;

drop policy if exists "Idea administrators can read ideas" on public.ideas;
create policy "Idea administrators can read ideas"
on public.ideas
for select
to authenticated
using (
  lower(coalesce(auth.jwt() ->> 'email', '')) in (
    'anton.patrignani@unifianza.com.co',
    'olga.angarita@unifianza.com.co'
  )
);

drop policy if exists "Idea administrators can update statuses" on public.ideas;
create policy "Idea administrators can update statuses"
on public.ideas
for update
to authenticated
using (
  lower(coalesce(auth.jwt() ->> 'email', '')) in (
    'anton.patrignani@unifianza.com.co',
    'olga.angarita@unifianza.com.co'
  )
)
with check (
  lower(coalesce(auth.jwt() ->> 'email', '')) in (
    'anton.patrignani@unifianza.com.co',
    'olga.angarita@unifianza.com.co'
  )
);
