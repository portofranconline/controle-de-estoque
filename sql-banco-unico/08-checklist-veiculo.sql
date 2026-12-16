-- =====================================================================
-- 08 · CHECKLIST CARRO DO CLIENTE (termo de empréstimo do veículo)
-- Sistema INDEPENDENTE: só cria objetos cv_* e a pasta de fotos "veiculo".
-- Não altera estoque, metas, checklist de serviços gerais nem logins.
-- Pode rodar de novo sem problema (v2 06/12/2026: motoristas, avisos de atraso, penalidades; v3: fila de espera).
-- =====================================================================

-- 1) Empréstimos (um registro por entrega do carro)
create table if not exists public.cv_emprestimos (
  id            uuid primary key,
  filial        text not null references public.filiais(codigo),
  criado_em     timestamptz not null default now(),
  criado_por    uuid not null default auth.uid(),
  status        text not null default 'aberto' check (status in ('aberto','devolvido')),
  cliente       jsonb not null default '{}'::jsonb,   -- nome, cpf, rg, cnh, placa_caminhao, celular, transportadora, cnpj
  veiculo       jsonb not null default '{}'::jsonb,   -- modelo, placa, km_saida, data, destino, hora_saida, prazo_min, limite
  observacao    text,
  vistoria      jsonb not null default '{}'::jsonb,   -- itens {chave:{st, obs, foto}}, combustivel
  fotos         jsonb not null default '[]'::jsonb,   -- [{tipo, nome, path}]
  aceite        boolean not null default false,       -- cliente leu e aceitou as cláusulas
  assinaturas   jsonb not null default '{}'::jsonb,   -- {motorista: dataURL png, funcionario: dataURL png, funcionario_nome}
  local_data    text,
  devolucao     jsonb,                                -- {em, km, hora, condicao, obs, fotos, funcionario_nome, assinatura, atraso_min}
  devolvido_em  timestamptz
);
create index if not exists cv_emprestimos_filial_data on public.cv_emprestimos (filial, criado_em desc);
-- v2: avisos de atraso comunicados pelo motorista [{comunicado_por, meio, previsto, motivo, recebido_por, em, por}]
alter table public.cv_emprestimos add column if not exists avisos jsonb not null default '[]'::jsonb;
create index if not exists cv_emprestimos_cpf on public.cv_emprestimos (filial, (regexp_replace(cliente->>'cpf', '\D', '', 'g')));

-- v2: histórico permanente de cada motorista (pelo CPF). NÃO é apagado na limpeza de 180 dias.
create table if not exists public.cv_motoristas (
  filial        text not null references public.filiais(codigo),
  cpf           text not null,                        -- só números
  nome          text,
  celular       text,
  transportadora text,
  emprestimos   int not null default 0,
  atrasos       int not null default 0,
  atraso_total_min int not null default 0,
  historico     jsonb not null default '[]'::jsonb,   -- atrasos [{id, saida, em, min, avisou}]
  penalidades   jsonb not null default '[]'::jsonb,   -- [{tipo, obs, funcionario_nome, dias, ate, comunicado, em, por}]
  suspenso_ate  date,
  bloqueado     boolean not null default false,
  atualizado_em timestamptz not null default now(),
  primary key (filial, cpf)
);
alter table public.cv_motoristas enable row level security;
-- v5: cadastro completo do motorista (preenche sozinho pelo CPF) e fotos dos documentos guardadas
alter table public.cv_motoristas add column if not exists dados jsonb not null default '{}'::jsonb;  -- nome, rg, cnh, validade, categoria, celular, placa do caminhão, transportadora, cnpj
alter table public.cv_motoristas add column if not exists docs  jsonb not null default '{}'::jsonb;  -- {"cnh": {"path","em"}, "doc_cavalo": {"path","em"}}

-- 2) Configuração por filial (carro padrão, prazo, cidade)
create table if not exists public.cv_config (
  filial  text primary key references public.filiais(codigo),
  dados   jsonb not null default '{}'::jsonb,
  alterado_em timestamptz not null default now()
);

alter table public.cv_emprestimos enable row level security;
alter table public.cv_config enable row level security;

-- quem está logado no estoque (admin ou operador) e é desta filial
create or replace function public.cv_membro(p_filial text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membros where user_id = auth.uid() and filial = p_filial);
$$;
create or replace function public.cv_admin(p_filial text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.membros where user_id = auth.uid() and filial = p_filial and papel = 'admin');
$$;

