-- =====================================================================
-- 16 · NOTIFICAÇÃO NO CELULAR DO ADMINISTRADOR (checklist de serviço)
-- Guarda o "endereço" do celular de cada administrador (inscrição de push).
-- Só administradores entram aqui. Sistema INDEPENDENTE: só cria sv_push. Precisa dos SQL 15 e 09.
-- Pode rodar de novo sem problema.
-- =====================================================================

create table if not exists public.sv_push (
  id          uuid primary key default gen_random_uuid(),
  filial      text not null references public.filiais(codigo),
  user_id     uuid not null default auth.uid(),
  endpoint    text not null unique,
  p256dh      text not null,
  auth_key    text not null,
  criado_em   timestamptz not null default now()
);

alter table public.sv_push enable row level security;
drop policy if exists sv_push_ver on public.sv_push;
drop policy if exists sv_push_grava on public.sv_push;
drop policy if exists sv_push_apaga on public.sv_push;
-- só o próprio administrador vê, cadastra e remove o seu celular
create policy sv_push_ver on public.sv_push for select to authenticated using (user_id = auth.uid());
create policy sv_push_grava on public.sv_push for insert to authenticated
  with check (user_id = auth.uid() and public.sv_admin(filial));
create policy sv_push_apaga on public.sv_push for delete to authenticated using (user_id = auth.uid());

revoke all on public.sv_push from anon;
grant select, insert, delete on public.sv_push to authenticated;
