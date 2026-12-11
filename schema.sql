-- =====================================================================
--  CONTROLE DE ATIVOS DE TI — Estrutura do banco (Cloudflare D1 / SQLite)
--  Rodar UMA vez:
--    npm run db:local    -> banco de teste no seu computador
--    npm run db:remoto   -> banco de produção na Cloudflare
-- =====================================================================

-- ---------------------------------------------------------------------
-- USUÁRIOS E SESSÕES
-- ---------------------------------------------------------------------
CREATE TABLE usuarios (
  id          TEXT PRIMARY KEY,
  nome        TEXT NOT NULL,
  email       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  senha_hash  TEXT NOT NULL,
  salt        TEXT NOT NULL,
  perfil      TEXT NOT NULL DEFAULT 'consulta' CHECK (perfil IN ('admin','ti','consulta')),
  ativo       INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0,1)),
  criado_em   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE sessoes (
  token_hash  TEXT PRIMARY KEY,
  usuario_id  TEXT NOT NULL REFERENCES usuarios(id),
  expira_em   TEXT NOT NULL
);
CREATE INDEX sessoes_usuario_idx ON sessoes(usuario_id);

-- ---------------------------------------------------------------------
-- CADASTROS
-- ---------------------------------------------------------------------
CREATE TABLE filiais (
  id             TEXT PRIMARY KEY,
  codigo         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  nome           TEXT NOT NULL,
  cidade         TEXT,
  uf             TEXT,
  responsavel    TEXT,
  ativa          INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0,1)),
  criado_em      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  atualizado_em  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE categorias (
  id             TEXT PRIMARY KEY,
  nome           TEXT NOT NULL UNIQUE COLLATE NOCASE,
  usa_imei       INTEGER NOT NULL DEFAULT 0 CHECK (usa_imei IN (0,1)),
  usa_linha      INTEGER NOT NULL DEFAULT 0 CHECK (usa_linha IN (0,1)),
  usa_vpn        INTEGER NOT NULL DEFAULT 0 CHECK (usa_vpn IN (0,1)),
  ativa         INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0,1)),
  criado_em      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  atualizado_em  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE funcionarios (
  id                 TEXT PRIMARY KEY,
  matricula          TEXT NOT NULL UNIQUE COLLATE NOCASE,
  nome               TEXT NOT NULL,
  cpf                TEXT UNIQUE CHECK (cpf IS NULL OR (length(cpf) = 11 AND cpf NOT GLOB '*[^0-9]*')),
  departamento       TEXT,
  cargo              TEXT,
  filial_id          TEXT NOT NULL REFERENCES filiais(id),
  data_admissao      TEXT,
  data_desligamento  TEXT,
  status             TEXT NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo','desligado')),
  criado_em          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  atualizado_em      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK ((status = 'desligado') = (data_desligamento IS NOT NULL))
);
CREATE INDEX funcionarios_filial_idx ON funcionarios(filial_id);