-- Leitura: admin vê tudo da filial; os demais veem os abertos e os que eles mesmos fizeram nas últimas 24 h
drop policy if exists cv_ver on public.cv_emprestimos;
create policy cv_ver on public.cv_emprestimos for select to authenticated
  using (public.cv_admin(filial) or (public.cv_membro(filial) and (status = 'aberto' or (criado_por = auth.uid() and criado_em > now() - interval '1 day'))));
-- Gravação: qualquer login da filial registra um empréstimo novo (sempre "aberto", em seu nome)
drop policy if exists cv_criar on public.cv_emprestimos;
create policy cv_criar on public.cv_emprestimos for insert to authenticated
  with check (public.cv_membro(filial) and criado_por = auth.uid() and status = 'aberto' and devolucao is null);
-- Sem update direto (termo assinado não muda). Devolução só pela função cv_devolver.
-- Apagar: só o administrador, e só registros com mais de 180 dias (retenção).
drop policy if exists cv_apagar on public.cv_emprestimos;
create policy cv_apagar on public.cv_emprestimos for delete to authenticated
  using (public.cv_admin(filial) and criado_em < now() - interval '180 days');

drop policy if exists cv_cfg_ver on public.cv_config;
create policy cv_cfg_ver on public.cv_config for select to authenticated using (public.cv_membro(filial));
drop policy if exists cv_cfg_gravar on public.cv_config;
create policy cv_cfg_gravar on public.cv_config for insert to authenticated with check (public.cv_admin(filial));
drop policy if exists cv_cfg_alterar on public.cv_config;
create policy cv_cfg_alterar on public.cv_config for update to authenticated using (public.cv_admin(filial)) with check (public.cv_admin(filial));

grant select, insert, delete on public.cv_emprestimos to authenticated;
grant select, insert, update on public.cv_config to authenticated;
drop policy if exists cv_mot_ver on public.cv_motoristas;
create policy cv_mot_ver on public.cv_motoristas for select to authenticated using (public.cv_membro(filial));
grant select on public.cv_motoristas to authenticated;   -- gravação só pelas funções abaixo

-- cada empréstimo novo soma no histórico do motorista
create or replace function public.cv_emprestimo_novo() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_cpf text := regexp_replace(coalesce(new.cliente->>'cpf', ''), '\D', '', 'g'); v_docs jsonb; v_dados jsonb;
begin
  if v_cpf = '' then return new; end if;
  -- só os campos preenchidos (campo vazio não apaga o que já estava guardado)
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into v_dados from jsonb_each(coalesce(new.cliente, '{}'::jsonb)) where value not in ('""'::jsonb, 'null'::jsonb);
  -- fotos dos documentos deste empréstimo (CNH e documento do cavalo) ficam guardadas no motorista
  select coalesce(jsonb_object_agg(f->>'tipo', jsonb_build_object('path', f->>'path', 'em', now(), 'emprestimo', new.id)), '{}'::jsonb) into v_docs
    from jsonb_array_elements(coalesce(new.fotos, '[]'::jsonb)) f where f->>'tipo' in ('cnh', 'doc_cavalo') and coalesce(f->>'path', '') <> '';
  insert into public.cv_motoristas (filial, cpf, nome, celular, transportadora, emprestimos, dados, docs)
  values (new.filial, v_cpf, new.cliente->>'nome', new.cliente->>'celular', new.cliente->>'transportadora', 1, v_dados, v_docs)
  on conflict (filial, cpf) do update set emprestimos = cv_motoristas.emprestimos + 1, nome = coalesce(nullif(excluded.nome, ''), cv_motoristas.nome),
    celular = coalesce(nullif(excluded.celular, ''), cv_motoristas.celular), transportadora = coalesce(nullif(excluded.transportadora, ''), cv_motoristas.transportadora),
    dados = cv_motoristas.dados || excluded.dados, docs = cv_motoristas.docs || excluded.docs, atualizado_em = now();
  return new;
end $$;
drop trigger if exists cv_emprestimo_novo on public.cv_emprestimos;
create trigger cv_emprestimo_novo after insert on public.cv_emprestimos for each row execute function public.cv_emprestimo_novo();

