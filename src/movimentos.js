// Movimentações. Cada operação grava tudo de uma vez (db.batch = transação):
// ou tudo é salvo, ou nada é salvo.
import {
  falha, um, todos, stmt, uuid, agora, auditoria, txt, dataOuAgora, exigirConservacao, ROTULO_STATUS, semSenha,
} from './util.js';

async function carregarEquipamento(db, id) {
  const e = await um(db, 'SELECT * FROM equipamentos WHERE id = ?', id);
  if (!e) falha(404, 'Equipamento não encontrado.');
  return e;
}

async function carregarFuncionarioAtivo(db, id) {
  const f = await um(db, 'SELECT * FROM funcionarios WHERE id = ?', id);
  if (!f) falha(404, 'Funcionário não encontrado.');
  if (f.status !== 'ativo') falha(409, `${f.nome} está desligado(a) e não pode receber equipamentos.`);
  return f;
}

function gravarEquipamento(db, e) {
  return stmt(db,
    `UPDATE equipamentos SET status = ?, funcionario_id = ?, filial_id = ?, conservacao = ?,
            baixa_data = ?, baixa_motivo = ?, baixa_por = ?, atualizado_em = ? WHERE id = ?`,
    e.status, e.funcionario_id, e.filial_id, e.conservacao, e.baixa_data, e.baixa_motivo, e.baixa_por, e.atualizado_em, e.id);
}

function inserirVinculo(db, v) {
  return stmt(db,
    `INSERT INTO vinculos (id, termo_numero, equipamento_id, funcionario_id, filial_id, data_entrega, entregue_por, conservacao_entrega, obs_entrega)
     VALUES (?, (SELECT COALESCE(MAX(termo_numero), 0) + 1 FROM vinculos), ?, ?, ?, ?, ?, ?, ?)`,
    v.id, v.equipamento_id, v.funcionario_id, v.filial_id, v.data_entrega, v.entregue_por, v.conservacao_entrega, v.obs_entrega);
}

function fecharVinculo(db, v) {
  return stmt(db,
    `UPDATE vinculos SET data_devolucao = ?, recebido_por = ?, conservacao_devolucao = ?, obs_devolucao = ?, status_apos_devolucao = ?
      WHERE id = ? AND data_devolucao IS NULL`,
    v.data_devolucao, v.recebido_por, v.conservacao_devolucao, v.obs_devolucao, v.status_apos_devolucao, v.id);
}

// ---------------------------------------------------------------------
// ENTREGA — REGRA 2: não entrega o que já está em uso
// ---------------------------------------------------------------------
export async function entregar(ctx) {
  const db = ctx.db;
  const c = ctx.corpo;
  exigirConservacao(c.conservacao);
  const e = await carregarEquipamento(db, c.equipamento_id);
  if (!['disponivel', 'devolvido'].includes(e.status)) {
    falha(409, `O equipamento ${e.patrimonio} não pode ser entregue: situação atual é "${ROTULO_STATUS[e.status]}".`);
  }
  const f = await carregarFuncionarioAtivo(db, c.funcionario_id);
  if (f.filial_id !== e.filial_id) {
    falha(409, 'O equipamento está em outra filial. Transfira-o para a filial do funcionário antes de entregar.');
  }
  const vinculo = {
    id: uuid(), equipamento_id: e.id, funcionario_id: f.id, filial_id: e.filial_id,
    data_entrega: dataOuAgora(c.data), entregue_por: ctx.usuario.id,
    conservacao_entrega: c.conservacao, obs_entrega: txt(c.observacoes),
  };
  const depois = { ...e, status: 'em_uso', funcionario_id: f.id, conservacao: c.conservacao, atualizado_em: agora() };
  await db.batch([
    inserirVinculo(db, vinculo),
    gravarEquipamento(db, depois),
    auditoria(db, ctx.usuario, 'vinculos', vinculo.id, 'INSERT', null, vinculo),
    auditoria(db, ctx.usuario, 'equipamentos', e.id, 'UPDATE', e, depois),
  ]);
  return um(db, 'SELECT * FROM vw_vinculos WHERE id = ?', vinculo.id);
}

