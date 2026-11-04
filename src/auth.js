// Login, sessões e gestão de usuários
import { json, falha, um, todos, stmt, uuid, agora, auditoria } from './util.js';

const HORAS_SESSAO = 12;
const PERFIS = ['admin', 'ti', 'consulta'];
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

function aleatorio(bytes = 32) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return hex(a);
}

async function sha256(texto) {
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(texto)));
}

async function hashSenha(senha, salt) {
  const chave = await crypto.subtle.importKey('raw', enc.encode(senha), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 100000 },
    chave,
    256,
  );
  return hex(bits);
}

function validarSenha(s) {
  if (!s || String(s).length < 8) falha(400, 'A senha precisa ter pelo menos 8 caracteres.');
}

function validarEmail(e) {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(e || '').trim())) falha(400, 'Informe um e-mail válido.');
}

function lerCookie(req, nome) {
  const cookies = req.headers.get('cookie') || '';
  for (const parte of cookies.split(';')) {
    const [k, ...v] = parte.trim().split('=');
    if (k === nome) return decodeURIComponent(v.join('='));
  }
  return null;
}

function montarCookie(req, valor, maxAge) {
  const seguro = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return `sessao=${valor}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${seguro}`;
}

export async function usuarioDaSessao(req, db) {
  const token = lerCookie(req, 'sessao');
  if (!token) return null;
  return um(
    db,
    `SELECT u.id, u.nome, u.email, u.perfil
       FROM sessoes s JOIN usuarios u ON u.id = s.usuario_id
      WHERE s.token_hash = ? AND s.expira_em > ? AND u.ativo = 1`,
    await sha256(token), agora(),
  );
}

async function abrirSessao(ctx, usuarioId) {
  const token = aleatorio();
  const expira = new Date(Date.now() + HORAS_SESSAO * 3600 * 1000).toISOString();
  await ctx.db.batch([
    stmt(ctx.db, 'DELETE FROM sessoes WHERE expira_em < ?', agora()),
    stmt(ctx.db, 'INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES (?, ?, ?)', await sha256(token), usuarioId, expira),
  ]);
  return json({ ok: true }, 200, { 'set-cookie': montarCookie(ctx.req, token, HORAS_SESSAO * 3600) });
}

// GET /auth/status — o sistema ainda precisa do primeiro administrador?
export async function status(ctx) {
  const r = await um(ctx.db, 'SELECT COUNT(*) AS n FROM usuarios');
  return { precisa_configurar: r.n === 0 };
}

// POST /auth/setup — cria o primeiro administrador (só funciona com o banco vazio)
export async function setup(ctx) {
  const r = await um(ctx.db, 'SELECT COUNT(*) AS n FROM usuarios');
  if (r.n > 0) falha(403, 'O sistema já foi configurado. Entre com seu usuário.');
  const { nome, email, senha } = ctx.corpo;
  if (!String(nome || '').trim()) falha(400, 'Informe seu nome.');
  validarEmail(email);
  validarSenha(senha);
  const id = uuid();
  const salt = aleatorio(16);
  await stmt(
    ctx.db,
    'INSERT INTO usuarios (id, nome, email, senha_hash, salt, perfil) VALUES (?, ?, ?, ?, ?, ?)',
    id, String(nome).trim(), String(email).trim().toLowerCase(), await hashSenha(senha, salt), salt, 'admin',
  ).run();
  return abrirSessao(ctx, id);
}

// POST /auth/login
export async function login(ctx) {
  const { email, senha } = ctx.corpo;
  const u = await um(ctx.db, 'SELECT * FROM usuarios WHERE email = ? AND ativo = 1', String(email || '').trim().toLowerCase());
  const hash = u ? await hashSenha(String(senha || ''), u.salt) : null;
  if (!u || hash !== u.senha_hash) falha(401, 'E-mail ou senha incorretos.');
  return abrirSessao(ctx, u.id);
}

// POST /auth/logout
export async function logout(ctx) {
  const token = lerCookie(ctx.req, 'sessao');
  if (token) await stmt(ctx.db, 'DELETE FROM sessoes WHERE token_hash = ?', await sha256(token)).run();
  return json({ ok: true }, 200, { 'set-cookie': montarCookie(ctx.req, '', 0) });
}