-- v3: fila de espera do carro
create table if not exists public.cv_fila (
  id            uuid primary key default gen_random_uuid(),
  filial        text not null references public.filiais(codigo),
  criado_em     timestamptz not null default now(),
  criado_por    uuid not null default auth.uid(),
  nome          text,
  cpf           text not null,
  celular       text,
  placa_caminhao text,
  destino       text,
  funcionario_nome text,
  status        text not null default 'aguardando' check (status in ('aguardando','atendido','desistiu')),
  finalizado_em timestamptz,
  emprestimo_id uuid
);
alter table public.cv_fila alter column nome drop not null;
create index if not exists cv_fila_filial on public.cv_fila (filial, status, criado_em);
alter table public.cv_fila enable row level security;
drop policy if exists cv_fila_ver on public.cv_fila;
create policy cv_fila_ver on public.cv_fila for select to authenticated using (public.cv_membro(filial));
drop policy if exists cv_fila_criar on public.cv_fila;
create policy cv_fila_criar on public.cv_fila for insert to authenticated with check (public.cv_membro(filial) and criado_por = auth.uid() and status = 'aguardando');
drop policy if exists cv_fila_mudar on public.cv_fila;
create policy cv_fila_mudar on public.cv_fila for update to authenticated using (public.cv_membro(filial) and status = 'aguardando') with check (public.cv_membro(filial));
grant select, insert, update on public.cv_fila to authenticated;

