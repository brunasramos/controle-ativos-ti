// Consultas: telas de detalhe, painel, históricos e relatórios
import { falha, um, todos, stmt, auditoria, semSenha } from './util.js';

export async function detalheEquipamento(ctx) {
  const db = ctx.db;
  const id = ctx.params.id;
  const equipamento = await um(db, 'SELECT * FROM vw_equipamentos WHERE id = ?', id);
  if (!equipamento) falha(404, 'Equipamento não encontrado.');
  const [vinculos, movimentacoes, linhas, transferencia, manutencao] = await Promise.all([
    todos(db, 'SELECT * FROM vw_vinculos WHERE equipamento_id = ? ORDER BY data_entrega DESC', id),
    todos(db, 'SELECT * FROM vw_movimentacoes WHERE equipamento_id = ? ORDER BY data DESC', id),
    todos(db, "SELECT * FROM vw_linhas WHERE aparelho_id = ? AND status <> 'cancelada'", id),
    um(db, "SELECT * FROM vw_transferencias WHERE equipamento_id = ? AND status = 'em_transito'", id),
    um(db, 'SELECT * FROM manutencoes WHERE equipamento_id = ? AND data_retorno IS NULL', id),
  ]);
  const veSenha = ['admin', 'ti'].includes(ctx.usuario.perfil);
  return { equipamento: veSenha ? equipamento : semSenha(equipamento), vinculos, movimentacoes, linhas, transferencia, manutencao };
}

export async function detalheFuncionario(ctx) {
  const db = ctx.db;
  const id = ctx.params.id;
  const funcionario = await um(db, 'SELECT * FROM vw_funcionarios WHERE id = ?', id);
  if (!funcionario) falha(404, 'Funcionário não encontrado.');
  const [atuais, historico, linhas] = await Promise.all([
    todos(db, 'SELECT * FROM vw_vinculos WHERE funcionario_id = ? AND data_devolucao IS NULL ORDER BY patrimonio', id),
    todos(db, 'SELECT * FROM vw_vinculos WHERE funcionario_id = ? ORDER BY data_entrega DESC', id),
    todos(db, "SELECT * FROM vw_linhas WHERE funcionario_id = ? AND status <> 'cancelada'", id),
  ]);
  return { funcionario, atuais, historico, linhas };
}

export async function detalheFilial(ctx) {
  const db = ctx.db;
  const id = ctx.params.id;
  const filial = await um(db, 'SELECT * FROM vw_resumo_filial WHERE id = ?', id);
  if (!filial) falha(404, 'Filial não encontrada.');
  const [equipamentos, funcionarios, linhas] = await Promise.all([
    todos(db, "SELECT * FROM vw_equipamentos WHERE filial_id = ? AND status <> 'baixado' ORDER BY patrimonio", id).then((l) => l.map(semSenha)),
    todos(db, "SELECT * FROM vw_funcionarios WHERE filial_id = ? AND status = 'ativo' ORDER BY nome", id),
    todos(db, "SELECT * FROM vw_linhas WHERE filial_id = ? AND status <> 'cancelada' ORDER BY numero", id),
  ]);
  return { filial, equipamentos, funcionarios, linhas };
}

export async function detalheLinha(ctx) {
  const db = ctx.db;
  const id = ctx.params.id;
  const linha = await um(db, 'SELECT * FROM vw_linhas WHERE id = ?', id);
  if (!linha) falha(404, 'Linha não encontrada.');
  const historico = await todos(db,
    `SELECT h.*, f.nome AS funcionario, e.patrimonio AS aparelho_patrimonio, e.descricao AS aparelho,
            fi.nome AS filial, u.nome AS usuario
       FROM linhas_historico h
       LEFT JOIN funcionarios f ON f.id = h.funcionario_id
       LEFT JOIN equipamentos e ON e.id = h.aparelho_id
       LEFT JOIN filiais fi ON fi.id = h.filial_id
       LEFT JOIN usuarios u ON u.id = h.usuario_id
      WHERE h.linha_id = ? ORDER BY h.id DESC`, id);
  return { linha, historico };
}