// POST /auth/senha — troca a própria senha
export async function trocarSenha(ctx) {
  const { senha_atual, nova_senha } = ctx.corpo;
  const u = await um(ctx.db, 'SELECT * FROM usuarios WHERE id = ?', ctx.usuario.id);
  if ((await hashSenha(String(senha_atual || ''), u.salt)) !== u.senha_hash) falha(400, 'A senha atual está incorreta.');
  validarSenha(nova_senha);
  const salt = aleatorio(16);
  await ctx.db.batch([
    stmt(ctx.db, 'UPDATE usuarios SET senha_hash = ?, salt = ? WHERE id = ?', await hashSenha(nova_senha, salt), salt, u.id),
    auditoria(ctx.db, ctx.usuario, 'usuarios', u.id, 'UPDATE', { senha: '***' }, { senha: 'alterada' }),
  ]);
  return { ok: true };
}

// ---- Gestão de usuários (somente administrador) ----
export function listarUsuarios(ctx) {
  return todos(ctx.db, 'SELECT id, nome, email, perfil, ativo, criado_em FROM usuarios ORDER BY nome COLLATE NOCASE');
}

export async function criarUsuario(ctx) {
  const { nome, email, senha, perfil } = ctx.corpo;
  if (!String(nome || '').trim()) falha(400, 'Informe o nome.');
  validarEmail(email);
  validarSenha(senha);
  if (!PERFIS.includes(perfil)) falha(400, 'Escolha um perfil válido.');
  const id = uuid();
  const salt = aleatorio(16);
  const novo = { id, nome: String(nome).trim(), email: String(email).trim().toLowerCase(), perfil, ativo: 1 };
  await ctx.db.batch([
    stmt(ctx.db, 'INSERT INTO usuarios (id, nome, email, senha_hash, salt, perfil) VALUES (?, ?, ?, ?, ?, ?)',
      id, novo.nome, novo.email, await hashSenha(senha, salt), salt, perfil),
    auditoria(ctx.db, ctx.usuario, 'usuarios', id, 'INSERT', null, novo),
  ]);
  return novo;
}

export async function atualizarUsuario(ctx) {
  const c = ctx.corpo;
  const u = await um(ctx.db, 'SELECT id, nome, email, perfil, ativo FROM usuarios WHERE id = ?', ctx.params.id);
  if (!u) falha(404, 'Usuário não encontrado.');
  const novo = {
    ...u,
    nome: String(c.nome ?? u.nome).trim() || u.nome,
    perfil: c.perfil ?? u.perfil,
    ativo: c.ativo === undefined ? u.ativo : (c.ativo === true || c.ativo === 1 || c.ativo === '1' ? 1 : 0),
  };
  if (!PERFIS.includes(novo.perfil)) falha(400, 'Escolha um perfil válido.');

  if (u.perfil === 'admin' && u.ativo && (novo.perfil !== 'admin' || !novo.ativo)) {
    const r = await um(ctx.db, "SELECT COUNT(*) AS n FROM usuarios WHERE perfil = 'admin' AND ativo = 1");
    if (r.n <= 1) falha(400, 'É preciso manter pelo menos um administrador ativo.');
  }

  const ops = [stmt(ctx.db, 'UPDATE usuarios SET nome = ?, perfil = ?, ativo = ? WHERE id = ?', novo.nome, novo.perfil, novo.ativo, u.id)];
  if (c.senha) {
    validarSenha(c.senha);
    const salt = aleatorio(16);
    ops.push(stmt(ctx.db, 'UPDATE usuarios SET senha_hash = ?, salt = ? WHERE id = ?', await hashSenha(c.senha, salt), salt, u.id));
  }
  if (!novo.ativo || c.senha) ops.push(stmt(ctx.db, 'DELETE FROM sessoes WHERE usuario_id = ?', u.id));
  ops.push(auditoria(ctx.db, ctx.usuario, 'usuarios', u.id, 'UPDATE', u, c.senha ? { ...novo, senha: 'redefinida' } : novo));
  await ctx.db.batch(ops);
  return novo;
}
