// Cadastros: filiais, categorias, funcionários, equipamentos e linhas
import { falha, um, todos, stmt, uuid, agora, auditoria, txt, CONSERVACOES, semSenha, PERIODOS, comVencimento } from './util.js';

const bool = (v) => (v === true || v === 1 || v === '1' || v === 'true' || v === 'on' ? 1 : 0);
// Sim/Não opcional: vazio vira null
const simNao = (v) => (v === undefined || v === null || v === '' ? null : bool(v));
const digitos = (v) => { const s = txt(v); return s ? s.replace(/\D/g, '') || null : null; };
const uf = (v) => { const s = txt(v); return s ? s.toUpperCase().slice(0, 2) : null; };
const data = (v) => {
  const s = txt(v);
  if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) falha(400, 'Use datas no formato AAAA-MM-DD.');
  return s;
};
const num = (v) => {
  const s = txt(v);
  if (s === null) return null;
  const n = Number(s.replace(/\./g, '').replace(',', '.').replace(/[^\d.-]/g, '')) ;
  if (Number.isNaN(n)) falha(400, 'Valor numérico inválido.');
  return n;
};
// Senhas são guardadas exatamente como digitadas (sem tirar espaços)
const senha = (v) => (v === undefined || v === null || v === '' ? null : String(v));
const inteiro = (v) => {
  const s = txt(v);
  if (s === null) return null;
  const n = Number(s);
  if (!Number.isInteger(n)) falha(400, 'Use um número inteiro.');
  return n;
};
export const SERVICOS_FORNECEDOR = ['internet', 'telefonia', 'sistema', 'cameras', 'suporte', 'impressoras', 'hospedagem', 'outros'];
// Valores numéricos vindos de <input type=number> já chegam com ponto decimal
const valor = (v) => (typeof v === 'number' ? v : (/^\d+(\.\d+)?$/.test(String(v ?? '').trim()) ? Number(v) : num(v)));

