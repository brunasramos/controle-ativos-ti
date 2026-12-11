-- =====================================================================
--  Atualização 007: cadastro de fornecedores (internet, sistemas,
--  câmeras, telefonia…), com valor, vencimento da mensalidade e contrato.
--    npm run migrar7:local
--    npm run migrar7:remoto
-- =====================================================================
CREATE TABLE fornecedores (
  id              TEXT PRIMARY KEY,
  nome            TEXT NOT NULL,
  cnpj            TEXT CHECK (cnpj IS NULL OR length(cnpj) IN (11, 14)),   -- só dígitos (CNPJ, ou CPF de autônomo)
  servico         TEXT,                                                    -- internet, sistema, cameras…
  filial_id       TEXT REFERENCES filiais(id),                             -- vazio: atende a empresa toda
  contato         TEXT,
  telefone        TEXT,
  email           TEXT,
  site            TEXT,
  valor           REAL CHECK (valor IS NULL OR valor >= 0),                -- valor de cada cobrança
  periodicidade   TEXT NOT NULL DEFAULT 'mensal' CHECK (periodicidade IN ('mensal','bimestral','trimestral','semestral','anual')),
  dia_vencimento  INTEGER CHECK (dia_vencimento IS NULL OR dia_vencimento BETWEEN 1 AND 31),
  mes_referencia  INTEGER CHECK (mes_referencia IS NULL OR mes_referencia BETWEEN 1 AND 12), -- um mês em que vence (fora do mensal)
  contrato_inicio TEXT,
  contrato_fim    TEXT,
  ativo           INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0,1)),
  observacoes     TEXT,
  criado_em       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  atualizado_em   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX fornecedores_cnpj_uk ON fornecedores(cnpj) WHERE cnpj IS NOT NULL;
CREATE INDEX fornecedores_filial_idx ON fornecedores(filial_id);

CREATE VIEW vw_fornecedores AS
SELECT fo.*, fi.nome AS filial
  FROM fornecedores fo
  LEFT JOIN filiais fi ON fi.id = fo.filial_id;
