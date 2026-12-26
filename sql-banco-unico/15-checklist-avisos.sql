-- =====================================================================
-- 15 · AVISOS DE REPARO PARA A ADMINISTRAÇÃO (checklist de serviço)
-- Quando um bico sai do normal na aferição, grava um aviso que só o administrador da filial vê.
-- Sistema INDEPENDENTE: só cria sv_avisos e uma função. Precisa do SQL 09 (ch_membro) e do 12.
-- Nada é apagado. Pode rodar de novo sem problema.
-- =====================================================================

create or replace function public.sv_admin(p_filial text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membros where user_id = auth.uid() and filial = p_filial and papel = 'admin');
$$;

create table if not exists public.sv_avisos (
  id          uuid primary key,
  filial      text not null references public.filiais(codigo),
  criado_em   timestamptz not null default now(),
  criado_por  uuid not null default auth.uid(),
  dia         date not null,
  bomba       text not null,
  bico        int not null,
  motivos     jsonb not null default '[]'::jsonb,
  quem        text not null default '',
  lido_em     timestamptz,
  lido_por    uuid
);
create index if not exists sv_avisos_filial_idx on public.sv_avisos (filial, lido_em);

alter table public.sv_avisos enable row level security;
drop policy if exists sv_avi_ver on public.sv_avisos;
drop policy if exists sv_avi_grava on public.sv_avisos;
drop policy if exists sv_avi_lido on public.sv_avisos;
create policy sv_avi_ver on public.sv_avisos for select to authenticated using (public.sv_admin(filial));
create policy sv_avi_grava on public.sv_avisos for insert to authenticated with check (public.ch_membro(filial) and criado_por = auth.uid());
create policy sv_avi_lido on public.sv_avisos for update to authenticated using (public.sv_admin(filial)) with check (public.sv_admin(filial));

revoke all on public.sv_avisos from anon;
grant select, insert, update on public.sv_avisos to authenticated;
revoke all on function public.sv_admin(text) from public, anon;
grant execute on function public.sv_admin(text) to authenticated;
