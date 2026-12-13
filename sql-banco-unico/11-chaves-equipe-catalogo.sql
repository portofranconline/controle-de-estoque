-- =====================================================================
-- 11 · CONFERÊNCIA DE FERRAMENTAS: equipe, assinatura e catálogo de fotos
-- Sistema INDEPENDENTE: só mexe em tabelas ch_*. Pode rodar de novo sem problema.
-- Nada é apagado. Os registros antigos continuam como estão.
-- =====================================================================

-- 1) Equipe (colaboradores que conferem) guardada junto da lista de ferramentas da filial
alter table public.ch_config add column if not exists colaboradores jsonb not null default '[]'::jsonb;

-- 2) Assinatura de quem conferiu (imagem pequena, em texto)
alter table public.ch_registros add column if not exists assinatura text;

-- 3) Catálogo de ferramentas: nome -> foto. Quando alguém digita o nome, a foto aparece sozinha.
create table if not exists public.ch_catalogo (
  nome_chave      text primary key,                    -- nome sem acento e minúsculo
  nome            text not null,                       -- nome como foi escrito
  foto            text,
  atualizado_em   timestamptz not null default now(),
  atualizado_por  uuid default auth.uid()
);

alter table public.ch_catalogo enable row level security;
drop policy if exists ch_cat_ver on public.ch_catalogo;
drop policy if exists ch_cat_grava on public.ch_catalogo;
drop policy if exists ch_cat_atualiza on public.ch_catalogo;
create policy ch_cat_ver on public.ch_catalogo for select to authenticated
  using (exists (select 1 from public.membros m where m.user_id = auth.uid()));
create policy ch_cat_grava on public.ch_catalogo for insert to authenticated
  with check (exists (select 1 from public.membros m where m.user_id = auth.uid()) and atualizado_por = auth.uid());
create policy ch_cat_atualiza on public.ch_catalogo for update to authenticated
  using (exists (select 1 from public.membros m where m.user_id = auth.uid()))
  with check (exists (select 1 from public.membros m where m.user_id = auth.uid()) and atualizado_por = auth.uid());
revoke all on public.ch_catalogo from anon;
grant select, insert, update on public.ch_catalogo to authenticated;
