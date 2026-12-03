alter table public.ideas
add column if not exists author_dept text;

update public.ideas
set author_dept = dept
where author_dept is null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'ideas_author_dept_check'
      and conrelid = 'public.ideas'::regclass
  ) then
    alter table public.ideas
    add constraint ideas_author_dept_check
    check (
      author_dept is null or author_dept in (
        'Finanzas', 'Cartera', 'TI', 'Legal', 'Innovación', 'Recursos Humanos', 'Jurídico'
      )
    );
  end if;
end
$$;
