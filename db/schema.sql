create table public.manny_projects (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id),
 name text not null check (length(name) between 1 and 160),
 data jsonb not null check (jsonb_typeof(data)='object' and data->>'schemaVersion'='1' and jsonb_typeof(data->'sections')='array' and jsonb_typeof(data->'resources')='array' and jsonb_typeof(data->'entries')='array' and jsonb_typeof(data->'expenses')='array'),
 revision integer not null default 1 check (revision > 0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create index manny_projects_owner_idx on public.manny_projects(owner_id);
alter table public.manny_projects enable row level security;
revoke all on public.manny_projects from anon;
grant select,insert,update on public.manny_projects to authenticated;
create policy manny_owner_read on public.manny_projects for select to authenticated using ((select auth.uid())=owner_id);
create policy manny_owner_insert on public.manny_projects for insert to authenticated with check ((select auth.uid())=owner_id);
create policy manny_owner_update on public.manny_projects for update to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
create function public.manny_project_revision() returns trigger language plpgsql security invoker set search_path = '' as $$
begin
 if new.owner_id <> old.owner_id then raise exception 'Project owner is immutable'; end if;
 if new.revision <> old.revision + 1 then raise exception 'Invalid revision'; end if;
 new.updated_at := now();
 return new;
end $$;
revoke all on function public.manny_project_revision() from public, anon, authenticated;
create trigger manny_revision before update on public.manny_projects for each row execute function public.manny_project_revision();
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types) values ('manny-files','manny-files',false,10485760,array['image/png','image/jpeg','image/webp','application/pdf','application/octet-stream','application/json','image/vnd.dwg','application/acad','image/vnd.dxf','application/dxf','text/plain']);
create policy manny_files_read on storage.objects for select to authenticated using (bucket_id='manny-files' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy manny_files_insert on storage.objects for insert to authenticated with check (bucket_id='manny-files' and (storage.foldername(name))[1]=(select auth.uid())::text);
