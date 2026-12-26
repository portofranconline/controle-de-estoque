-- =====================================================================
-- 12 · CHECKLIST DE SERVIÇO DIÁRIO (substitui a conferência de ferramentas/chaves na tela)
-- Sistema INDEPENDENTE: só cria objetos sv_*. Usa a função ch_membro do SQL 09 (rode o 09 antes).
-- Nada é apagado: as tabelas ch_* antigas continuam no banco, só deixam de ser usadas na tela.
-- Pode rodar de novo sem problema.
-- =====================================================================

-- 1) Lista de serviços de cada filial (editável; tirar um serviço só desativa)
create table if not exists public.sv_config (
  filial          text primary key references public.filiais(codigo),
  itens           jsonb not null default '[]'::jsonb,   -- [{"id":"...","texto":"Limpar banheiros","ativo":true}]
  atualizado_em   timestamptz not null default now()
);

-- 2) Marcações do dia (histórico: cada toque vira uma linha; o estado atual é a última linha do serviço)
create table if not exists public.sv_marcacoes (
  id          uuid primary key,
  filial      text not null references public.filiais(codigo),
  criado_em   timestamptz not null default now(),
  criado_por  uuid not null default auth.uid(),
  dia         date not null,
  item_id     text not null,
  acao        text not null check (acao in ('feito','desfeito')),
  nome        text not null,                            -- quem fez
  hora_br     text
);
create index if not exists sv_marcacoes_dia_idx on public.sv_marcacoes (filial, dia, criado_em);

alter table public.sv_config enable row level security;
alter table public.sv_marcacoes enable row level security;

drop policy if exists sv_cfg_ver on public.sv_config;
drop policy if exists sv_cfg_grava on public.sv_config;
drop policy if exists sv_cfg_atualiza on public.sv_config;
drop policy if exists sv_mar_ver on public.sv_marcacoes;
drop policy if exists sv_mar_grava on public.sv_marcacoes;

create policy sv_cfg_ver on public.sv_config for select to authenticated using (public.ch_membro(filial));
create policy sv_cfg_grava on public.sv_config for insert to authenticated with check (public.ch_membro(filial));
create policy sv_cfg_atualiza on public.sv_config for update to authenticated using (public.ch_membro(filial)) with check (public.ch_membro(filial));
create policy sv_mar_ver on public.sv_marcacoes for select to authenticated using (public.ch_membro(filial));
create policy sv_mar_grava on public.sv_marcacoes for insert to authenticated with check (public.ch_membro(filial) and criado_por = auth.uid());
-- sem update/delete em sv_marcacoes: o histórico não se altera nem se apaga

revoke all on public.sv_config, public.sv_marcacoes from anon;
grant select, insert, update on public.sv_config to authenticated;
grant select, insert on public.sv_marcacoes to authenticated;
