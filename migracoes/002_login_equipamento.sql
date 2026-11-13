-- =====================================================================
--  Atualização 002: e-mail/login e senha no cadastro de equipamentos,
--  telefone e e-mail no termo de responsabilidade.
--  Rode SOMENTE se você já tinha criado o banco antes desta atualização:
--    npm run migrar:local
--    npm run migrar:remoto
-- =====================================================================
ALTER TABLE equipamentos ADD COLUMN login_usuario TEXT;
ALTER TABLE equipamentos ADD COLUMN login_senha TEXT;

DROP VIEW IF EXISTS vw_vinculos;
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
