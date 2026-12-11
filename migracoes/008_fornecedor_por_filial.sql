-- =====================================================================
--  Atualização 008: o mesmo fornecedor (mesmo CNPJ) pode ser cadastrado
--  em filiais diferentes, cada um com seu valor e vencimento. Continua
--  bloqueado repetir o CNPJ na mesma filial (ou duas vezes em "Todas").
--    npm run migrar8:local
--    npm run migrar8:remoto
-- =====================================================================
DROP INDEX fornecedores_cnpj_uk;
CREATE UNIQUE INDEX fornecedores_cnpj_filial_uk ON fornecedores(cnpj, IFNULL(filial_id, '')) WHERE cnpj IS NOT NULL;
