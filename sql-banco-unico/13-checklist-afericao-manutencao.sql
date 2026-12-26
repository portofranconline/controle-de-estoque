-- =====================================================================
-- 13 · CHECKLIST: agenda do papel filtrante, aferição de bombas e visitas do técnico
-- Sistema INDEPENDENTE: só mexe em sv_* e no bucket "servico". Precisa do SQL 09 (ch_membro) e do 12.
-- Nada é apagado. Pode rodar de novo sem problema.
-- =====================================================================

-- 1) Agenda do papel filtrante e lista de bombas (editáveis por filial)
alter table public.sv_config add column if not exists agenda jsonb not null default '{}'::jsonb;  -- {"papel": ["2027-01-05", ...]}
alter table public.sv_config add column if not exists bombas jsonb not null default '[]'::jsonb;  -- ["Bomba 1 - Gasolina", ...]

-- 2) Aferições de bombas (uma por execução; histórico, não se altera)
create table if not exists public.sv_afericoes (
  id          uuid primary key,
  filial      text not null references public.filiais(codigo),
  criado_em   timestamptz not null default now(),
  criado_por  uuid not null default auth.uid(),
  dia         date not null,
  nome        text not null,                 -- quem fez
  bombas      jsonb not null default '[]'::jsonb,  -- [{nome, valor, vazamento, fotos:[path]}]
  obs         text not null default ''
);
create index if not exists sv_afericoes_filial_idx on public.sv_afericoes (filial, dia);

-- 3) Visitas do técnico / manutenções (o que foi mexido, quando, por quem, com fotos)
create table if not exists public.sv_manutencoes (
  id          uuid primary key,
  filial      text not null references public.filiais(codigo),
  criado_em   timestamptz not null default now(),
  criado_por  uuid not null default auth.uid(),
  dia         date not null,
  hora_br     text,
  tecnico     text not null,
  bomba       text not null default '',
  servico     text not null,                 -- o que foi feito / trocado / mexido
  afericao_id uuid references public.sv_afericoes(id),
  fotos       jsonb not null default '[]'::jsonb  -- [path]
);
create index if not exists sv_manutencoes_filial_idx on public.sv_manutencoes (filial, dia);

alter table public.sv_afericoes enable row level security;
alter table public.sv_manutencoes enable row level security;

drop policy if exists sv_afe_ver on public.sv_afericoes;
drop policy if exists sv_afe_grava on public.sv_afericoes;
drop policy if exists sv_man_ver on public.sv_manutencoes;
drop policy if exists sv_man_grava on public.sv_manutencoes;

create policy sv_afe_ver on public.sv_afericoes for select to authenticated using (public.ch_membro(filial));
create policy sv_afe_grava on public.sv_afericoes for insert to authenticated with check (public.ch_membro(filial) and criado_por = auth.uid());
create policy sv_man_ver on public.sv_manutencoes for select to authenticated using (public.ch_membro(filial));
create policy sv_man_grava on public.sv_manutencoes for insert to authenticated with check (public.ch_membro(filial) and criado_por = auth.uid());
-- sem update/delete: aferição e manutenção registradas não se alteram nem se apagam

revoke all on public.sv_afericoes, public.sv_manutencoes from anon;
grant select, insert on public.sv_afericoes, public.sv_manutencoes to authenticated;

-- 4) Fotos (bucket privado; o caminho começa pelo código da filial)
insert into storage.buckets (id, name, public) values ('servico', 'servico', false)
on conflict (id) do nothing;

drop policy if exists sv_fotos_enviar on storage.objects;
create policy sv_fotos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'servico' and public.ch_membro((storage.foldername(name))[1]));
drop policy if exists sv_fotos_ver on storage.objects;
create policy sv_fotos_ver on storage.objects for select to authenticated
  using (bucket_id = 'servico' and public.ch_membro((storage.foldername(name))[1]));