export async function dashboard(ctx) {
  const db = ctx.db;
  const [indicadores, porCategoria, porFilial, porStatus, recentes, pendencias] = await Promise.all([
    um(db, 'SELECT * FROM vw_dashboard'),
    todos(db, 'SELECT nome, total FROM vw_resumo_categoria WHERE total > 0 ORDER BY total DESC'),
    todos(db, 'SELECT id, nome, total, em_uso, disponiveis FROM vw_resumo_filial WHERE ativa = 1 ORDER BY total DESC, nome'),
    todos(db, 'SELECT status, COUNT(*) AS total FROM equipamentos GROUP BY status'),
    todos(db, 'SELECT * FROM vw_movimentacoes ORDER BY data DESC LIMIT 10'),
    todos(db, 'SELECT * FROM vw_pendencias_devolucao ORDER BY data_desligamento, funcionario LIMIT 8'),
  ]);
  return { indicadores, porCategoria, porFilial, porStatus, recentes, pendencias };
}

export async function pendencias(ctx) {
  const [equipamentos, linhas] = await Promise.all([
    todos(ctx.db, 'SELECT * FROM vw_pendencias_devolucao ORDER BY data_desligamento, funcionario, patrimonio'),
    todos(ctx.db, 'SELECT * FROM vw_linhas_pendentes ORDER BY funcionario'),
  ]);
  return { equipamentos, linhas };
}

export function movimentacoes(ctx) {
  const q = ctx.query;
  const where = [];
  const p = [];
  const igual = { equipamento_id: 'equipamento_id', funcionario_id: 'funcionario_id', tipo: 'tipo', categoria_id: 'categoria_id' };
  for (const [k, col] of Object.entries(igual)) if (q[k]) { where.push(`${col} = ?`); p.push(q[k]); }
  if (q.filial_id) { where.push('(filial_id = ? OR filial_destino_id = ?)'); p.push(q.filial_id, q.filial_id); }
  if (q.de) { where.push('substr(data, 1, 10) >= ?'); p.push(q.de); }
  if (q.ate) { where.push('substr(data, 1, 10) <= ?'); p.push(q.ate); }
  if (q.busca) {
    where.push('(patrimonio LIKE ? OR equipamento LIKE ? OR funcionario LIKE ? OR observacoes LIKE ?)');
    p.push(...Array(4).fill(`%${q.busca.trim()}%`));
  }
  const limite = Math.min(Number(q.limite) || 1000, 5000);
  return todos(ctx.db,
    `SELECT * FROM vw_movimentacoes ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY data DESC LIMIT ${limite}`, ...p);
}

export function transferencias(ctx) {
  const q = ctx.query;
  if (q.status) return todos(ctx.db, 'SELECT * FROM vw_transferencias WHERE status = ? ORDER BY data_envio DESC LIMIT 1000', q.status);
  return todos(ctx.db, 'SELECT * FROM vw_transferencias ORDER BY data_envio DESC LIMIT 1000');
}

export function vinculos(ctx) {
  const q = ctx.query;
  const where = [];
  const p = [];
  if (q.funcionario_id) { where.push('funcionario_id = ?'); p.push(q.funcionario_id); }
  if (q.equipamento_id) { where.push('equipamento_id = ?'); p.push(q.equipamento_id); }
  if (q.abertos === '1') where.push('data_devolucao IS NULL');
  return todos(ctx.db,
    `SELECT * FROM vw_vinculos ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY data_entrega DESC LIMIT 5000`, ...p);
}

// Marca/desmarca o termo de responsabilidade como assinado
export async function marcarTermo(ctx) {
  const v = await um(ctx.db, 'SELECT * FROM vinculos WHERE id = ?', ctx.params.id);
  if (!v) falha(404, 'Entrega não encontrada.');
  const assinado = ctx.corpo.assinado ? 1 : 0;
  await ctx.db.batch([
    stmt(ctx.db, 'UPDATE vinculos SET termo_assinado = ? WHERE id = ?', assinado, v.id),
    auditoria(ctx.db, ctx.usuario, 'vinculos', v.id, 'UPDATE', v, { ...v, termo_assinado: assinado }),
  ]);
  return { ok: true, termo_assinado: assinado };
}

export function listarAuditoria(ctx) {
  const q = ctx.query;
  const where = [];
  const p = [];
  if (q.tabela) { where.push('tabela = ?'); p.push(q.tabela); }
  if (q.registro_id) { where.push('registro_id = ?'); p.push(q.registro_id); }
  if (q.de) { where.push('substr(ocorrido_em, 1, 10) >= ?'); p.push(q.de); }
  if (q.ate) { where.push('substr(ocorrido_em, 1, 10) <= ?'); p.push(q.ate); }
  return todos(ctx.db,
    `SELECT * FROM auditoria ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT 500`, ...p);
}