export const CADASTROS = {
  filiais: {
    rotulo: 'filial', view: 'vw_resumo_filial', ordem: 'nome',
    campos: { codigo: txt, nome: txt, cidade: txt, uf, responsavel: txt, ativa: bool },
    obrigatorios: { codigo: 'Código', nome: 'Nome' },
    padroes: { ativa: 1 },
    filtros: { ativa: 'ativa' },
    busca: ['codigo', 'nome', 'cidade', 'responsavel'],
  },
  categorias: {
    rotulo: 'categoria', view: 'vw_resumo_categoria', ordem: 'nome',
    campos: { nome: txt, usa_imei: bool, usa_linha: bool, usa_vpn: bool, ativa: bool },
    obrigatorios: { nome: 'Nome' },
    padroes: { ativa: 1, usa_imei: 0, usa_linha: 0, usa_vpn: 0 },
    filtros: { ativa: 'ativa' },
  },
  funcionarios: {
    rotulo: 'funcionário', view: 'vw_funcionarios', ordem: 'nome',
    campos: { matricula: txt, nome: txt, cpf: digitos, departamento: txt, cargo: txt, filial_id: txt, data_admissao: data },
    obrigatorios: { matricula: 'Matrícula', nome: 'Nome', filial_id: 'Filial' },
    filtros: { status: 'status', filial_id: 'filial_id' },
    busca: ['nome', 'matricula', 'cpf', 'cargo', 'departamento'],
  },
  equipamentos: {
    rotulo: 'equipamento', view: 'vw_equipamentos', ordem: 'patrimonio',
    campos: {
      patrimonio: txt, categoria_id: txt, descricao: txt, fabricante: txt, numero_serie: txt, imei: digitos,
      numero_telefone: txt, operadora: txt, login_usuario: txt, login_senha: senha,
      login_padrao: (v) => { const s = txt(v); return s ? s.replace(/[^1-9]/g, '') || null : null; },
      vpn_instalada: simNao,
      data_aquisicao: data, nota_fiscal: txt, valor_aquisicao: valor,
      conservacao: txt, observacoes: txt,
    },
    somenteCriacao: { filial_id: txt },
    obrigatorios: { patrimonio: 'Patrimônio', categoria_id: 'Categoria', descricao: 'Descrição/modelo' },
    obrigatoriosCriacao: { filial_id: 'Filial' },
    padroes: { conservacao: 'bom' },
    filtros: { status: 'status', filial_id: 'filial_id', categoria_id: 'categoria_id', funcionario_id: 'funcionario_id', vpn_instalada: 'vpn_instalada' },
    busca: ['patrimonio', 'descricao', 'fabricante', 'numero_serie', 'imei', 'funcionario', 'numero_telefone', 'login_usuario'],
    segredos: true,
  },
  linhas: {
    rotulo: 'linha', view: 'vw_linhas', ordem: 'numero',
    campos: {
      numero: txt, numero_chip: txt, iccid: txt, operadora: txt, plano: txt,
      filial_id: txt, funcionario_id: txt, aparelho_id: txt, status: txt, observacoes: txt,
    },
    obrigatorios: { numero: 'Número da linha', operadora: 'Operadora' },
    padroes: { status: 'disponivel' },
    filtros: { status: 'status', filial_id: 'filial_id', funcionario_id: 'funcionario_id', operadora: 'operadora' },
    busca: ['numero', 'iccid', 'numero_chip', 'funcionario', 'plano', 'aparelho', 'aparelho_patrimonio'],
  },
  cameras: {
    rotulo: 'câmera', view: 'vw_cameras', ordem: 'filial COLLATE NOCASE, descricao', segredos: true,
    campos: {
      filial_id: txt, descricao: txt, fabricante: txt, modelo: txt, numero_serie: txt, qrcode: txt,
      endereco: txt, porta: txt, aplicativo: txt, login_usuario: txt, login_senha: senha,
      ativa: bool, observacoes: txt,
    },
    obrigatorios: { filial_id: 'Filial', descricao: 'Local / identificação' },
    padroes: { ativa: 1 },
    filtros: { filial_id: 'filial_id', ativa: 'ativa' },
    busca: ['descricao', 'fabricante', 'modelo', 'numero_serie', 'filial', 'endereco', 'aplicativo', 'login_usuario'],
  },
  fornecedores: {
    rotulo: 'fornecedor', view: 'vw_fornecedores', ordem: 'nome',
    campos: {
      nome: txt, cnpj: digitos, servico: txt, filial_id: txt, contato: txt, telefone: txt, email: txt, site: txt,
      valor: (v) => valor(v), periodicidade: txt, dia_vencimento: inteiro, mes_referencia: inteiro,
      contrato_inicio: data, contrato_fim: data, ativo: bool, observacoes: txt,
    },
    obrigatorios: { nome: 'Nome do fornecedor', periodicidade: 'Periodicidade' },
    padroes: { ativo: 1, periodicidade: 'mensal' },
    filtros: { servico: 'servico', filial_id: 'filial_id', ativo: 'ativo' },
    busca: ['nome', 'cnpj', 'contato', 'telefone', 'email', 'filial'],
    depois: (l) => comVencimento(l),
  },
  acessos: {
    rotulo: 'acesso', view: 'vw_acessos', ordem: 'nome COLLATE NOCASE, login_usuario', segredos: true,
    campos: {
      nome: txt, endereco: txt, login_usuario: txt, login_senha: senha,
      funcionario_id: txt, filial_id: txt, ativo: bool, observacoes: txt,
    },
    somenteCriacao: { tipo: txt },
    obrigatorios: { login_usuario: 'Login / e-mail' },
    obrigatoriosCriacao: { tipo: 'Tipo' },
    padroes: { ativo: 1 },
    filtros: { tipo: 'tipo', filial_id: 'filial_id', funcionario_id: 'funcionario_id', ativo: 'ativo' },
    busca: ['nome', 'login_usuario', 'endereco', 'funcionario', 'filial'],
  },
};

