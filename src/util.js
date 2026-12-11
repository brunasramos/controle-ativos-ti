// Funções de apoio usadas por toda a API

export class ErroApp extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

export function falha(status, mensagem) {
  throw new ErroApp(status, mensagem);
}

export function json(dados, status = 200, headers = {}) {
  return new Response(JSON.stringify(dados ?? null), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}

export const erro = (status, mensagem) => json({ erro: mensagem }, status);
export const uuid = () => crypto.randomUUID();
export const agora = () => new Date().toISOString();

// ---- Banco (D1) ----
const limpar = (p) => p.map((v) => (v === undefined ? null : v));
export const stmt = (db, sql, ...p) => db.prepare(sql).bind(...limpar(p));
export const um = (db, sql, ...p) => stmt(db, sql, ...p).first();
export const todos = async (db, sql, ...p) => (await stmt(db, sql, ...p).all()).results;

// ---- Normalização de entradas ----
export function txt(v) {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
}

// Aceita "AAAA-MM-DD" (vindo do formulário) ou data completa. Nunca no futuro.
export function dataOuAgora(d) {
  const agoraIso = agora();
  if (!d) return agoraIso;
  let iso;
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
    iso = d === agoraIso.slice(0, 10) ? agoraIso : `${d}T12:00:00.000Z`;
  } else {
    const t = new Date(d);
    if (Number.isNaN(t.getTime())) falha(400, 'Data inválida.');
    iso = t.toISOString();
  }
  return iso > agoraIso ? agoraIso : iso;
}

export const ROTULO_STATUS = {
  disponivel: 'Disponível',
  em_uso: 'Em uso',
  manutencao: 'Em manutenção',
  em_transferencia: 'Em transferência',
  devolvido: 'Devolvido',
  baixado: 'Baixado',
};

export const CONSERVACOES = ['novo', 'bom', 'regular', 'ruim', 'inservivel'];

export function exigirConservacao(c) {
  if (!CONSERVACOES.includes(c)) falha(400, 'Informe o estado de conservação.');
}

