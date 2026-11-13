-- =====================================================================
--  Atualização 003: recria a view vw_movimentacoes.
--  O D1 aceita no máximo 5 partes num UNION; a view foi dividida em
--  2 grupos de 4. Não altera nenhum dado.
--    npm run migrar3:local
--    npm run migrar3:remoto
-- =====================================================================
DROP VIEW IF EXISTS vw_movimentacoes;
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