CREATE TABLE equipamentos (
  id               TEXT PRIMARY KEY,
  patrimonio       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  categoria_id     TEXT NOT NULL REFERENCES categorias(id),
  descricao        TEXT NOT NULL,
  fabricante       TEXT,
  numero_serie     TEXT COLLATE NOCASE,
  imei             TEXT CHECK (imei IS NULL OR (length(imei) = 15 AND imei NOT GLOB '*[^0-9]*')),
  numero_telefone  TEXT,
  operadora        TEXT,
  login_usuario    TEXT,   -- e-mail ou login da conta configurada no equipamento
  login_senha      TEXT,   -- senha dessa conta (visível só para Administrador e TI)
  login_padrao     TEXT CHECK (login_padrao IS NULL OR (length(login_padrao) BETWEEN 4 AND 9 AND login_padrao NOT GLOB '*[^1-9]*')),  -- padrão de desbloqueio Android (pontos 1 a 9)
  vpn_instalada    INTEGER CHECK (vpn_instalada IS NULL OR vpn_instalada IN (0,1)),  -- só nas categorias que usam VPN
  data_aquisicao   TEXT,
  nota_fiscal      TEXT,
  valor_aquisicao  REAL CHECK (valor_aquisicao IS NULL OR valor_aquisicao >= 0),
  conservacao      TEXT NOT NULL DEFAULT 'bom' CHECK (conservacao IN ('novo','bom','regular','ruim','inservivel')),
  observacoes      TEXT,
  -- Situação atual (alterada somente pelas movimentações)
  status           TEXT NOT NULL DEFAULT 'disponivel'
                   CHECK (status IN ('disponivel','em_uso','manutencao','em_transferencia','devolvido','baixado')),
  filial_id        TEXT NOT NULL REFERENCES filiais(id),
  funcionario_id   TEXT REFERENCES funcionarios(id),
  baixa_data       TEXT,
  baixa_motivo     TEXT,
  baixa_por        TEXT REFERENCES usuarios(id),
  criado_em        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  atualizado_em    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  -- Em uso exige responsável; disponível/devolvido/baixado não podem ter responsável
  CHECK (
       (status = 'em_uso' AND funcionario_id IS NOT NULL)
    OR status IN ('manutencao','em_transferencia')
    OR (status IN ('disponivel','devolvido','baixado') AND funcionario_id IS NULL)
  ),
  CHECK ((status = 'baixado') = (baixa_data IS NOT NULL))
);
CREATE UNIQUE INDEX equipamentos_serie_uk ON equipamentos(numero_serie) WHERE numero_serie IS NOT NULL;
CREATE UNIQUE INDEX equipamentos_imei_uk  ON equipamentos(imei)         WHERE imei IS NOT NULL;
CREATE INDEX equipamentos_filial_idx      ON equipamentos(filial_id);
CREATE INDEX equipamentos_func_idx        ON equipamentos(funcionario_id);
CREATE INDEX equipamentos_status_idx      ON equipamentos(status);

-- ---------------------------------------------------------------------
-- MOVIMENTAÇÕES (histórico permanente)
-- ---------------------------------------------------------------------
-- Cada registro = um período de responsabilidade (entrega -> devolução)
CREATE TABLE vinculos (
  id                     TEXT PRIMARY KEY,
  termo_numero           INTEGER NOT NULL UNIQUE,
  equipamento_id         TEXT NOT NULL REFERENCES equipamentos(id),
  funcionario_id         TEXT NOT NULL REFERENCES funcionarios(id),
  filial_id              TEXT NOT NULL REFERENCES filiais(id),
  data_entrega           TEXT NOT NULL,
  entregue_por           TEXT REFERENCES usuarios(id),
  conservacao_entrega    TEXT NOT NULL,
  obs_entrega            TEXT,
  termo_assinado         INTEGER NOT NULL DEFAULT 0 CHECK (termo_assinado IN (0,1)),
  data_devolucao         TEXT,
  recebido_por           TEXT REFERENCES usuarios(id),
  conservacao_devolucao  TEXT,
  obs_devolucao          TEXT,
  status_apos_devolucao  TEXT,
  CHECK (data_devolucao IS NULL OR (conservacao_devolucao IS NOT NULL AND status_apos_devolucao IS NOT NULL)),
  CHECK (data_devolucao IS NULL OR data_devolucao >= data_entrega)
);
-- REGRA 1: um equipamento nunca tem dois responsáveis ao mesmo tempo
CREATE UNIQUE INDEX vinculo_aberto_por_equipamento ON vinculos(equipamento_id) WHERE data_devolucao IS NULL;
CREATE INDEX vinculos_func_idx ON vinculos(funcionario_id);