// ---- Auditoria: quem, quando, o que era e o que ficou ----
export function auditoria(db, usuario, tabela, registroId, operacao, antes, depois) {
  let a = antes ? { ...antes } : null;
  let d = depois ? { ...depois } : null;
  if (operacao === 'UPDATE' && antes && depois) {
    a = {};
    d = {};
    for (const k of Object.keys(depois)) {
      if (k === 'atualizado_em' || k === 'alterado_por') continue;
      if ((antes[k] ?? null) !== (depois[k] ?? null)) {
        a[k] = antes[k] ?? null;
        d[k] = depois[k] ?? null;
      }
    }
  }
  for (const [obj, rotulo] of [[a, '(senha anterior)'], [d, operacao === 'UPDATE' ? '(nova senha)' : '(senha registrada)']]) {
    if (!obj) continue;
    delete obj.senha_hash;
    delete obj.salt;
    if ('login_senha' in obj) obj.login_senha = obj.login_senha ? rotulo : null;
  }
  return stmt(
    db,
    `INSERT INTO auditoria (tabela, registro_id, operacao, usuario_id, usuario_nome, dados_anteriores, dados_novos)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    tabela, registroId, operacao, usuario?.id ?? null, usuario?.nome ?? null,
    a ? JSON.stringify(a) : null, d ? JSON.stringify(d) : null,
  );
}

// ---- Erros do banco em português ----
const MENSAGENS_UNICAS = {
  'equipamentos.patrimonio': 'Já existe um equipamento com este patrimônio.',
  'equipamentos.numero_serie': 'Já existe um equipamento com este número de série.',
  'equipamentos.imei': 'Já existe um equipamento com este IMEI.',
  'funcionarios.matricula': 'Já existe um funcionário com esta matrícula.',
  'funcionarios.cpf': 'Já existe um funcionário com este CPF.',
  'filiais.codigo': 'Já existe uma filial com este código.',
  'categorias.nome': 'Já existe uma categoria com este nome.',
  'linhas.numero': 'Esta linha já está cadastrada.',
  'linhas.iccid': 'Este ICCID já está cadastrado em outra linha.',
  'usuarios.email': 'Já existe um usuário com este e-mail.',
  'cameras.numero_serie': 'Já existe uma câmera com este número de série.',
  'acessos.login_usuario': 'Este e-mail já está cadastrado.',
  'fornecedores_cnpj_filial_uk': 'Este fornecedor (mesmo CNPJ/CPF) já está cadastrado nesta filial.',
  'fornecedores.cnpj': 'Este fornecedor (mesmo CNPJ/CPF) já está cadastrado nesta filial.',
  'vinculos.equipamento_id': 'Este equipamento já está com um funcionário.',
  'transferencias.equipamento_id': 'Este equipamento já tem uma transferência em andamento.',
  'manutencoes.equipamento_id': 'Este equipamento já está em manutenção.',
  'vinculos.termo_numero': 'Duas entregas foram registradas ao mesmo tempo. Tente novamente.',
};

export function traduzirErro(msg = '') {
  const m = String(msg).replace(/^D1_ERROR:\s*/i, '').replace(/:\s*SQLITE_[A-Z_]+.*$/s, '').trim();
  for (const [chave, texto] of Object.entries(MENSAGENS_UNICAS)) if (m.includes(chave)) return texto;
  if (/FOREIGN KEY/i.test(m)) return 'Este registro está ligado a outros cadastros e não pode ser removido.';
  if (/CHECK constraint/i.test(m)) return 'Os dados não atendem às regras do sistema. Confira os campos e tente novamente.';
  return m || 'Erro inesperado.';
}

// Senhas, padrão de desbloqueio e QR code das câmeras só aparecem para
// Administrador e TI, e só na ficha. Nas listas vira apenas "tem ou não tem".
const SEGREDOS = { login_senha: 'tem_senha', login_padrao: 'tem_padrao', qrcode: 'tem_qrcode' };

export function semSenha(linha) {
  if (!linha) return linha;
  const r = { ...linha };
  for (const [campo, indicador] of Object.entries(SEGREDOS)) {
    if (campo in r) { r[indicador] = r[campo] ? 1 : 0; delete r[campo]; }
  }
  return r;
}

export const veSegredos = (usuario) => ['admin', 'ti'].includes(usuario?.perfil);

// ---- Fornecedores: próximo vencimento e fim de contrato ----
export const PERIODOS = { mensal: 1, bimestral: 2, trimestral: 3, semestral: 6, anual: 12 };
const DIA_MS = 86400000;

// Data de hoje no horário de Brasília, no formato AAAA-MM-DD
export const hojeBrasil = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

// Acrescenta: valor_mensal (custo equivalente por mês), proximo_vencimento,
// dias_para_vencer (0 = hoje) e dias_fim_contrato (negativo = já terminou).
// Meses curtos: o dia 31 vira o último dia do mês.
export function comVencimento(f, hoje = hojeBrasil()) {
  const p = PERIODOS[f.periodicidade] || 1;
  const r = {
    ...f,
    valor_mensal: f.valor === null || f.valor === undefined ? null : Math.round((f.valor / p) * 100) / 100,
    proximo_vencimento: null, dias_para_vencer: null, dias_fim_contrato: null,
  };
  const [a, m, d] = hoje.split('-').map(Number);
  const base = Date.UTC(a, m - 1, d);
  if (f.dia_vencimento) {
    for (let i = 0; i <= 12; i++) {
      const ano = a + Math.floor((m - 1 + i) / 12);
      const mes = ((m - 1 + i) % 12) + 1;
      if (p > 1 && ((((mes - (f.mes_referencia || 1)) % p) + p) % p) !== 0) continue;
      const dia = Math.min(f.dia_vencimento, new Date(Date.UTC(ano, mes, 0)).getUTCDate());
      const t = Date.UTC(ano, mes - 1, dia);
      if (t >= base) {
        r.proximo_vencimento = new Date(t).toISOString().slice(0, 10);
        r.dias_para_vencer = Math.round((t - base) / DIA_MS);
        break;
      }
    }
  }
  if (f.contrato_fim) r.dias_fim_contrato = Math.round((Date.parse(f.contrato_fim + 'T00:00:00Z') - base) / DIA_MS);
  return r;
}