function normalizar(cfg, corpo, criacao) {
  const conv = { ...cfg.campos, ...(criacao ? cfg.somenteCriacao : {}) };
  const dados = {};
  for (const [campo, fn] of Object.entries(conv)) {
    if (campo in corpo) dados[campo] = fn(corpo[campo]);
    if (criacao && (dados[campo] === null || dados[campo] === undefined) && cfg.padroes && campo in cfg.padroes) {
      dados[campo] = cfg.padroes[campo];
    }
  }
  return dados;
}

async function validar(ctx, nome, dados, antigo) {
  const db = ctx.db;
  const final = { ...(antigo || {}), ...dados };

  if (nome === 'equipamentos') {
    if (final.conservacao && !CONSERVACOES.includes(final.conservacao)) falha(400, 'Estado de conservação inválido.');
    if (dados.imei && dados.imei.length !== 15) falha(400, 'O IMEI deve ter 15 dígitos.');
    if (dados.login_padrao && (dados.login_padrao.length < 4 || new Set(dados.login_padrao).size !== dados.login_padrao.length)) {
      falha(400, 'O padrão de desbloqueio precisa ligar pelo menos 4 pontos, sem repetir.');
    }
    if (!antigo) {
      const f = await um(db, 'SELECT ativa FROM filiais WHERE id = ?', dados.filial_id);
      if (!f || !f.ativa) falha(400, 'Escolha uma filial ativa.');
    }
    // VPN só vale para categorias marcadas com "Usa VPN" (celular, notebook…)
    const cat = await um(db, 'SELECT usa_vpn FROM categorias WHERE id = ?', final.categoria_id);
    if (!cat) falha(400, 'Categoria não encontrada.');
    if (cat.usa_vpn) { if (final.vpn_instalada === null || final.vpn_instalada === undefined) dados.vpn_instalada = 0; }
    else if (final.vpn_instalada !== null && final.vpn_instalada !== undefined) dados.vpn_instalada = null;
  }

  if (nome === 'funcionarios') {
    if (dados.cpf && dados.cpf.length !== 11) falha(400, 'O CPF deve ter 11 dígitos.');
    if ('filial_id' in dados && dados.filial_id !== antigo?.filial_id) {
      const f = await um(db, 'SELECT ativa FROM filiais WHERE id = ?', dados.filial_id);
      if (!f || !f.ativa) falha(400, 'Escolha uma filial ativa.');
    }
  }

  if (nome === 'cameras' && dados.filial_id && dados.filial_id !== antigo?.filial_id) {
    const f = await um(db, 'SELECT ativa FROM filiais WHERE id = ?', dados.filial_id);
    if (!f || !f.ativa) falha(400, 'Escolha uma filial ativa.');
  }

  if (nome === 'acessos') {
    if (!['sistema', 'email'].includes(final.tipo)) falha(400, 'Tipo de acesso inválido.');
    if (final.tipo === 'sistema' && !final.nome) falha(400, 'Informe o nome do sistema.');
    if (final.tipo === 'email' && dados.login_usuario) {
      dados.login_usuario = dados.login_usuario.toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(dados.login_usuario)) falha(400, 'Informe um endereço de e-mail válido.');
    }
    if (dados.funcionario_id && dados.funcionario_id !== antigo?.funcionario_id) {
      const f = await um(db, 'SELECT status FROM funcionarios WHERE id = ?', dados.funcionario_id);
      if (!f) falha(400, 'Funcionário não encontrado.');
      if (f.status !== 'ativo') falha(400, 'Não é possível vincular o acesso a um funcionário desligado.');
    }
    if (dados.filial_id && dados.filial_id !== antigo?.filial_id) {
      const f = await um(db, 'SELECT ativa FROM filiais WHERE id = ?', dados.filial_id);
      if (!f || !f.ativa) falha(400, 'Escolha uma filial ativa.');
    }
  }

  if (nome === 'fornecedores') {
    if (dados.cnpj && ![11, 14].includes(dados.cnpj.length)) falha(400, 'O CNPJ deve ter 14 dígitos (ou 11, se for CPF).');
    if (!PERIODOS[final.periodicidade]) falha(400, 'Periodicidade inválida.');
    if (final.servico && !SERVICOS_FORNECEDOR.includes(final.servico)) falha(400, 'Tipo de serviço inválido.');
    if (final.valor !== null && final.valor !== undefined && final.valor < 0) falha(400, 'O valor não pode ser negativo.');
    if (final.dia_vencimento !== null && final.dia_vencimento !== undefined && (final.dia_vencimento < 1 || final.dia_vencimento > 31)) falha(400, 'O dia do vencimento vai de 1 a 31.');
    if (final.periodicidade === 'mensal') { if (final.mes_referencia !== null && final.mes_referencia !== undefined) dados.mes_referencia = null; }
    else if (final.dia_vencimento && !final.mes_referencia) falha(400, 'Informe um mês em que a cobrança vence (para saber quando cai a próxima).');
    if (final.mes_referencia && (final.mes_referencia < 1 || final.mes_referencia > 12)) falha(400, 'Mês inválido.');
    if (final.contrato_inicio && final.contrato_fim && final.contrato_fim < final.contrato_inicio) falha(400, 'O fim do contrato é antes do início.');
    if (dados.email) {
      dados.email = dados.email.toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(dados.email)) falha(400, 'Informe um e-mail válido.');
    }
    if (dados.filial_id && dados.filial_id !== antigo?.filial_id) {
      const f = await um(db, 'SELECT ativa FROM filiais WHERE id = ?', dados.filial_id);
      if (!f || !f.ativa) falha(400, 'Escolha uma filial ativa.');
    }
  }

  if (nome === 'linhas') {
    if (!['disponivel', 'ativa', 'suspensa', 'cancelada'].includes(final.status)) falha(400, 'Situação da linha inválida.');
    if (['disponivel', 'cancelada'].includes(final.status) && final.funcionario_id) {
      falha(400, 'Uma linha disponível ou cancelada não pode ter funcionário responsável. Remova o responsável ou mude a situação para Ativa.');
    }
    if (final.status === 'cancelada') dados.aparelho_id = null;
    if (dados.funcionario_id && dados.funcionario_id !== antigo?.funcionario_id) {
      const f = await um(db, 'SELECT status FROM funcionarios WHERE id = ?', dados.funcionario_id);
      if (!f) falha(400, 'Funcionário não encontrado.');
      if (f.status !== 'ativo') falha(400, 'Não é possível vincular a linha a um funcionário desligado.');
    }
    if (dados.aparelho_id && dados.aparelho_id !== antigo?.aparelho_id) {
      const e = await um(db,
        `SELECT e.status, c.usa_linha FROM equipamentos e JOIN categorias c ON c.id = e.categoria_id WHERE e.id = ?`,
        dados.aparelho_id);
      if (!e) falha(400, 'Aparelho não encontrado.');
      if (!e.usa_linha) falha(400, 'A categoria deste equipamento não aceita linha telefônica.');
      if (e.status === 'baixado') falha(400, 'Este aparelho foi baixado.');
    }
  }
}

