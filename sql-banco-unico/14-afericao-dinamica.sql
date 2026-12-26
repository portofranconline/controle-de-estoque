-- =====================================================================
-- 14 · AFERIÇÃO DINÂMICA: medidas (botões) e itens do checklist editáveis por filial
-- Sistema INDEPENDENTE: só adiciona uma coluna em sv_config. Precisa do SQL 12.
-- Nada é apagado. Pode rodar de novo sem problema.
-- =====================================================================

alter table public.sv_config add column if not exists afericao jsonb not null default '{}'::jsonb;
-- formato: {"medidas":[{"nome":"Rápida - 20 L","valores":[100,...],"aceitos":[-40,0,20]}],
--           "itens":[{"nome":"Lacre - bloco","tipo":"ok_fora"}, {"nome":"Necessidade de calibragem","tipo":"marca"}]}
