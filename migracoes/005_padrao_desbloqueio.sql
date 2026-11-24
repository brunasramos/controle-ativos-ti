-- =====================================================================
--  Atualização 005: padrão de desbloqueio (desenho com bolinhas do
--  Android) no cadastro de equipamentos. Guarda a ordem dos pontos de
--  1 a 9 (ex.: 14789). Visível só para Administrador e TI.
--    npm run migrar5:local
--    npm run migrar5:remoto
-- =====================================================================
ALTER TABLE equipamentos ADD COLUMN login_padrao TEXT CHECK (login_padrao IS NULL OR (length(login_padrao) BETWEEN 4 AND 9 AND login_padrao NOT GLOB '*[^1-9]*'));