export async function listar(ctx, nome) {
  const cfg = CADASTROS[nome];
  const q = ctx.query;
  const where = [];
  const p = [];
  for (const [param, col] of Object.entries(cfg.filtros || {})) {
    if (q[param] !== undefined && q[param] !== '') { where.push(`${col} = ?`); p.push(q[param]); }
  }
  if (nome === 'equipamentos') {
    if (q.sem_responsavel === '1') where.push("funcionario_id IS NULL AND status <> 'baixado'");
    if (!q.status && q.incluir_baixados !== '1') where.push("status <> 'baixado'");
    if (q.funcionario_nome && q.funcionario_nome.trim()) { where.push('funcionario LIKE ?'); p.push(`%${q.funcionario_nome.trim()}%`); }
  }
  if (q.busca && cfg.busca) {
    where.push('(' + cfg.busca.map((c) => `${c} LIKE ?`).join(' OR ') + ')');
    cfg.busca.forEach(() => p.push(`%${q.busca.trim()}%`));
  }
  const sql = `SELECT * FROM ${cfg.view} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${cfg.ordem} COLLATE NOCASE LIMIT 5000`;
  let linhas = await todos(ctx.db, sql, ...p);
  if (cfg.depois) linhas = linhas.map((l) => cfg.depois(l));
  return cfg.segredos ? linhas.map(semSenha) : linhas;
}