CREATE TABLE transferencias (
  id                   TEXT PRIMARY KEY,
  equipamento_id       TEXT NOT NULL REFERENCES equipamentos(id),
  filial_origem_id     TEXT NOT NULL REFERENCES filiais(id),
  filial_destino_id    TEXT NOT NULL REFERENCES filiais(id),
  funcionario_id       TEXT REFERENCES funcionarios(id),
  status_anterior      TEXT NOT NULL,
  data_envio           TEXT NOT NULL,
  enviado_por          TEXT REFERENCES usuarios(id),
  observacoes          TEXT,
  status               TEXT NOT NULL DEFAULT 'em_transito' CHECK (status IN ('em_transito','recebida','cancelada')),
  data_recebimento     TEXT,
  recebido_por         TEXT REFERENCES usuarios(id),
  obs_recebimento      TEXT,
  data_cancelamento    TEXT,
  cancelado_por        TEXT REFERENCES usuarios(id),
  motivo_cancelamento  TEXT,
  CHECK (filial_origem_id <> filial_destino_id)
);
CREATE UNIQUE INDEX transferencia_aberta_por_equipamento ON transferencias(equipamento_id) WHERE status = 'em_transito';

CREATE TABLE manutencoes (
  id               TEXT PRIMARY KEY,
  equipamento_id   TEXT NOT NULL REFERENCES equipamentos(id),
  status_anterior  TEXT NOT NULL,
  data_envio       TEXT NOT NULL,
  enviado_por      TEXT REFERENCES usuarios(id),
  motivo           TEXT NOT NULL,
  fornecedor       TEXT,
  data_retorno     TEXT,
  recebido_por     TEXT REFERENCES usuarios(id),
  solucao          TEXT,
  custo            REAL CHECK (custo IS NULL OR custo >= 0)
);
CREATE UNIQUE INDEX manutencao_aberta_por_equipamento ON manutencoes(equipamento_id) WHERE data_retorno IS NULL;

-- ---------------------------------------------------------------------
-- LINHAS TELEFÔNICAS E CHIPS
-- ---------------------------------------------------------------------
CREATE TABLE linhas (
  id              TEXT PRIMARY KEY,
  numero          TEXT NOT NULL UNIQUE,
  numero_chip     TEXT,
  iccid           TEXT UNIQUE,
  operadora       TEXT NOT NULL,
  plano           TEXT,
  filial_id       TEXT REFERENCES filiais(id),
  funcionario_id  TEXT REFERENCES funcionarios(id),
  aparelho_id     TEXT REFERENCES equipamentos(id),
  status          TEXT NOT NULL DEFAULT 'disponivel' CHECK (status IN ('disponivel','ativa','suspensa','cancelada')),
  observacoes     TEXT,
  alterado_por    TEXT,
  criado_em       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  atualizado_em   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (NOT (status IN ('disponivel','cancelada') AND funcionario_id IS NOT NULL))
);