// ---------------------------------------------------------------------
// DEVOLUÇÃO — REGRA 7: encerra o vínculo com o funcionário
// ---------------------------------------------------------------------
export async function devolver(ctx) {
  const db = ctx.db;
  const c = ctx.corpo;
  exigirConservacao(c.conservacao);
  const statusFinal = c.status_final || 'disponivel';
  if (!['disponivel', 'devolvido'].includes(statusFinal)) falha(400, 'Escolha para onde o equipamento vai após a devolução.');

  const e = await carregarEquipamento(db, c.equipamento_id);
  if (e.status === 'em_transferencia') falha(409, `Conclua ou cancele a transferência do equipamento ${e.patrimonio} antes da devolução.`);
  const v = await um(db, 'SELECT * FROM vinculos WHERE equipamento_id = ? AND data_devolucao IS NULL', e.id);
  if (!v) falha(409, `O equipamento ${e.patrimonio} não está com nenhum funcionário.`);

  const novoStatus = e.status === 'manutencao' ? 'manutencao' : statusFinal;
  let quando = dataOuAgora(c.data);
  if (quando < v.data_entrega) quando = v.data_entrega;

  const vDepois = {
    ...v, data_devolucao: quando, recebido_por: ctx.usuario.id, conservacao_devolucao: c.conservacao,
    obs_devolucao: txt(c.observacoes), status_apos_devolucao: novoStatus,
  };
  const depois = { ...e, status: novoStatus, funcionario_id: null, conservacao: c.conservacao, atualizado_em: agora() };
  await db.batch([
    fecharVinculo(db, vDepois),
    gravarEquipamento(db, depois),
    auditoria(db, ctx.usuario, 'vinculos', v.id, 'UPDATE', v, vDepois),
    auditoria(db, ctx.usuario, 'equipamentos', e.id, 'UPDATE', e, depois),
  ]);
  return um(db, 'SELECT * FROM vw_vinculos WHERE id = ?', v.id);
}

// ---------------------------------------------------------------------
// REPASSE DIRETO — devolve do atual e entrega ao novo na mesma operação
// ---------------------------------------------------------------------
export async function repassar(ctx) {
  const db = ctx.db;
  const c = ctx.corpo;
  exigirConservacao(c.conservacao);
  const e = await carregarEquipamento(db, c.equipamento_id);
  if (e.status !== 'em_uso') falha(409, `O repasse só vale para equipamentos em uso. Situação atual: "${ROTULO_STATUS[e.status]}".`);
  const v = await um(db, 'SELECT * FROM vinculos WHERE equipamento_id = ? AND data_devolucao IS NULL', e.id);
  if (!v) falha(409, 'Vínculo atual não encontrado.');
  const f = await carregarFuncionarioAtivo(db, c.funcionario_id);
  if (f.id === v.funcionario_id) falha(400, 'Escolha um funcionário diferente do atual.');
  if (f.filial_id !== e.filial_id) falha(409, 'O novo responsável é de outra filial. Transfira o equipamento antes.');

  const quando = agora();
  const obs = txt(c.observacoes);
  const vFechado = {
    ...v, data_devolucao: quando, recebido_por: ctx.usuario.id, conservacao_devolucao: c.conservacao,
    obs_devolucao: obs ? `Repasse: ${obs}` : `Repasse direto para ${f.nome}`, status_apos_devolucao: 'em_uso',
  };
  const vNovo = {
    id: uuid(), equipamento_id: e.id, funcionario_id: f.id, filial_id: e.filial_id, data_entrega: quando,
    entregue_por: ctx.usuario.id, conservacao_entrega: c.conservacao, obs_entrega: obs,
  };
  const depois = { ...e, funcionario_id: f.id, conservacao: c.conservacao, atualizado_em: quando };
  await db.batch([
    fecharVinculo(db, vFechado),
    inserirVinculo(db, vNovo),
    gravarEquipamento(db, depois),
    auditoria(db, ctx.usuario, 'vinculos', v.id, 'UPDATE', v, vFechado),
    auditoria(db, ctx.usuario, 'vinculos', vNovo.id, 'INSERT', null, vNovo),
    auditoria(db, ctx.usuario, 'equipamentos', e.id, 'UPDATE', e, depois),
  ]);
  return um(db, 'SELECT * FROM vw_vinculos WHERE id = ?', vNovo.id);
}