export async function criar(ctx, nome) {
  const cfg = CADASTROS[nome];
  const dados = normalizar(cfg, ctx.corpo, true);
  const obrig = { ...cfg.obrigatorios, ...(cfg.obrigatoriosCriacao || {}) };
  const faltando = Object.entries(obrig).filter(([k]) => dados[k] === null || dados[k] === undefined).map(([, r]) => r);
  if (faltando.length) falha(400, `Preencha: ${faltando.join(', ')}.`);
  await validar(ctx, nome, dados, null);

  dados.id = uuid();
  if (nome === 'linhas') dados.alterado_por = ctx.usuario.id;
  const cols = Object.keys(dados);
  await ctx.db.batch([
    stmt(ctx.db, `INSERT INTO ${nome} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...cols.map((k) => dados[k])),
    auditoria(ctx.db, ctx.usuario, nome, dados.id, 'INSERT', null, dados),
  ]);
  return semSenha(await um(ctx.db, `SELECT * FROM ${cfg.view} WHERE id = ?`, dados.id));
}

export async function atualizar(ctx, nome) {
  const cfg = CADASTROS[nome];
  const antigo = await um(ctx.db, `SELECT * FROM ${nome} WHERE id = ?`, ctx.params.id);
  if (!antigo) falha(404, `Registro de ${cfg.rotulo} não encontrado.`);
  const dados = normalizar(cfg, ctx.corpo, false);
  for (const [k, r] of Object.entries(cfg.obrigatorios)) {
    if (k in dados && dados[k] === null) falha(400, `O campo ${r} é obrigatório.`);
  }
  await validar(ctx, nome, dados, antigo);
  if (!Object.keys(dados).length) return semSenha(await um(ctx.db, `SELECT * FROM ${cfg.view} WHERE id = ?`, antigo.id));

  dados.atualizado_em = agora();
  if (nome === 'linhas') dados.alterado_por = ctx.usuario.id;
  const cols = Object.keys(dados);
  await ctx.db.batch([
    stmt(ctx.db, `UPDATE ${nome} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, ...cols.map((k) => dados[k]), antigo.id),
    auditoria(ctx.db, ctx.usuario, nome, antigo.id, 'UPDATE', antigo, { ...antigo, ...dados }),
  ]);
  return semSenha(await um(ctx.db, `SELECT * FROM ${cfg.view} WHERE id = ?`, antigo.id));
}

export async function excluir(ctx, nome) {
  const antigo = await um(ctx.db, `SELECT * FROM ${nome} WHERE id = ?`, ctx.params.id);
  if (!antigo) falha(404, 'Registro não encontrado.');
  await ctx.db.batch([
    stmt(ctx.db, `DELETE FROM ${nome} WHERE id = ?`, antigo.id),
    auditoria(ctx.db, ctx.usuario, nome, antigo.id, 'DELETE', antigo, null),
  ]);
  return { ok: true };
}
