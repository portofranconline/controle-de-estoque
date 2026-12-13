-- =====================================================================
-- 10 · CONFERÊNCIA DE FERRAMENTAS (ajuste do 09)
-- Momentos novos: "entrada" (ao entrar, manhã) e "saida" (ao sair, fim da tarde).
-- Turno deixa de ser obrigatório. Os registros antigos continuam válidos. Nada é apagado.
-- Sistema INDEPENDENTE: só mexe em tabelas ch_*. Pode rodar de novo sem problema.
-- =====================================================================

alter table public.ch_registros drop constraint if exists ch_registros_momento_check;
alter table public.ch_registros add constraint ch_registros_momento_check
  check (momento in ('antes','depois','entrada','saida'));

alter table public.ch_registros drop constraint if exists ch_registros_turno_check;
alter table public.ch_registros alter column turno drop not null;
