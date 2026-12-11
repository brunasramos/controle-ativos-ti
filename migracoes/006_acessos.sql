CREATE TABLE cameras (
  id             TEXT PRIMARY KEY,
  filial_id      TEXT NOT NULL REFERENCES filiais(id),
  descricao      TEXT NOT NULL,            
  fabricante     TEXT,
  modelo         TEXT,
  numero_serie   TEXT,
  qrcode         TEXT,                
  endereco       TEXT,                     
  porta          TEXT,
  aplicativo     TEXT,               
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
  nome            TEXT,       
  endereco        TEXT,                    
  login_usuario   TEXT NOT NULL,          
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