// ---------------------------------------------------------------------
// TRANSFERÊNCIA ENTRE FILIAIS — REGRA 6: atualiza a filial no recebimento
// ---------------------------------------------------------------------
export async function transferir(ctx) {
  const db = ctx.db;
  const c = ctx.corpo;
  const e = await carregarEquipamento(db, c.equipamento_id);
  if (!['disponivel', 'em_uso', 'devolvido'].includes(e.status)) {
    falha(409, `O equipamento ${e.patrimonio} não pode ser transferido: situação atual é "${ROTULO_STATUS[e.status]}".`);
  }
  if (!c.filial_destino_id) falha(400, 'Escolha a filial de destino.');
  if (c.filial_destino_id === e.filial_id) falha(400, 'O equipamento já está nessa filial.');
  const destino = await um(db, 'SELECT * FROM filiais WHERE id = ?', c.filial_destino_id);
  if (!destino || !destino.ativa) falha(400, 'Filial de destino inexistente ou inativa.');
  const funcInformado = txt(c.funcionario_id);
  if (e.funcionario_id && funcInformado && funcInformado !== e.funcionario_id) {
    falha(409, 'O equipamento está com outro funcionário. Faça a devolução antes.');
  }

  const t = {
    id: uuid(), equipamento_id: e.id, filial_origem_id: e.filial_id, filial_destino_id: destino.id,
    funcionario_id: e.funcionario_id || funcInformado, status_anterior: e.status,
    data_envio: agora(), enviado_por: ctx.usuario.id, observacoes: txt(c.observacoes),
  };
  const depois = { ...e, status: 'em_transferencia', atualizado_em: agora() };
  await db.batch([
    stmt(db,
      `INSERT INTO transferencias (id, equipamento_id, filial_origem_id, filial_destino_id, funcionario_id, status_anterior, data_envio, enviado_por, observacoes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      t.id, t.equipamento_id, t.filial_origem_id, t.filial_destino_id, t.funcionario_id, t.status_anterior, t.data_envio, t.enviado_por, t.observacoes),
    gravarEquipamento(db, depois),
    auditoria(db, ctx.usuario, 'transferencias', t.id, 'INSERT', null, t),
    auditoria(db, ctx.usuario, 'equipamentos', e.id, 'UPDATE', e, depois),
  ]);
  return um(db, 'SELECT * FROM vw_transferencias WHERE id = ?', t.id);
}

async function carregarTransferenciaAberta(db, id) {
  const t = await um(db, 'SELECT * FROM transferencias WHERE id = ?', id);
  if (!t) falha(404, 'Transferência não encontrada.');
  if (t.status !== 'em_transito') falha(409, 'Esta transferência já foi encerrada.');
  return t;
}

export async function receberTransferencia(ctx) {
  const db = ctx.db;
  const t = await carregarTransferenciaAberta(db, ctx.params.id);
  const e = await carregarEquipamento(db, t.equipamento_id);
  const novoStatus = e.funcionario_id ? 'em_uso' : (t.status_anterior === 'devolvido' ? 'devolvido' : 'disponivel');
  const tDepois = { ...t, status: 'recebida', data_recebimento: agora(), recebido_por: ctx.usuario.id, obs_recebimento: txt(ctx.corpo.observacoes) };
  const depois = { ...e, status: novoStatus, filial_id: t.filial_destino_id, atualizado_em: agora() };
  await db.batch([
    stmt(db, 'UPDATE transferencias SET status = ?, data_recebimento = ?, recebido_por = ?, obs_recebimento = ? WHERE id = ?',
      tDepois.status, tDepois.data_recebimento, tDepois.recebido_por, tDepois.obs_recebimento, t.id),
    gravarEquipamento(db, depois),
    auditoria(db, ctx.usuario, 'transferencias', t.id, 'UPDATE', t, tDepois),
    auditoria(db, ctx.usuario, 'equipamentos', e.id, 'UPDATE', e, depois),
  ]);
  return um(db, 'SELECT * FROM vw_transferencias WHERE id = ?', t.id);
}

export async function cancelarTransferencia(ctx) {
  const db = ctx.db;
  const motivo = txt(ctx.corpo.motivo);
  if (!motivo) falha(400, 'Informe o motivo do cancelamento.');
  const t = await carregarTransferenciaAberta(db, ctx.params.id);
  const e = await carregarEquipamento(db, t.equipamento_id);
  const tDepois = { ...t, status: 'cancelada', data_cancelamento: agora(), cancelado_por: ctx.usuario.id, motivo_cancelamento: motivo };
  const depois = { ...e, status: t.status_anterior, atualizado_em: agora() };
  await db.batch([
    stmt(db, 'UPDATE transferencias SET status = ?, data_cancelamento = ?, cancelado_por = ?, motivo_cancelamento = ? WHERE id = ?',
      tDepois.status, tDepois.data_cancelamento, tDepois.cancelado_por, motivo, t.id),
    gravarEquipamento(db, depois),
    auditoria(db, ctx.usuario, 'transferencias', t.id, 'UPDATE', t, tDepois),
    auditoria(db, ctx.usuario, 'equipamentos', e.id, 'UPDATE', e, depois),
  ]);
  return um(db, 'SELECT * FROM vw_transferencias WHERE id = ?', t.id);
}

// ---------------------------------------------------------------------
// MANUTENÇÃO
// ---------------------------------------------------------------------
export async function enviarManutencao(ctx) {
  const db = ctx.db;
  const c = ctx.corpo;
  const motivo = txt(c.motivo);
  if (!motivo) falha(400, 'Informe o motivo da manutenção.');
  const e = await carregarEquipamento(db, c.equipamento_id);
  if (!['disponivel', 'em_uso', 'devolvido'].includes(e.status)) {
    falha(409, `O equipamento ${e.patrimonio} não pode ir para manutenção: situação atual é "${ROTULO_STATUS[e.status]}".`);
  }
  const m = {
    id: uuid(), equipamento_id: e.id, status_anterior: e.status, data_envio: agora(),
    enviado_por: ctx.usuario.id, motivo, fornecedor: txt(c.fornecedor),
  };
  const depois = { ...e, status: 'manutencao', atualizado_em: agora() };
  await db.batch([
    stmt(db, 'INSERT INTO manutencoes (id, equipamento_id, status_anterior, data_envio, enviado_por, motivo, fornecedor) VALUES (?, ?, ?, ?, ?, ?, ?)',
      m.id, m.equipamento_id, m.status_anterior, m.data_envio, m.enviado_por, m.motivo, m.fornecedor),
    gravarEquipamento(db, depois),
    auditoria(db, ctx.usuario, 'manutencoes', m.id, 'INSERT', null, m),
    auditoria(db, ctx.usuario, 'equipamentos', e.id, 'UPDATE', e, depois),
  ]);
  return m;
}

export async function retornarManutencao(ctx) {
  const db = ctx.db;
  const c = ctx.corpo;
  exigirConservacao(c.conservacao);
  const e = await carregarEquipamento(db, c.equipamento_id);
  const m = await um(db, 'SELECT * FROM manutencoes WHERE equipamento_id = ? AND data_retorno IS NULL', e.id);
  if (!m) falha(409, `O equipamento ${e.patrimonio} não está em manutenção.`);
  const custo = c.custo === undefined || c.custo === null || c.custo === '' ? null : Number(String(c.custo).replace(',', '.'));
  if (custo !== null && (Number.isNaN(custo) || custo < 0)) falha(400, 'Custo inválido.');
  const mDepois = { ...m, data_retorno: agora(), recebido_por: ctx.usuario.id, solucao: txt(c.solucao), custo };
  const depois = { ...e, status: e.funcionario_id ? 'em_uso' : 'disponivel', conservacao: c.conservacao, atualizado_em: agora() };
  await db.batch([
    stmt(db, 'UPDATE manutencoes SET data_retorno = ?, recebido_por = ?, solucao = ?, custo = ? WHERE id = ?',
      mDepois.data_retorno, mDepois.recebido_por, mDepois.solucao, mDepois.custo, m.id),
    gravarEquipamento(db, depois),
    auditoria(db, ctx.usuario, 'manutencoes', m.id, 'UPDATE', m, mDepois),
    auditoria(db, ctx.usuario, 'equipamentos', e.id, 'UPDATE', e, depois),
  ]);
  return mDepois;
}

// ---------------------------------------------------------------------
// BAIXA PATRIMONIAL — REGRA 5 (no lugar de excluir). Só administrador.
// ---------------------------------------------------------------------
export async function baixar(ctx) {
  const db = ctx.db;
  const c = ctx.corpo;
  const motivo = txt(c.motivo);
  if (!motivo) falha(400, 'Informe o motivo da baixa.');
  const e = await carregarEquipamento(db, c.equipamento_id);
  if (!['disponivel', 'devolvido'].includes(e.status)) {
    falha(409, `Só é possível dar baixa em equipamento disponível ou devolvido. Situação atual: "${ROTULO_STATUS[e.status]}".`);
  }
  const quando = agora();
  const depois = {
    ...e, status: 'baixado', conservacao: 'inservivel', baixa_data: dataOuAgora(c.data).slice(0, 10),
    baixa_motivo: motivo, baixa_por: ctx.usuario.id, atualizado_em: quando,
  };
  await db.batch([
    gravarEquipamento(db, depois),
    stmt(db, 'UPDATE linhas SET aparelho_id = NULL, alterado_por = ?, atualizado_em = ? WHERE aparelho_id = ?', ctx.usuario.id, quando, e.id),
    auditoria(db, ctx.usuario, 'equipamentos', e.id, 'UPDATE', e, depois),
  ]);
  return semSenha(await um(db, 'SELECT * FROM vw_equipamentos WHERE id = ?', e.id));
}

// ---------------------------------------------------------------------
// DESLIGAMENTO — REGRA 4: gera a conferência dos equipamentos vinculados
// ---------------------------------------------------------------------
export async function desligar(ctx) {
  const db = ctx.db;
  const f = await um(db, 'SELECT * FROM funcionarios WHERE id = ?', ctx.params.id);
  if (!f) falha(404, 'Funcionário não encontrado.');
  if (f.status === 'desligado') falha(409, `${f.nome} já está desligado(a).`);
  const dataDeslig = txt(ctx.corpo.data) || agora().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataDeslig)) falha(400, 'Data de desligamento inválida.');
  const depois = { ...f, status: 'desligado', data_desligamento: dataDeslig, atualizado_em: agora() };
  await db.batch([
    stmt(db, "UPDATE funcionarios SET status = 'desligado', data_desligamento = ?, atualizado_em = ? WHERE id = ?", dataDeslig, depois.atualizado_em, f.id),
    auditoria(db, ctx.usuario, 'funcionarios', f.id, 'UPDATE', f, depois),
  ]);
  const [pendentes, linhas] = await Promise.all([
    todos(db, 'SELECT * FROM vw_pendencias_devolucao WHERE funcionario_id = ? ORDER BY patrimonio', f.id),
    todos(db, "SELECT * FROM vw_linhas WHERE funcionario_id = ? AND status <> 'cancelada'", f.id),
  ]);
  return { funcionario: depois, pendentes, linhas };
}

export async function reativar(ctx) {
  const db = ctx.db;
  const f = await um(db, 'SELECT * FROM funcionarios WHERE id = ?', ctx.params.id);
  if (!f) falha(404, 'Funcionário não encontrado.');
  if (f.status === 'ativo') falha(409, `${f.nome} já está ativo(a).`);
  const admissao = txt(ctx.corpo.data_admissao) || agora().slice(0, 10);
  const depois = { ...f, status: 'ativo', data_desligamento: null, data_admissao: admissao, atualizado_em: agora() };
  await db.batch([
    stmt(db, "UPDATE funcionarios SET status = 'ativo', data_desligamento = NULL, data_admissao = ?, atualizado_em = ? WHERE id = ?", admissao, depois.atualizado_em, f.id),
    auditoria(db, ctx.usuario, 'funcionarios', f.id, 'UPDATE', f, depois),
  ]);
  return depois;
}
