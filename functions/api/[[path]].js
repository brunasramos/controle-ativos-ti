// Ponto de entrada da API: todas as chamadas /api/* passam por aqui.
import { json, erro, ErroApp, traduzirErro } from '../../src/util.js';
import * as A from '../../src/auth.js';
import * as C from '../../src/cadastros.js';
import * as M from '../../src/movimentos.js';
import * as Q from '../../src/consultas.js';

// acesso: publico | leitura (qualquer perfil) | edicao (admin e TI) | admin
const R = (metodo, padrao, acesso, handler) => ({ metodo, partes: padrao.split('/').filter(Boolean), acesso, handler });

const ROTAS = [
  R('GET', '/auth/status', 'publico', A.status),
  R('POST', '/auth/setup', 'publico', A.setup),
  R('POST', '/auth/login', 'publico', A.login),
  R('POST', '/auth/logout', 'publico', A.logout),
  R('GET', '/auth/me', 'leitura', (ctx) => ctx.usuario),
  R('POST', '/auth/senha', 'leitura', A.trocarSenha),

  R('GET', '/usuarios', 'admin', A.listarUsuarios),
  R('POST', '/usuarios', 'admin', A.criarUsuario),
  R('PUT', '/usuarios/:id', 'admin', A.atualizarUsuario),

  R('GET', '/dashboard', 'leitura', Q.dashboard),
  R('GET', '/pendencias', 'leitura', Q.pendencias),
  R('GET', '/movimentacoes', 'leitura', Q.movimentacoes),
  R('GET', '/transferencias', 'leitura', Q.transferencias),
  R('GET', '/vinculos', 'leitura', Q.vinculos),
  R('PUT', '/vinculos/:id/termo', 'edicao', Q.marcarTermo),
  R('GET', '/auditoria', 'admin', Q.listarAuditoria),

  R('GET', '/equipamentos/:id', 'leitura', Q.detalheEquipamento),
  R('GET', '/funcionarios/:id', 'leitura', Q.detalheFuncionario),
  R('GET', '/filiais/:id', 'leitura', Q.detalheFilial),
  R('GET', '/linhas/:id', 'leitura', Q.detalheLinha),
  R('GET', '/cameras/:id', 'leitura', Q.detalheCamera),
  R('GET', '/acessos/:id', 'leitura', Q.detalheAcesso),
  R('GET', '/fornecedores/:id', 'leitura', Q.detalheFornecedor),

  R('POST', '/mov/entregar', 'edicao', M.entregar),
  R('POST', '/mov/devolver', 'edicao', M.devolver),
  R('POST', '/mov/repassar', 'edicao', M.repassar),
  R('POST', '/mov/transferir', 'edicao', M.transferir),
  R('POST', '/transferencias/:id/receber', 'edicao', M.receberTransferencia),
  R('POST', '/transferencias/:id/cancelar', 'edicao', M.cancelarTransferencia),
  R('POST', '/mov/manutencao', 'edicao', M.enviarManutencao),
  R('POST', '/mov/retorno-manutencao', 'edicao', M.retornarManutencao),
  R('POST', '/mov/baixa', 'admin', M.baixar),
  R('POST', '/funcionarios/:id/desligar', 'edicao', M.desligar),
  R('POST', '/funcionarios/:id/reativar', 'edicao', M.reativar),
];

for (const nome of Object.keys(C.CADASTROS)) {
  ROTAS.push(R('GET', `/${nome}`, 'leitura', (ctx) => C.listar(ctx, nome)));
  // Categorias só são mantidas em Configurações, que é exclusiva do administrador.
  const acessoEdicao = nome === 'categorias' ? 'admin' : 'edicao';
  ROTAS.push(R('POST', `/${nome}`, acessoEdicao, (ctx) => C.criar(ctx, nome)));
  ROTAS.push(R('PUT', `/${nome}/:id`, acessoEdicao, (ctx) => C.atualizar(ctx, nome)));
  ROTAS.push(R('DELETE', `/${nome}/:id`, 'admin', (ctx) => C.excluir(ctx, nome)));
}

function casar(rota, partes) {
  if (rota.partes.length !== partes.length) return null;
  const params = {};
  for (let i = 0; i < partes.length; i++) {
    const p = rota.partes[i];
    if (p.startsWith(':')) params[p.slice(1)] = decodeURIComponent(partes[i]);
    else if (p !== partes[i]) return null;
  }
  return params;
}

function permitido(perfil, acesso) {
  if (acesso === 'leitura') return true;
  if (acesso === 'edicao') return perfil === 'admin' || perfil === 'ti';
  if (acesso === 'admin') return perfil === 'admin';
  return false;
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const partes = url.pathname.replace(/^\/api/, '').split('/').filter(Boolean);

  if (!env.DB) return erro(500, 'Banco de dados não configurado. Confira a ligação (binding) "DB" do D1.');

  // Proteção contra requisições vindas de outros sites
  const origem = request.headers.get('origin');
  if (request.method !== 'GET' && origem && new URL(origem).host !== url.host) {
    return erro(403, 'Origem não permitida.');
  }

  try {
    for (const rota of ROTAS) {
      if (rota.metodo !== request.method) continue;
      const params = casar(rota, partes);
      if (!params) continue;

      let usuario = null;
      if (rota.acesso !== 'publico') {
        usuario = await A.usuarioDaSessao(request, env.DB);
        if (!usuario) return erro(401, 'Sua sessão expirou. Entre novamente.');
        if (!permitido(usuario.perfil, rota.acesso)) return erro(403, 'Seu perfil não tem permissão para esta ação.');
      }

      let corpo = {};
      if (request.method === 'POST' || request.method === 'PUT') {
        corpo = await request.json().catch(() => ({}));
        if (!corpo || typeof corpo !== 'object') corpo = {};
      }

      const ctx = { db: env.DB, env, req: request, url, params, corpo, usuario, query: Object.fromEntries(url.searchParams) };
      const resultado = await rota.handler(ctx);
      return resultado instanceof Response ? resultado : json(resultado);
    }
    return erro(404, 'Rota não encontrada.');
  } catch (e) {
    if (e instanceof ErroApp) return erro(e.status, e.message);
    console.error(e);
    return erro(400, traduzirErro(e?.message));
  }
}
