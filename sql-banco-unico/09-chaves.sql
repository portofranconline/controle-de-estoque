-- =====================================================================
-- 09 · CONFERÊNCIA DE CHAVES (turno, antes/depois)
-- Sistema INDEPENDENTE: só cria objetos ch_* .
-- Não altera estoque, metas, checklist de serviços gerais, carro do cliente nem logins.
-- Pode rodar de novo sem problema. Registros nunca são alterados nem apagados.
-- =====================================================================

-- 1) Lista de chaves de cada filial (editável)
create table if not exists public.ch_config (
  filial          text primary key references public.filiais(codigo),
  chaves          jsonb not null default '[]'::jsonb,   -- ["Chave do portão", ...]
  atualizado_em   timestamptz not null default now(),
  atualizado_por  uuid default auth.uid()
);

-- 2) Conferências (um registro por OK ou por pendência)
create table if not exists public.ch_registros (
  id          uuid primary key,
  filial      text not null references public.filiais(codigo),
  criado_em   timestamptz not null default now(),
  criado_por  uuid not null default auth.uid(),
  data_br     text,                                     -- dd/mm/aaaa, como o aparelho mostra
  hora_br     text,                                     -- hh:mm
  nome        text not null,                            -- frentista que conferiu
  turno       text not null check (turno in ('Manhã','Tarde','Noite')),
  momento     text not null check (momento in ('antes','depois')),
  status      text not null check (status in ('ok','pendencia')),
  faltas      jsonb not null default '[]'::jsonb,       -- chaves que faltavam
  obs         text not null default ''
);
create index if not exists ch_registros_filial_idx on public.ch_registros (filial, criado_em desc);

-- 3) Quem pode: qualquer login da própria filial (mesma regra dos outros checklists)
create or replace function public.ch_membro(p_filial text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membros where user_id = auth.uid() and filial = p_filial);
$$;

alter table public.ch_config enable row level security;
alter table public.ch_registros enable row level security;

drop policy if exists ch_cfg_ver on public.ch_config;
drop policy if exists ch_cfg_grava on public.ch_config;
drop policy if exists ch_cfg_atualiza on public.ch_config;
drop policy if exists ch_reg_ver on public.ch_registros;
drop policy if exists ch_reg_grava on public.ch_registros;

create policy ch_cfg_ver on public.ch_config for select to authenticated using (public.ch_membro(filial));
create policy ch_cfg_grava on public.ch_config for insert to authenticated with check (public.ch_membro(filial));
create policy ch_cfg_atualiza on public.ch_config for update to authenticated using (public.ch_membro(filial)) with check (public.ch_membro(filial));
create policy ch_reg_ver on public.ch_registros for select to authenticated using (public.ch_membro(filial));
create policy ch_reg_grava on public.ch_registros for insert to authenticated with check (public.ch_membro(filial) and criado_por = auth.uid());
-- sem policy de update/delete em ch_registros: histórico não se altera nem se apaga

revoke all on public.ch_config, public.ch_registros from anon;
grant select, insert, update on public.ch_config to authenticated;
grant select, insert on public.ch_registros to authenticated;
revoke all on function public.ch_membro(text) from public, anon;
grant execute on function public.ch_membro(text) to authenticated;