CREATE TABLE linhas_historico (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  linha_id        TEXT NOT NULL REFERENCES linhas(id),
  evento          TEXT NOT NULL,
  status          TEXT NOT NULL,
  funcionario_id  TEXT REFERENCES funcionarios(id),
  aparelho_id     TEXT REFERENCES equipamentos(id),
  filial_id       TEXT REFERENCES filiais(id),
  iccid           TEXT,
  numero_chip     TEXT,
  operadora       TEXT,
  plano           TEXT,
  usuario_id      TEXT,
  ocorrido_em     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX linhas_historico_linha_idx ON linhas_historico(linha_id);

-- ---------------------------------------------------------------------
-- AUDITORIA
-- ---------------------------------------------------------------------
CREATE TABLE auditoria (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  tabela            TEXT NOT NULL,
  registro_id       TEXT,
  operacao          TEXT NOT NULL,
  usuario_id        TEXT,
  usuario_nome      TEXT,
  dados_anteriores  TEXT,
  dados_novos       TEXT,
  ocorrido_em       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX auditoria_registro_idx ON auditoria(tabela, registro_id);

-- ---------------------------------------------------------------------
-- TRAVAS: histórico nunca é apagado
-- ---------------------------------------------------------------------
CREATE TRIGGER vinculos_sem_exclusao BEFORE DELETE ON vinculos
BEGIN SELECT RAISE(ABORT, 'Entregas e devoluções fazem parte do histórico e não podem ser excluídas.'); END;

CREATE TRIGGER transferencias_sem_exclusao BEFORE DELETE ON transferencias
BEGIN SELECT RAISE(ABORT, 'Transferências fazem parte do histórico e não podem ser excluídas.'); END;

CREATE TRIGGER manutencoes_sem_exclusao BEFORE DELETE ON manutencoes
BEGIN SELECT RAISE(ABORT, 'Manutenções fazem parte do histórico e não podem ser excluídas.'); END;

CREATE TRIGGER linhas_sem_exclusao BEFORE DELETE ON linhas
BEGIN SELECT RAISE(ABORT, 'Linhas não podem ser excluídas. Use o status Cancelada.'); END;

CREATE TRIGGER linhas_historico_sem_exclusao BEFORE DELETE ON linhas_historico
BEGIN SELECT RAISE(ABORT, 'O histórico de linhas não pode ser excluído.'); END;

CREATE TRIGGER auditoria_sem_exclusao BEFORE DELETE ON auditoria
BEGIN SELECT RAISE(ABORT, 'A auditoria não pode ser alterada.'); END;

CREATE TRIGGER auditoria_sem_alteracao BEFORE UPDATE ON auditoria
BEGIN SELECT RAISE(ABORT, 'A auditoria não pode ser alterada.'); END;

-- REGRA 5: equipamento com histórico não pode ser excluído (usar baixa)
CREATE TRIGGER equipamentos_sem_exclusao BEFORE DELETE ON equipamentos
WHEN EXISTS (SELECT 1 FROM vinculos         WHERE equipamento_id = OLD.id)
  OR EXISTS (SELECT 1 FROM transferencias   WHERE equipamento_id = OLD.id)
  OR EXISTS (SELECT 1 FROM manutencoes      WHERE equipamento_id = OLD.id)
  OR EXISTS (SELECT 1 FROM linhas_historico WHERE aparelho_id    = OLD.id)
BEGIN SELECT RAISE(ABORT, 'Este equipamento possui histórico e não pode ser excluído. Utilize a baixa patrimonial.'); END;

CREATE TRIGGER funcionarios_sem_exclusao BEFORE DELETE ON funcionarios
WHEN EXISTS (SELECT 1 FROM vinculos         WHERE funcionario_id = OLD.id)
  OR EXISTS (SELECT 1 FROM linhas_historico WHERE funcionario_id = OLD.id)
BEGIN SELECT RAISE(ABORT, 'Este funcionário possui histórico e não pode ser excluído. Utilize o desligamento.'); END;

-- Histórico automático das linhas (troca de chip, responsável, aparelho, status)
CREATE TRIGGER linhas_historico_cadastro AFTER INSERT ON linhas
BEGIN
  INSERT INTO linhas_historico (linha_id, evento, status, funcionario_id, aparelho_id, filial_id, iccid, numero_chip, operadora, plano, usuario_id)
  VALUES (NEW.id, 'Cadastro', NEW.status, NEW.funcionario_id, NEW.aparelho_id, NEW.filial_id, NEW.iccid, NEW.numero_chip, NEW.operadora, NEW.plano, NEW.alterado_por);
END;

CREATE TRIGGER linhas_historico_alteracao AFTER UPDATE ON linhas
WHEN NEW.status IS NOT OLD.status OR NEW.funcionario_id IS NOT OLD.funcionario_id
  OR NEW.aparelho_id IS NOT OLD.aparelho_id OR NEW.filial_id IS NOT OLD.filial_id
  OR NEW.iccid IS NOT OLD.iccid OR NEW.numero_chip IS NOT OLD.numero_chip
  OR NEW.operadora IS NOT OLD.operadora OR NEW.plano IS NOT OLD.plano
BEGIN
  INSERT INTO linhas_historico (linha_id, evento, status, funcionario_id, aparelho_id, filial_id, iccid, numero_chip, operadora, plano, usuario_id)
  VALUES (NEW.id,
    CASE
      WHEN NEW.iccid IS NOT OLD.iccid OR NEW.numero_chip IS NOT OLD.numero_chip THEN 'Troca de chip'
      WHEN NEW.funcionario_id IS NOT OLD.funcionario_id THEN 'Troca de responsável'
      WHEN NEW.aparelho_id IS NOT OLD.aparelho_id THEN 'Troca de aparelho'
      WHEN NEW.status IS NOT OLD.status THEN 'Mudança de status'
      WHEN NEW.filial_id IS NOT OLD.filial_id THEN 'Mudança de filial'
      ELSE 'Alteração de plano/operadora'
    END,
    NEW.status, NEW.funcionario_id, NEW.aparelho_id, NEW.filial_id, NEW.iccid, NEW.numero_chip, NEW.operadora, NEW.plano, NEW.alterado_por);
END;

-- ---------------------------------------------------------------------
-- VIEWS (consultas prontas)
-- ---------------------------------------------------------------------
CREATE VIEW vw_equipamentos AS
SELECT e.*,
       c.nome AS categoria, c.usa_imei, c.usa_linha,
       fi.codigo AS filial_codigo, fi.nome AS filial,
       f.matricula AS funcionario_matricula, f.nome AS funcionario, f.status AS funcionario_status,
       v.id AS vinculo_id, v.data_entrega, v.termo_numero, v.termo_assinado
  FROM equipamentos e
  JOIN categorias c ON c.id = e.categoria_id
  JOIN filiais fi   ON fi.id = e.filial_id
  LEFT JOIN funcionarios f ON f.id = e.funcionario_id
  LEFT JOIN vinculos v     ON v.equipamento_id = e.id AND v.data_devolucao IS NULL;

CREATE VIEW vw_funcionarios AS
SELECT f.*, fi.nome AS filial, fi.codigo AS filial_codigo,
       (SELECT COUNT(*) FROM equipamentos e WHERE e.funcionario_id = f.id) AS qtd_equipamentos,
       (SELECT COUNT(*) FROM linhas l WHERE l.funcionario_id = f.id AND l.status <> 'cancelada') AS qtd_linhas
  FROM funcionarios f
  JOIN filiais fi ON fi.id = f.filial_id;

CREATE VIEW vw_vinculos AS
SELECT v.*,
       e.patrimonio, e.descricao AS equipamento, e.fabricante, e.numero_serie, e.imei,
       e.numero_telefone, e.login_usuario,
       (SELECT group_concat(l.numero, ', ') FROM linhas l WHERE l.aparelho_id = e.id AND l.status <> 'cancelada') AS linhas_numeros,
       c.nome AS categoria,
       f.matricula, f.nome AS funcionario, f.cpf, f.cargo, f.departamento, f.status AS funcionario_status,
       fi.nome AS filial,
       ue.nome AS entregue_por_nome, ur.nome AS recebido_por_nome
  FROM vinculos v
  JOIN equipamentos e ON e.id = v.equipamento_id
  JOIN categorias c   ON c.id = e.categoria_id
  JOIN funcionarios f ON f.id = v.funcionario_id
  JOIN filiais fi     ON fi.id = v.filial_id
  LEFT JOIN usuarios ue ON ue.id = v.entregue_por
  LEFT JOIN usuarios ur ON ur.id = v.recebido_por;

CREATE VIEW vw_transferencias AS
SELECT t.*,
       e.patrimonio, e.descricao AS equipamento,
       fo.nome AS filial_origem, fd.nome AS filial_destino,
       f.nome AS funcionario,
       ue.nome AS enviado_por_nome, ur.nome AS recebido_por_nome
  FROM transferencias t
  JOIN equipamentos e ON e.id = t.equipamento_id
  JOIN filiais fo ON fo.id = t.filial_origem_id
  JOIN filiais fd ON fd.id = t.filial_destino_id
  LEFT JOIN funcionarios f ON f.id = t.funcionario_id
  LEFT JOIN usuarios ue ON ue.id = t.enviado_por
  LEFT JOIN usuarios ur ON ur.id = t.recebido_por;

-- Linha do tempo única de todas as movimentações
CREATE VIEW vw_movimentacoes AS
SELECT m.*,
       e.patrimonio, e.descricao AS equipamento, e.categoria_id, c.nome AS categoria,
       f.nome AS funcionario, f.matricula,
       fo.nome AS filial, fd.nome AS filial_destino,
       u.nome AS usuario
  FROM (
    -- O D1 aceita no máximo 5 partes num UNION: por isso 2 grupos de 4
    SELECT * FROM (
    SELECT v.id AS referencia_id, v.equipamento_id, v.data_entrega AS data, 'Entrega' AS tipo,
           v.funcionario_id, v.filial_id, NULL AS filial_destino_id, v.obs_entrega AS observacoes, v.entregue_por AS usuario_id
      FROM vinculos v
    UNION ALL
    SELECT v.id, v.equipamento_id, v.data_devolucao, 'Devolução', v.funcionario_id, v.filial_id, NULL, v.obs_devolucao, v.recebido_por
      FROM vinculos v WHERE v.data_devolucao IS NOT NULL
    UNION ALL
    SELECT t.id, t.equipamento_id, t.data_envio, 'Transferência enviada', t.funcionario_id, t.filial_origem_id, t.filial_destino_id, t.observacoes, t.enviado_por
      FROM transferencias t
    UNION ALL
    SELECT t.id, t.equipamento_id, t.data_recebimento, 'Transferência recebida', t.funcionario_id, t.filial_origem_id, t.filial_destino_id, t.obs_recebimento, t.recebido_por
      FROM transferencias t WHERE t.status = 'recebida'
    )
    UNION ALL
    SELECT * FROM (
    SELECT t.id, t.equipamento_id, t.data_cancelamento, 'Transferência cancelada', t.funcionario_id, t.filial_origem_id, t.filial_destino_id, t.motivo_cancelamento, t.cancelado_por
      FROM transferencias t WHERE t.status = 'cancelada'
    UNION ALL
    SELECT mt.id, mt.equipamento_id, mt.data_envio, 'Envio para manutenção', NULL, NULL, NULL, mt.motivo, mt.enviado_por
      FROM manutencoes mt
    UNION ALL
    SELECT mt.id, mt.equipamento_id, mt.data_retorno, 'Retorno de manutenção', NULL, NULL, NULL, mt.solucao, mt.recebido_por
      FROM manutencoes mt WHERE mt.data_retorno IS NOT NULL
    UNION ALL
    SELECT eq.id, eq.id, eq.baixa_data, 'Baixa patrimonial', NULL, eq.filial_id, NULL, eq.baixa_motivo, eq.baixa_por
      FROM equipamentos eq WHERE eq.status = 'baixado'
    )
  ) m
  JOIN equipamentos e ON e.id = m.equipamento_id
  JOIN categorias c   ON c.id = e.categoria_id
  LEFT JOIN funcionarios f ON f.id = m.funcionario_id
  LEFT JOIN filiais fo     ON fo.id = m.filial_id
  LEFT JOIN filiais fd     ON fd.id = m.filial_destino_id
  LEFT JOIN usuarios u     ON u.id = m.usuario_id;

-- REGRAS 4 e 10: desligados com equipamentos ainda não devolvidos
CREATE VIEW vw_pendencias_devolucao AS
SELECT f.id AS funcionario_id, f.matricula, f.nome AS funcionario, f.data_desligamento,
       fi.nome AS filial,
       e.id AS equipamento_id, e.patrimonio, e.descricao AS equipamento, e.conservacao, e.status,
       c.nome AS categoria,
       v.data_entrega, v.termo_numero
  FROM vinculos v
  JOIN funcionarios f ON f.id = v.funcionario_id
  JOIN filiais fi     ON fi.id = f.filial_id
  JOIN equipamentos e ON e.id = v.equipamento_id
  JOIN categorias c   ON c.id = e.categoria_id
 WHERE v.data_devolucao IS NULL
   AND f.status = 'desligado';

CREATE VIEW vw_linhas AS
SELECT l.*,
       fi.nome AS filial,
       f.nome AS funcionario, f.matricula, f.status AS funcionario_status,
       e.patrimonio AS aparelho_patrimonio, e.descricao AS aparelho, e.imei AS aparelho_imei
  FROM linhas l
  LEFT JOIN filiais fi     ON fi.id = l.filial_id
  LEFT JOIN funcionarios f ON f.id = l.funcionario_id
  LEFT JOIN equipamentos e ON e.id = l.aparelho_id;

CREATE VIEW vw_linhas_pendentes AS
SELECT * FROM vw_linhas
 WHERE funcionario_status = 'desligado' AND status <> 'cancelada';

CREATE VIEW vw_dashboard AS
SELECT
  (SELECT COUNT(*) FROM equipamentos WHERE status <> 'baixado')            AS total_equipamentos,
  (SELECT COUNT(*) FROM equipamentos WHERE status = 'em_uso')              AS em_uso,
  (SELECT COUNT(*) FROM equipamentos WHERE status = 'disponivel')          AS disponiveis,
  (SELECT COUNT(*) FROM equipamentos WHERE status = 'manutencao')          AS em_manutencao,
  (SELECT COUNT(*) FROM equipamentos WHERE status = 'em_transferencia')    AS em_transferencia,
  (SELECT COUNT(*) FROM equipamentos WHERE status = 'devolvido')           AS devolvidos,
  (SELECT COUNT(*) FROM equipamentos WHERE status = 'baixado')             AS baixados,
  (SELECT COUNT(*) FROM equipamentos WHERE status <> 'baixado' AND funcionario_id IS NULL) AS sem_responsavel,
  (SELECT COUNT(DISTINCT funcionario_id) FROM equipamentos WHERE funcionario_id IS NOT NULL) AS funcionarios_com_equipamentos,
  (SELECT COUNT(*) FROM filiais WHERE ativa = 1)                            AS filiais_ativas,
  (SELECT COUNT(DISTINCT funcionario_id) FROM vw_pendencias_devolucao)      AS desligados_com_pendencia,
  (SELECT COUNT(*) FROM vw_pendencias_devolucao)                            AS equipamentos_pendentes,
  (SELECT COUNT(*) FROM vw_linhas_pendentes)                                AS linhas_pendentes,
  (SELECT COUNT(*) FROM linhas WHERE status = 'ativa')                      AS linhas_ativas,
  (SELECT COUNT(*) FROM linhas WHERE status = 'disponivel')                 AS linhas_disponiveis;

CREATE VIEW vw_resumo_filial AS
SELECT fi.*,
       COUNT(CASE WHEN e.status <> 'baixado'          THEN 1 END) AS total,
       COUNT(CASE WHEN e.status = 'disponivel'        THEN 1 END) AS disponiveis,
       COUNT(CASE WHEN e.status = 'em_uso'            THEN 1 END) AS em_uso,
       COUNT(CASE WHEN e.status = 'manutencao'        THEN 1 END) AS em_manutencao,
       COUNT(CASE WHEN e.status = 'em_transferencia'  THEN 1 END) AS em_transferencia,
       COUNT(CASE WHEN e.status = 'devolvido'         THEN 1 END) AS devolvidos
  FROM filiais fi
  LEFT JOIN equipamentos e ON e.filial_id = fi.id
 GROUP BY fi.id;

CREATE VIEW vw_resumo_categoria AS
SELECT c.*,
       COUNT(CASE WHEN e.status <> 'baixado'   THEN 1 END) AS total,
       COUNT(CASE WHEN e.status = 'disponivel' THEN 1 END) AS disponiveis,
       COUNT(CASE WHEN e.status = 'em_uso'     THEN 1 END) AS em_uso,
       COUNT(CASE WHEN e.status = 'manutencao' THEN 1 END) AS em_manutencao
  FROM categorias c
  LEFT JOIN equipamentos e ON e.categoria_id = c.id
 GROUP BY c.id;

-- ---------------------------------------------------------------------
-- ACESSOS: câmeras das lojas, sistemas e e-mails
-- ---------------------------------------------------------------------
CREATE TABLE cameras (
  id             TEXT PRIMARY KEY,
  filial_id      TEXT NOT NULL REFERENCES filiais(id),
  descricao      TEXT NOT NULL,            -- local/identificação: "Caixa 1", "Fachada", "DVR do estoque"
  fabricante     TEXT,
  modelo         TEXT,
  numero_serie   TEXT,
  qrcode         TEXT,                     -- conteúdo do QR code da etiqueta (ID da nuvem/P2P)
  endereco       TEXT,                     -- IP, DDNS ou link de acesso
  porta          TEXT,
  aplicativo     TEXT,                     -- app usado para ver as imagens
  login_usuario  TEXT,
  login_senha    TEXT,
  ativa          INTEGER NOT NULL DEFAULT 1 CHECK (ativa IN (0,1)),
  observacoes    TEXT,
  criado_em      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  atualizado_em  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE UNIQUE INDEX cameras_serie_uk ON cameras(numero_serie) WHERE numero_serie IS NOT NULL;
CREATE INDEX cameras_filial_idx ON cameras(filial_id);

CREATE TABLE acessos (
  id              TEXT PRIMARY KEY,
  tipo            TEXT NOT NULL CHECK (tipo IN ('sistema','email')),
  nome            TEXT,                    -- nome do sistema, ou provedor do e-mail (Gmail, Microsoft 365…)
  endereco        TEXT,                    -- link de acesso / webmail
  login_usuario   TEXT NOT NULL,           -- usuário do sistema, ou o endereço de e-mail
  login_senha     TEXT,
  funcionario_id  TEXT REFERENCES funcionarios(id),
  filial_id       TEXT REFERENCES filiais(id),
  ativo           INTEGER NOT NULL DEFAULT 1 CHECK (ativo IN (0,1)),
  observacoes     TEXT,
  criado_em       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  atualizado_em   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  CHECK (tipo = 'email' OR nome IS NOT NULL)
);
CREATE UNIQUE INDEX acessos_email_uk ON acessos(login_usuario) WHERE tipo = 'email';
CREATE INDEX acessos_func_idx ON acessos(funcionario_id);
CREATE INDEX acessos_filial_idx ON acessos(filial_id);

CREATE VIEW vw_cameras AS
SELECT c.*, fi.nome AS filial, fi.codigo AS filial_codigo
  FROM cameras c
  JOIN filiais fi ON fi.id = c.filial_id;

CREATE VIEW vw_acessos AS
SELECT a.*,
       fi.nome AS filial,
       f.nome AS funcionario, f.matricula, f.status AS funcionario_status
  FROM acessos a
  LEFT JOIN filiais fi     ON fi.id = a.filial_id
  LEFT JOIN funcionarios f ON f.id = a.funcionario_id;

-- ---------------------------------------------------------------------
-- FORNECEDORES
-- ---------------------------------------------------------------------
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
CREATE UNIQUE INDEX fornecedores_cnpj_filial_uk ON fornecedores(cnpj, IFNULL(filial_id, '')) WHERE cnpj IS NOT NULL;
CREATE INDEX fornecedores_filial_idx ON fornecedores(filial_id);

CREATE VIEW vw_fornecedores AS
SELECT fo.*, fi.nome AS filial
  FROM fornecedores fo
  LEFT JOIN filiais fi ON fi.id = fo.filial_id;

-- ---------------------------------------------------------------------
-- DADOS INICIAIS
-- ---------------------------------------------------------------------
INSERT INTO categorias (id, nome, usa_imei, usa_linha, usa_vpn) VALUES
  (lower(hex(randomblob(16))), 'Celular corporativo', 1, 1, 1),
  (lower(hex(randomblob(16))), 'Notebook',            0, 0, 1),
  (lower(hex(randomblob(16))), 'Chip de celular',     0, 1, 0),
  (lower(hex(randomblob(16))), 'Monitor',             0, 0, 0),
  (lower(hex(randomblob(16))), 'Teclado',             0, 0, 0),
  (lower(hex(randomblob(16))), 'Mouse',               0, 0, 0),
  (lower(hex(randomblob(16))), 'Headset',             0, 0, 0),
  (lower(hex(randomblob(16))), 'Carregador / Fonte',  0, 0, 0),
  (lower(hex(randomblob(16))), 'Outros',              0, 0, 0);
