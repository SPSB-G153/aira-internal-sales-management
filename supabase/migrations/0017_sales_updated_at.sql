alter table public.sales
  add column if not exists updated_at timestamptz;

alter table public.sales
  alter column updated_at set default now();

create or replace function public.set_sale_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new is distinct from old then
    new.updated_at := clock_timestamp();
  end if;
  return new;
end;
$$;

create or replace trigger set_sale_updated_at
before update on public.sales
for each row execute function public.set_sale_updated_at();