-- 3) Devolução do veículo (só registros abertos da própria filial)
drop function if exists public.cv_devolver(uuid, jsonb);
create or replace function public.cv_devolver(p_id uuid, p_dados jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare r public.cv_emprestimos; v_atr int;
begin
  select * into r from public.cv_emprestimos where id = p_id for update;
  if not found or not public.cv_membro(r.filial) then raise exception 'Empréstimo não encontrado nesta filial.'; end if;
  if r.status <> 'aberto' then raise exception 'Este empréstimo já foi devolvido.'; end if;
  -- o atraso é calculado aqui no banco (não confia no relógio do celular)
  v_atr := greatest(0, ceil(extract(epoch from (now() - coalesce((r.veiculo->>'limite')::timestamptz, r.criado_em + interval '1 hour'))) / 60))::int;
  update public.cv_emprestimos
     set status = 'devolvido', devolvido_em = now(),
         devolucao = coalesce(p_dados, '{}'::jsonb) || jsonb_build_object('em', now(), 'por', auth.uid(), 'atraso_min', v_atr)
   where id = p_id;
  if v_atr > 0 then
    update public.cv_motoristas
       set atrasos = atrasos + 1, atraso_total_min = atraso_total_min + v_atr, atualizado_em = now(),
           historico = historico || jsonb_build_array(jsonb_build_object('id', r.id, 'saida', r.criado_em, 'em', now(), 'min', v_atr, 'avisou', jsonb_array_length(r.avisos) > 0))
     where filial = r.filial and cpf = regexp_replace(coalesce(r.cliente->>'cpf', ''), '\D', '', 'g');
  end if;
  return v_atr;
end $$;
grant execute on function public.cv_devolver(uuid, jsonb) to authenticated;

-- v7: o carro foi pego por outro motorista (novo empréstimo com a mesma placa). Encerra o empréstimo
-- atrasado SEM vistoria de volta (marca devolucao.auto). O atraso continua no histórico do motorista.
create or replace function public.cv_encerrar_substituido(p_placa text, p_novo uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_fil text; v_pl text := upper(regexp_replace(coalesce(p_placa, ''), '[^A-Za-z0-9]', '', 'g')); r public.cv_emprestimos; v_n int := 0; v_atr int;
begin
  select filial into v_fil from public.cv_emprestimos where id = p_novo;
  if v_fil is null or not public.cv_membro(v_fil) then raise exception 'Empréstimo não encontrado nesta filial.'; end if;
  if v_pl = '' then return 0; end if;
  for r in select * from public.cv_emprestimos
           where filial = v_fil and status = 'aberto' and id <> p_novo
             and upper(regexp_replace(coalesce(veiculo->>'placa', ''), '[^A-Za-z0-9]', '', 'g')) = v_pl
           for update
  loop
    v_atr := greatest(0, ceil(extract(epoch from (now() - coalesce((r.veiculo->>'limite')::timestamptz, r.criado_em + interval '1 hour'))) / 60))::int;
    update public.cv_emprestimos
       set status = 'devolvido', devolvido_em = now(),
           devolucao = jsonb_build_object('auto', true, 'motivo', 'Carro pego por outro empréstimo', 'substituido_por', p_novo,
                                          'em', now(), 'por', auth.uid(), 'atraso_min', v_atr)
     where id = r.id;
    if v_atr > 0 then
      update public.cv_motoristas
         set atrasos = atrasos + 1, atraso_total_min = atraso_total_min + v_atr, atualizado_em = now(),
             historico = historico || jsonb_build_array(jsonb_build_object('id', r.id, 'saida', r.criado_em, 'em', now(), 'min', v_atr, 'avisou', jsonb_array_length(r.avisos) > 0))
       where filial = r.filial and cpf = regexp_replace(coalesce(r.cliente->>'cpf', ''), '\D', '', 'g');
    end if;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
grant execute on function public.cv_encerrar_substituido(text, uuid) to authenticated;

-- v9: cancelar registro ATRASADO que não foi finalizado (não apaga: fica como 'cancelado' com motivo).
-- Não conta como atraso no histórico do motorista.
alter table public.cv_emprestimos add column if not exists cancelado jsonb;
alter table public.cv_emprestimos drop constraint if exists cv_emprestimos_status_check;
alter table public.cv_emprestimos add constraint cv_emprestimos_status_check check (status in ('aberto','devolvido','cancelado'));
create or replace function public.cv_cancelar_atrasado(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare r public.cv_emprestimos;
begin
  select * into r from public.cv_emprestimos where id = p_id for update;
  if not found or not public.cv_membro(r.filial) then raise exception 'Empréstimo não encontrado nesta filial.'; end if;
  if r.status <> 'aberto' then raise exception 'Só dá para cancelar um empréstimo que ainda está na rua.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Informe o motivo do cancelamento.'; end if;
  if coalesce((r.veiculo->>'limite')::timestamptz, r.criado_em + interval '1 hour') > now() then
    raise exception 'Só dá para cancelar registro atrasado (depois do prazo).';
  end if;
  update public.cv_emprestimos
     set status = 'cancelado', cancelado = jsonb_build_object('em', now(), 'por', auth.uid(), 'motivo', trim(p_motivo))
   where id = p_id;
end $$;
grant execute on function public.cv_cancelar_atrasado(uuid, text) to authenticated;

-- v2: motorista avisou que vai atrasar (qualquer login da filial registra, só em empréstimo aberto)
create or replace function public.cv_aviso_atraso(p_id uuid, p_dados jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r public.cv_emprestimos;
begin
  select * into r from public.cv_emprestimos where id = p_id for update;
  if not found or not public.cv_membro(r.filial) then raise exception 'Empréstimo não encontrado nesta filial.'; end if;
  if r.status <> 'aberto' then raise exception 'Este empréstimo já foi devolvido.'; end if;
  if coalesce(trim(p_dados->>'recebido_por'), '') = '' then raise exception 'Informe quem recebeu o aviso.'; end if;
  update public.cv_emprestimos set avisos = avisos || jsonb_build_array(coalesce(p_dados, '{}'::jsonb) || jsonb_build_object('em', now(), 'por', auth.uid())) where id = p_id;
end $$;
grant execute on function public.cv_aviso_atraso(uuid, jsonb) to authenticated;

-- v2: histórico do motorista pelo CPF (resumo permanente + empréstimos dos últimos 180 dias)
create or replace function public.cv_historico(p_cpf text) returns json
language plpgsql stable security definer set search_path = public as $$
declare v_fil text := public.minha_filial(); v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
begin
  if v_fil is null then raise exception 'Entre no sistema.'; end if;
  return json_build_object(
    'motorista', (select row_to_json(m) from public.cv_motoristas m where m.filial = v_fil and m.cpf = v_cpf),
    'emprestimos', coalesce((select json_agg(json_build_object('id', e.id, 'criado_em', e.criado_em, 'status', e.status, 'limite', e.veiculo->>'limite',
        'placa', e.veiculo->>'placa', 'atraso_min', (e.devolucao->>'atraso_min')::int, 'avisos', jsonb_array_length(e.avisos), 'devolvido_em', e.devolvido_em) order by e.criado_em desc)
      from public.cv_emprestimos e where e.filial = v_fil and regexp_replace(coalesce(e.cliente->>'cpf', ''), '\D', '', 'g') = v_cpf), '[]'::json));
end $$;
grant execute on function public.cv_historico(text) to authenticated;

-- v2: funcionário aplica a penalidade (advertência verbal, suspensão por dias, não emprestar mais)
create or replace function public.cv_penalizar(p_cpf text, p_dados jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_fil text := public.minha_filial(); v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g'); v_tipo text := p_dados->>'tipo';
begin
  if v_fil is null then raise exception 'Entre no sistema.'; end if;
  if v_tipo not in ('advertencia', 'suspensao', 'bloqueio') then raise exception 'Tipo de penalidade inválido.'; end if;
  if coalesce(trim(p_dados->>'funcionario_nome'), '') = '' then raise exception 'Informe o funcionário que aplicou.'; end if;
  insert into public.cv_motoristas (filial, cpf, nome) values (v_fil, v_cpf, p_dados->>'nome') on conflict (filial, cpf) do nothing;
  update public.cv_motoristas
     set penalidades = penalidades || jsonb_build_array(coalesce(p_dados, '{}'::jsonb) || jsonb_build_object('em', now(), 'por', auth.uid())),
         suspenso_ate = case when v_tipo = 'suspensao' then current_date + greatest(1, least(coalesce((p_dados->>'dias')::int, 30), 365)) else suspenso_ate end,
         bloqueado = bloqueado or v_tipo = 'bloqueio', atualizado_em = now()
   where filial = v_fil and cpf = v_cpf;
end $$;
grant execute on function public.cv_penalizar(text, jsonb) to authenticated;

-- v2: só o administrador tira suspensão/bloqueio
create or replace function public.cv_liberar_motorista(p_cpf text, p_obs text) returns void
language plpgsql security definer set search_path = public as $$
declare v_fil text;
begin
  select filial into v_fil from public.membros where user_id = auth.uid() and papel = 'admin' limit 1;
  if v_fil is null then raise exception 'Apenas o administrador.'; end if;
  update public.cv_motoristas set suspenso_ate = null, bloqueado = false, atualizado_em = now(),
         penalidades = penalidades || jsonb_build_array(jsonb_build_object('tipo', 'liberado', 'obs', p_obs, 'em', now(), 'por', auth.uid()))
   where filial = v_fil and cpf = regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  if not found then raise exception 'Motorista não encontrado.'; end if;
end $$;
grant execute on function public.cv_liberar_motorista(text, text) to authenticated;

-- 4) Retenção de 180 dias (6 meses): o administrador apaga os antigos e recebe a lista de fotos para remover da pasta
create or replace function public.cv_limpar_antigos() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_fil text; v_paths jsonb;
begin
  select filial into v_fil from public.membros where user_id = auth.uid() and papel = 'admin' limit 1;
  if v_fil is null then raise exception 'Apenas o administrador.'; end if;
  select coalesce(jsonb_agg(f->>'path'), '[]'::jsonb) into v_paths
    from public.cv_emprestimos e,
         lateral jsonb_array_elements(e.fotos || coalesce(e.devolucao->'fotos', '[]'::jsonb)) f
   where e.filial = v_fil and e.criado_em < now() - interval '180 days' and f ? 'path'
     -- v5: não apaga as fotos de documento que ainda estão guardadas no cadastro do motorista
     and f->>'path' not in (select d.value->>'path' from public.cv_motoristas m, lateral jsonb_each(m.docs) d where m.filial = v_fil and d.value ? 'path');
  delete from public.cv_emprestimos where filial = v_fil and criado_em < now() - interval '180 days';
  delete from public.cv_fila where filial = v_fil and criado_em < now() - interval '180 days';
  return v_paths;
end $$;
grant execute on function public.cv_limpar_antigos() to authenticated;

-- 5) Pasta de fotos (privada). Caminho: <filial>/<id do empréstimo>/<arquivo>.jpg
insert into storage.buckets (id, name, public) values ('veiculo', 'veiculo', false)
  on conflict (id) do nothing;
drop policy if exists cv_fotos_enviar on storage.objects;
create policy cv_fotos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'veiculo' and public.cv_membro((storage.foldername(name))[1]));
drop policy if exists cv_fotos_ver on storage.objects;
create policy cv_fotos_ver on storage.objects for select to authenticated
  using (bucket_id = 'veiculo' and public.cv_membro((storage.foldername(name))[1]));
drop policy if exists cv_fotos_apagar on storage.objects;
create policy cv_fotos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'veiculo' and public.cv_admin((storage.foldername(name))[1]));

-- Conferência: deve mostrar 4 linhas (cv_config, cv_emprestimos, cv_fila e cv_motoristas)
select table_name from information_schema.tables where table_schema = 'public' and table_name like 'cv\_%' order by 1;
