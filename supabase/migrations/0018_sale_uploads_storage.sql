insert into storage.buckets (id, name, public, file_size_limit)
values ('sale-uploads', 'sale-uploads', false, 20971520)
on conflict (id) do update set public = false, file_size_limit = 20971520;

create policy "Authenticated team members can upload sale documents"
on storage.objects for insert to authenticated
with check (bucket_id = 'sale-uploads');

create policy "Authenticated team members can read sale documents"
on storage.objects for select to authenticated
using (bucket_id = 'sale-uploads');
