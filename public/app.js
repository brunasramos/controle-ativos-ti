/* =====================================================================
   Controle de Ativos de TI — aplicação (front-end)
   ===================================================================== */
'use strict';

// Nome que aparece no termo de responsabilidade e nos relatórios em PDF
const NOME_EMPRESA = 'Nome da sua empresa';

// ---------------------------------------------------------------------
// Constantes
// ---------------------------------------------------------------------
const STATUS = {
  disponivel: ['Disponível', 'verde'],
  em_uso: ['Em uso', 'azul'],
  manutencao: ['Em manutenção', 'ambar'],
  em_transferencia: ['Em transferência', 'roxo'],
  devolvido: ['Devolvido, aguardando conferência', 'teal'],
  baixado: ['Baixado', 'cinza'],
};
const STATUS_LINHA = {
  disponivel: ['Disponível', 'verde'],
  ativa: ['Ativa', 'azul'],
  suspensa: ['Suspensa', 'ambar'],
  cancelada: ['Cancelada', 'cinza'],
};
const STATUS_TRANSF = { em_transito: ['Em trânsito', 'roxo'], recebida: ['Recebida', 'verde'], cancelada: ['Cancelada', 'cinza'] };
const CONSERVACAO = { novo: 'Novo', bom: 'Bom', regular: 'Regular', ruim: 'Ruim', inservivel: 'Inservível' };
const PERFIS = { admin: 'Administrador', ti: 'TI', consulta: 'Consulta' };
const TIPOS_MOV = ['Entrega', 'Devolução', 'Transferência enviada', 'Transferência recebida', 'Transferência cancelada',
  'Envio para manutenção', 'Retorno de manutenção', 'Baixa patrimonial'];
const CORES_STATUS = { disponivel: '#23804f', em_uso: '#2560c9', manutencao: '#c98a12', em_transferencia: '#6c43c9', devolvido: '#157a7a', baixado: '#9aa3aa' };

const estado = { usuario: null, filiais: [], categorias: [], graficos: [] };

// ---------------------------------------------------------------------
// Utilitários
// ---------------------------------------------------------------------
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pode = () => ['admin', 'ti'].includes(estado.usuario?.perfil);
const ehAdmin = () => estado.usuario?.perfil === 'admin';
const rot = (mapa, k) => (mapa[k] ? mapa[k][0] : (k ?? ''));
const selo = (status, mapa = STATUS) => { const [r, c] = mapa[status] || [status, 'cinza']; return `<span class="selo selo-${c}">${esc(r)}</span>`; };
const tag = (p, grande) => `<span class="tag-pat${grande ? ' grande' : ''}">${esc(p)}</span>`;
const val = (v) => (v === null || v === undefined || v === '' ? '—' : v);
const hoje = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const fmtData = (d) => (d ? new Date(d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString('pt-BR') : '—');
const fmtDataHora = (d) => (d ? (d.length === 10 ? fmtData(d) : new Date(d).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })) : '—');
const fmtMoeda = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
const fmtCpf = (c) => (c && c.length === 11 ? `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}` : val(c));
const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;
const ir = (hash) => { if (location.hash === hash) navegar(); else location.hash = hash; };
const qs = (obj) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(obj || {})) if (v !== '' && v !== null && v !== undefined) p.set(k, v);
  const s = p.toString();
  return s ? '?' + s : '';
};

async function api(metodo, caminho, corpo) {
  let r;
  try {
    r = await fetch('/api' + caminho, {
      method: metodo,
      headers: corpo ? { 'content-type': 'application/json' } : {},
      body: corpo ? JSON.stringify(corpo) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new Error('Sem conexão com o servidor. Verifique a internet e tente novamente.');
  }
  let dados = null;
  try { dados = await r.json(); } catch { /* resposta sem corpo */ }
  if (r.status === 401 && !caminho.startsWith('/auth/')) {
    telaLogin('Sua sessão expirou. Entre novamente.');
    throw new Error('Sessão expirada.');
  }
  if (!r.ok) throw new Error(dados?.erro || `Erro ${r.status}`);
  return dados;
}

function toast(msg, tipo = 'ok') {
  const t = document.createElement('div');
  t.className = `toast toast-${tipo}`;
  t.setAttribute('role', tipo === 'erro' ? 'alert' : 'status');
  t.textContent = msg;
  const pilha = $('#toasts');
  while (pilha.children.length >= 3) pilha.firstChild.remove();
  pilha.appendChild(t);
  setTimeout(() => t.remove(), tipo === 'erro' ? 6500 : 3500);
}

// Opções para os campos de seleção
const opcMapa = (mapa) => Object.entries(mapa).map(([valor, v]) => ({ valor, texto: Array.isArray(v) ? v[0] : v }));
const opcFiliais = (somenteAtivas = true, incluirId) => estado.filiais
  .filter((f) => !somenteAtivas || f.ativa || f.id === incluirId)
  .map((f) => ({ valor: f.id, texto: `${f.codigo} - ${f.nome}` }));
const opcCategorias = (somenteAtivas = true, incluirId) => estado.categorias
  .filter((c) => !somenteAtivas || c.ativa || c.id === incluirId)
  .map((c) => ({ valor: c.id, texto: c.nome }));
const opcFuncionarios = (lista) => lista.map((f) => ({ valor: f.id, texto: `${f.nome} (${f.matricula})${f.status === 'desligado' ? ' - desligado' : ''}` }));

async function carregarBase() {
  const [filiais, categorias] = await Promise.all([api('GET', '/filiais'), api('GET', '/categorias')]);
  estado.filiais = filiais;
  estado.categorias = categorias;
}

async function atualizarContador() {
  try {
    const p = await api('GET', '/pendencias');
    const n = p.equipamentos.length + p.linhas.length + p.vencimentos.length + p.contratos.length;
    const el = $('#contadorPendencias');
    if (el) { el.textContent = n; el.hidden = n === 0; }
  } catch { /* silencioso */ }
}

// ---------------------------------------------------------------------
// Formulários em janela (modal)
// ---------------------------------------------------------------------
function campoHtml(c, valor) {
  const v = valor ?? c.padrao ?? '';
  const id = 'f_' + c.nome;
  const largo = c.largo ? ' campo-largo' : '';
  const req = c.obrigatorio ? ' <span class="req" aria-hidden="true">*</span>' : '';
  if (c.tipo === 'checkbox') {
    const marcado = valor === undefined || valor === null ? c.padrao : valor;
    return `<label class="campo campo-check${largo}"><input type="checkbox" name="${c.nome}" ${marcado ? 'checked' : ''}> ${esc(c.rotulo)}</label>`;
  }
  if (c.tipo === 'padrao') {
    return `<div class="campo campo-padrao${largo}"><label>${esc(c.rotulo)}</label>
      <input type="hidden" id="${id}" name="${c.nome}" value="${esc(v)}">
      <div class="padrao-editor" data-padrao-editor="${id}">${svgPadrao(String(v))}</div>
      <div class="padrao-rodape"><button type="button" class="btn btn-sm" data-padrao-limpar="${id}">Limpar desenho</button>
      <small data-padrao-msg="${id}">${esc(c.ajuda || '')}</small></div></div>`;
  }
  let input;
  if (c.tipo === 'select') {
    const vazio = c.vazio === false ? '' : `<option value="">${esc(c.vazio || 'Selecione…')}</option>`;
    input = `<select id="${id}" name="${c.nome}"${c.buscavel ? ` size="${Math.min(6, Math.max(2, c.opcoes.length))}" data-buscavel` : ''}>${c.buscavel ? '' : vazio}${c.opcoes.map((o) => `<option value="${esc(o.valor)}" ${String(o.valor) === String(v) ? 'selected' : ''}>${esc(o.texto)}</option>`).join('')}</select>`;
    if (c.buscavel) input = `<input type="search" class="busca-select" data-busca-para="${id}" placeholder="${esc(c.placeholderBusca || 'Digite o nome para buscar…')}" autocomplete="off">${input}`;
  } else if (c.tipo === 'textarea') {
    input = `<textarea id="${id}" name="${c.nome}" rows="3">${esc(v)}</textarea>`;
  } else {
    input = `<input id="${id}" name="${c.nome}" type="${c.tipo || 'text'}" value="${esc(v)}" ${c.attrs || ''}>`;
  }
  return `<div class="campo${largo}"><label for="${id}">${esc(c.rotulo)}${req}</label>${input}${c.ajuda ? `<small>${esc(c.ajuda)}</small>` : ''}</div>`;
}

// Caixa de texto que filtra as opções de um <select> (ignora acentos e maiúsculas)
const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function ligarBuscaSelect(inp) {
  const sel = document.getElementById(inp.dataset.buscaPara);
  const todas = [...sel.options].map((o) => ({ valor: o.value, texto: o.textContent }));
  inp.addEventListener('input', () => {
    const termos = semAcento(inp.value).split(/\s+/).filter(Boolean);
    const atual = sel.value;
    const achadas = todas.filter((o) => termos.every((t) => semAcento(o.texto).includes(t)));
    sel.innerHTML = achadas.length
      ? achadas.map((o) => `<option value="${esc(o.valor)}">${esc(o.texto)}</option>`).join('')
      : '<option value="" disabled>Nenhum funcionário encontrado</option>';
    sel.value = achadas.some((o) => o.valor === atual) ? atual : (achadas.length === 1 ? achadas[0].valor : '');
  });
  inp.addEventListener('keydown', (e) => {
    // Enter ou seta para baixo leva à lista, sem enviar o formulário
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      if (!sel.value && sel.options.length && !sel.options[0].disabled) sel.value = sel.options[0].value;
      sel.focus();
    }
  });
}

function formulario({ titulo, campos = [], valores = {}, textoBotao = 'Salvar', classeBotao = 'btn-primario', intro = '', enviar }) {
  return new Promise((resolve) => {
    const fundo = document.createElement('div');
    fundo.className = 'modal-fundo';
    fundo.innerHTML = `
      <form class="modal" novalidate role="dialog" aria-modal="true" aria-labelledby="modalTitulo">
        <header><h2 id="modalTitulo">${esc(titulo)}</h2><button type="button" class="btn-icone" data-fechar aria-label="Fechar">×</button></header>
        <div class="modal-corpo">${intro}${campos.length ? `<div class="grade-form">${campos.map((c) => campoHtml(c, valores[c.nome])).join('')}</div>` : ''}<p class="erro-form" hidden></p></div>
        <footer><button type="button" class="btn" data-fechar>Cancelar</button><button type="submit" class="btn ${classeBotao}">${esc(textoBotao)}</button></footer>
      </form>`;
    document.body.appendChild(fundo);
    fundo.querySelectorAll('[data-padrao-editor]').forEach(ligarEditorPadrao);
    fundo.querySelectorAll('[data-busca-para]').forEach(ligarBuscaSelect);
    const form = $('form', fundo);
    const erroEl = $('.erro-form', fundo);
    const anterior = document.activeElement;
    const fechar = (v) => { fundo.remove(); document.removeEventListener('keydown', tecla); anterior?.focus?.(); resolve(v); };
    const tecla = (e) => { if (e.key === 'Escape') fechar(null); };
    document.addEventListener('keydown', tecla);
    fundo.querySelectorAll('[data-fechar]').forEach((b) => { b.onclick = () => fechar(null); });
    fundo.addEventListener('mousedown', (e) => { if (e.target === fundo) fechar(null); });
    form.onsubmit = async (e) => {
      e.preventDefault();
      const dados = {};
      for (const c of campos) {
        const el = form.elements[c.nome];
        if (!el) continue;
        dados[c.nome] = c.tipo === 'checkbox' ? el.checked : el.value.trim();
      }
      const falta = campos.filter((c) => c.obrigatorio && !dados[c.nome]);
      if (falta.length) {
        erroEl.textContent = `Preencha: ${falta.map((c) => c.rotulo).join(', ')}.`;
        erroEl.hidden = false;
        form.elements[falta[0].nome]?.focus();
        return;
      }
      const btn = $('button[type=submit]', form);
      btn.disabled = true;
      erroEl.hidden = true;
      try {
        const r = await enviar(dados);
        fechar(r ?? true);
      } catch (err) {
        erroEl.textContent = err.message;
        erroEl.hidden = false;
        btn.disabled = false;
      }
    };
    setTimeout(() => (form.querySelector('.modal-corpo input, .modal-corpo select, .modal-corpo textarea') || $('button[type=submit]', form)).focus(), 30);
  });
}

// ---------------------------------------------------------------------
// Padrão de desbloqueio (Android): grade 3x3, pontos numerados de 1 a 9
//   1 2 3
//   4 5 6
//   7 8 9
// ---------------------------------------------------------------------
const pontoPadrao = (n) => ({ x: 50 + ((n - 1) % 3) * 100, y: 50 + Math.floor((n - 1) / 3) * 100 });

function svgPadrao(seq = '', extra = '') {
  const usados = [...seq].map(Number).filter((n) => n >= 1 && n <= 9);
  const pts = usados.map(pontoPadrao);
  const linha = pts.length > 1 ? `<polyline points="${pts.map((p) => `${p.x},${p.y}`).join(' ')}" class="padrao-linha"/>` : '';
  const pontos = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
    const p = pontoPadrao(n);
    const ordem = usados.indexOf(n);
    const marcado = ordem >= 0;
    return `${ordem === 0 ? `<circle cx="${p.x}" cy="${p.y}" r="26" class="padrao-inicio"/>` : ''}
      <circle cx="${p.x}" cy="${p.y}" r="${marcado ? 13 : 9}" class="padrao-ponto${marcado ? ' marcado' : ''}"/>
      ${marcado ? `<text x="${p.x + 20}" y="${p.y - 18}" class="padrao-ordem">${ordem + 1}</text>` : ''}`;
  }).join('');
  return `<svg viewBox="0 0 300 300" class="padrao-svg" role="img" aria-label="${usados.length ? `Padrão de desbloqueio: ${usados.join(', ')}` : 'Padrão de desbloqueio vazio'}">${linha}<line class="padrao-dedo" x1="0" y1="0" x2="0" y2="0" hidden/>${pontos}${extra}</svg>`;
}

function ligarEditorPadrao(caixa) {
  const id = caixa.dataset.padraoEditor;
  const input = document.getElementById(id);
  const msg = document.querySelector(`[data-padrao-msg="${id}"]`);
  const ajudaOriginal = msg?.textContent || '';
  let seq = [...(input.value || '')].map(Number);
  let desenhando = false;

  const desenhar = () => { caixa.innerHTML = svgPadrao(seq.join('')); };
  const coord = (ev) => {
    const r = caixa.querySelector('svg').getBoundingClientRect();
    return { x: ((ev.clientX - r.left) / r.width) * 300, y: ((ev.clientY - r.top) / r.height) * 300 };
  };
  const adicionar = (n) => {
    if (seq.includes(n)) return;
    // Como no Android: passar por cima de um ponto do meio também o liga
    const ult = seq[seq.length - 1];
    if (ult) {
      const a = { l: Math.floor((ult - 1) / 3), c: (ult - 1) % 3 };
      const b = { l: Math.floor((n - 1) / 3), c: (n - 1) % 3 };
      if ((a.l + b.l) % 2 === 0 && (a.c + b.c) % 2 === 0) {
        const meio = ((a.l + b.l) / 2) * 3 + (a.c + b.c) / 2 + 1;
        if (!seq.includes(meio)) seq.push(meio);
      }
    }
    seq.push(n);
  };
  const tocar = (ev) => {
    const p = coord(ev);
    for (let n = 1; n <= 9; n++) {
      const q = pontoPadrao(n);
      if (Math.hypot(p.x - q.x, p.y - q.y) < 34) { const antes = seq.length; adicionar(n); if (seq.length !== antes) desenhar(); break; }
    }
    const dedo = caixa.querySelector('.padrao-dedo');
    const ult = seq[seq.length - 1];
    if (dedo && ult) {
      const q = pontoPadrao(ult);
      dedo.setAttribute('x1', q.x); dedo.setAttribute('y1', q.y);
      dedo.setAttribute('x2', p.x); dedo.setAttribute('y2', p.y);
      dedo.removeAttribute('hidden');
    }
  };
  const avisar = (texto, erro) => { if (msg) { msg.textContent = texto; msg.classList.toggle('padrao-erro', !!erro); } };

  caixa.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    desenhando = true;
    seq = [];
    desenhar();
    caixa.setPointerCapture(ev.pointerId);
    tocar(ev);
  });
  caixa.addEventListener('pointermove', (ev) => { if (desenhando) tocar(ev); });
  const soltar = () => {
    if (!desenhando) return;
    desenhando = false;
    if (seq.length && seq.length < 4) {
      avisar('Ligue pelo menos 4 pontos. Desenhe de novo.', true);
      seq = [];
    } else {
      avisar(seq.length ? `Padrão gravado: ${seq.join(' → ')}` : ajudaOriginal);
    }
    input.value = seq.join('');
    desenhar();
  };
  caixa.addEventListener('pointerup', soltar);
  caixa.addEventListener('pointercancel', soltar);
  document.querySelector(`[data-padrao-limpar="${id}"]`)?.addEventListener('click', () => {
    seq = []; input.value = ''; desenhar(); avisar(ajudaOriginal);
  });
}

const confirmar = (titulo, texto, botao = 'Confirmar', classeBotao) => formulario({
  titulo, intro: `<p class="modal-intro">${esc(texto)}</p>`, textoBotao: botao, classeBotao, enviar: async () => true,
});

// ---------------------------------------------------------------------
// Tabelas, listas com filtros e exportação
// ---------------------------------------------------------------------
function celula(c, l) {
  if (c.html) return c.html(l);
  const v = c.texto ? c.texto(l) : l[c.campo];
  return esc(val(v));
}

function tabela(colunas, linhas, { clicavel = false, vazio = 'Nenhum registro encontrado.' } = {}) {
  if (!linhas.length) return `<div class="vazio">${esc(vazio)}</div>`;
  return `<div class="tabela-rolagem"><table class="tabela">
    <thead><tr>${colunas.map((c) => `<th class="${c.classe || ''}">${esc(c.titulo)}</th>`).join('')}</tr></thead>
    <tbody>${linhas.map((l, i) => `<tr data-linha="${i}" ${clicavel ? 'tabindex="0" class="clicavel"' : ''}>${colunas.map((c) => `<td class="${c.classe || ''}">${celula(c, l)}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`;
}

function ligarTabela(container, linhas, aoClicar, acoes = {}) {
  container.querySelectorAll('tr[data-linha]').forEach((tr) => {
    const linha = linhas[tr.dataset.linha];
    if (aoClicar) {
      tr.onclick = () => aoClicar(linha);
      tr.onkeydown = (e) => { if (e.key === 'Enter' && e.target === tr) aoClicar(linha); };
    }
    tr.querySelectorAll('[data-acao]').forEach((b) => {
      b.onclick = async (e) => { e.stopPropagation(); await acoes[b.dataset.acao]?.(linha); };
    });
  });
}

function textoExport(c, l) {
  if (c.texto) return c.texto(l);
  if (c.campo) return l[c.campo];
  return '';
}

function exportar(formato, titulo, colunas, linhas) {
  const cols = colunas.filter((c) => !c.semExportar);
  const dados = linhas.map((l) => cols.map((c) => { const v = textoExport(c, l); return v === null || v === undefined ? '' : v; }));
  const arquivo = `${titulo.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')}-${hoje()}`;
  if (formato === 'xlsx') {
    const ws = XLSX.utils.aoa_to_sheet([cols.map((c) => c.titulo), ...dados]);
    ws['!cols'] = cols.map((c) => ({ wch: Math.min(40, Math.max(10, c.titulo.length + 2)) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Relatorio');
    XLSX.writeFile(wb, arquivo + '.xlsx');
  } else {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(titulo, 14, 15);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    doc.text(`${NOME_EMPRESA} | ${plural(linhas.length, 'registro', 'registros')} | gerado em ${new Date().toLocaleString('pt-BR')} por ${estado.usuario.nome}`, 14, 21);
    doc.autoTable({
      head: [cols.map((c) => c.titulo)], body: dados.map((r) => r.map(String)), startY: 26,
      styles: { fontSize: 7.5, cellPadding: 1.6 }, headStyles: { fillColor: [38, 49, 61] }, alternateRowStyles: { fillColor: [246, 247, 247] },
    });
    doc.save(arquivo + '.pdf');
  }
}

function filtroHtml(f) {
  if (f.tipo === 'busca') {
    const lista = f.sugestoes ? `<datalist id="dl_${f.nome}">${f.sugestoes.map((s) => `<option value="${esc(s)}"></option>`).join('')}</datalist>` : '';
    return `<label class="busca">${esc(f.rotulo || 'Buscar')}<input type="search" name="${f.nome}" placeholder="${esc(f.placeholder || '')}"${lista ? ` list="dl_${f.nome}" autocomplete="off"` : ''}>${lista}</label>`;
  }
  if (f.tipo === 'date') return `<label>${esc(f.rotulo)}<input type="date" name="${f.nome}"></label>`;
  return `<label>${esc(f.rotulo)}<select name="${f.nome}"><option value="">${esc(f.todos || 'Todos')}</option>${f.opcoes.map((o) => `<option value="${esc(o.valor)}">${esc(o.texto)}</option>`).join('')}</select></label>`;
}

async function montarLista(el, cfg) {
  el.innerHTML = `
    <div class="filtros">${(cfg.filtros || []).map(filtroHtml).join('')}
      <span class="contagem" aria-live="polite"></span>
      <div class="exportar"><button class="btn btn-sm" type="button" data-exp="xlsx">Exportar Excel</button><button class="btn btn-sm" type="button" data-exp="pdf">Exportar PDF</button></div>
    </div>
    <div class="resultado"></div>`;
  const valores = { ...(cfg.valores || {}) };
  const res = $('.resultado', el);
  const cont = $('.contagem', el);
  let linhas = [];
  let seq = 0;
  el.querySelectorAll('.filtros [name]').forEach((inp) => { if (valores[inp.name] !== undefined) inp.value = valores[inp.name]; });

  async function recarregar() {
    const minha = ++seq;
    res.innerHTML = '<div class="carregando">Carregando…</div>';
    try {
      let dados = await cfg.carregar(valores);
      if (cfg.ordenar) dados = cfg.ordenar(dados);
      if (minha !== seq) return;
      linhas = dados;
      cont.textContent = plural(linhas.length, 'registro', 'registros');
      res.innerHTML = tabela(cfg.colunas, linhas, { clicavel: !!cfg.aoClicar, vazio: cfg.vazio });
      ligarTabela(res, linhas, cfg.aoClicar, cfg.acoes);
    } catch (e) {
      if (minha === seq) res.innerHTML = `<div class="vazio">${esc(e.message)}</div>`;
    }
  }

  let espera;
  el.querySelectorAll('.filtros [name]').forEach((inp) => {
    inp.addEventListener(inp.type === 'search' ? 'input' : 'change', () => {
      valores[inp.name] = inp.value;
      clearTimeout(espera);
      espera = setTimeout(recarregar, inp.type === 'search' ? 300 : 0);
    });
  });
  el.querySelectorAll('[data-exp]').forEach((b) => {
    b.onclick = () => (linhas.length ? exportar(b.dataset.exp, cfg.tituloExport, cfg.colunas, linhas) : toast('Não há registros para exportar.', 'erro'));
  });
  await recarregar();
  return { recarregar };
}

// Bloco com título, tabela e exportação (para listas fixas)
function blocoTabela(el, { titulo, colunas, linhas, aoClicar, acoes, vazio, exportavel = true, extra = '' }) {
  el.innerHTML = `<div class="bloco-cab"><h2>${esc(titulo)}</h2><div class="acoes">${extra}${exportavel && linhas.length ? '<button class="btn btn-sm" data-exp="xlsx" type="button">Excel</button><button class="btn btn-sm" data-exp="pdf" type="button">PDF</button>' : ''}</div></div>${tabela(colunas, linhas, { clicavel: !!aoClicar, vazio })}`;
  ligarTabela(el, linhas, aoClicar, acoes);
  el.querySelectorAll('[data-exp]').forEach((b) => { b.onclick = () => exportar(b.dataset.exp, titulo, colunas, linhas); });
}

function abas(el, lista, inicial = 0) {
  el.innerHTML = `<div class="abas" role="tablist">${lista.map((a, i) => `<button type="button" role="tab" data-aba="${i}" aria-selected="${i === inicial}">${esc(a.titulo)}</button>`).join('')}</div><div class="aba-conteudo"></div>`;
  const conteudo = $('.aba-conteudo', el);
  const mostrar = (i) => {
    el.querySelectorAll('[data-aba]').forEach((b) => b.setAttribute('aria-selected', String(Number(b.dataset.aba) === i)));
    Promise.resolve()
      .then(() => lista[i].render(conteudo))
      .catch((e) => { conteudo.innerHTML = `<div class="vazio">${esc(e.message)}</div>`; });
  };
  el.querySelectorAll('[data-aba]').forEach((b) => { b.onclick = () => mostrar(Number(b.dataset.aba)); });
  mostrar(inicial);
}

const dados = (pares) => `<dl class="dados">${pares.filter(Boolean).map(([k, v, html]) => `<div><dt>${esc(k)}</dt><dd>${html ? v : esc(val(v))}</dd></div>`).join('')}</dl>`;
const botoesAcao = (lista) => lista.map(([id, texto, classe]) => `<button type="button" class="btn ${classe || ''}" data-btn="${id}">${esc(texto)}</button>`).join('');
function ligarBotoes(el, acoes) {
  el.querySelectorAll('[data-btn]').forEach((b) => {
    b.onclick = async () => { const r = await acoes[b.dataset.btn]?.(); if (r) navegar(); };
  });
}

// Colunas reaproveitadas
const COL = {
  patrimonio: { titulo: 'Patrimônio', campo: 'patrimonio', html: (l) => tag(l.patrimonio) },
  categoria: { titulo: 'Categoria', campo: 'categoria' },
  descricao: { titulo: 'Descrição / modelo', campo: 'descricao' },
  fabricante: { titulo: 'Fabricante', campo: 'fabricante' },
  serie: { titulo: 'Nº de série', campo: 'numero_serie' },
  filial: { titulo: 'Filial', campo: 'filial' },
  responsavel: { titulo: 'Responsável', campo: 'funcionario' },
  status: { titulo: 'Situação', html: (l) => selo(l.status), texto: (l) => rot(STATUS, l.status) },
  conservacao: { titulo: 'Conservação', texto: (l) => CONSERVACAO[l.conservacao] },
};
const COLS_EQUIP = [COL.patrimonio, COL.categoria, COL.descricao, COL.filial, COL.responsavel, COL.status, COL.conservacao];

function timeline(movs) {
  if (!movs.length) return '<p class="fraco">Nenhuma movimentação registrada ainda.</p>';
  return `<ul class="timeline">${movs.map((m) => {
    const onde = m.filial_destino ? `${m.filial} para ${m.filial_destino}` : (m.filial || '');
    const partes = [m.funcionario, onde, m.observacoes, m.usuario && `por ${m.usuario}`].filter(Boolean);
    return `<li><div class="quando">${esc(fmtDataHora(m.data))}</div>
      <div><div class="oque">${esc(m.tipo)} <a href="#/equipamentos/${esc(m.equipamento_id)}">${tag(m.patrimonio)}</a> ${esc(m.equipamento || '')}</div>
      <div class="detalhe">${esc(partes.join(' | '))}</div></div></li>`;
  }).join('')}</ul>`;
}

// ---------------------------------------------------------------------
// Termo de responsabilidade (PDF)
// ---------------------------------------------------------------------
function gerarTermo(func, itens) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const numeros = itens.map((i) => i.termo_numero).filter(Boolean);
  let y = 18;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
  doc.text('TERMO DE RESPONSABILIDADE', 105, y, { align: 'center' }); y += 6;
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10);
  doc.text('Guarda e uso de equipamentos de tecnologia da informação', 105, y, { align: 'center' }); y += 9;
  doc.setFontSize(9);
  doc.text(`${NOME_EMPRESA}${numeros.length ? `   |   Termo nº ${numeros.join(', ')}` : ''}`, 14, y); y += 4;

  doc.autoTable({
    startY: y, theme: 'plain', styles: { fontSize: 9, cellPadding: 1.2 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 42 } },
    body: [
      ['Colaborador', func.nome || ''],
      ['Matrícula', func.matricula || ''],
      ['CPF', func.cpf ? fmtCpf(func.cpf) : ''],
      ['Cargo / departamento', [func.cargo, func.departamento].filter(Boolean).join(' / ')],
      ['Filial', func.filial || ''],
    ],
  });
  y = doc.lastAutoTable.finalY + 5;

  doc.autoTable({
    startY: y,
    head: [['Patrimônio', 'Equipamento', 'Identificação', 'Conservação', 'Entrega']],
    body: itens.map((i) => {
      const telefones = [...new Set([i.numero_telefone, ...(i.linhas_numeros || '').split(', ')].filter(Boolean))];
      return [
        i.patrimonio,
        `${i.equipamento || i.descricao || ''}${i.categoria ? ` (${i.categoria})` : ''}`,
        [
          i.numero_serie && `S/N: ${i.numero_serie}`,
          i.imei && `IMEI: ${i.imei}`,
          telefones.length && `Telefone: ${telefones.join(', ')}`,
          i.login_usuario && `E-mail: ${i.login_usuario}`,
        ].filter(Boolean).join('\n') || '-',
        CONSERVACAO[i.conservacao_entrega] || '',
        fmtData(i.data_entrega),
      ];
    }),
    styles: { fontSize: 8.5, cellPadding: 1.8 }, headStyles: { fillColor: [38, 49, 61] },
    columnStyles: { 2: { cellWidth: 62 } },
  });
  y = doc.lastAutoTable.finalY + 8;

  const clausulas = [
    'Declaro ter recebido os equipamentos relacionados acima, em funcionamento e no estado de conservação indicado, para uso exclusivo nas minhas atividades profissionais.',
    'Comprometo-me a zelar pela guarda e conservação dos equipamentos, a não emprestá-los ou cedê-los a terceiros e a não instalar programas ou fazer alterações sem autorização do departamento de TI.',
    'Em caso de defeito, perda, furto ou roubo, comunicarei imediatamente o departamento de TI. Em caso de furto ou roubo, apresentarei o boletim de ocorrência.',
    'Devolverei os equipamentos sempre que solicitado e no meu desligamento, nas mesmas condições em que os recebi, ressalvado o desgaste natural pelo uso.',
    'Estou ciente de que danos causados por mau uso, negligência ou dolo poderão ser de minha responsabilidade, conforme a legislação vigente e as políticas internas da empresa.',
  ];
  doc.setFontSize(9);
  clausulas.forEach((c, i) => {
    const linhas = doc.splitTextToSize(`${i + 1}. ${c}`, 182);
    if (y + linhas.length * 4.4 > 272) { doc.addPage(); y = 20; }
    doc.text(linhas, 14, y);
    y += linhas.length * 4.4 + 1.8;
  });

  if (y > 232) { doc.addPage(); y = 30; }
  y += 6;
  doc.text(`__________________________, ${new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}.`, 14, y);
  y += 24;
  doc.line(14, y, 94, y); doc.line(116, y, 196, y); y += 5;
  doc.text(func.nome || 'Colaborador', 54, y, { align: 'center' });
  doc.text(estado.usuario.nome, 156, y, { align: 'center' }); y += 4.5;
  doc.setFontSize(8);
  doc.text('Colaborador', 54, y, { align: 'center' });
  doc.text('Departamento de TI', 156, y, { align: 'center' });
  doc.save(`termo-${func.matricula || 'colaborador'}-${hoje()}.pdf`);
}

function termoDoVinculo(v) {
  gerarTermo({ nome: v.funcionario, matricula: v.matricula, cpf: v.cpf, cargo: v.cargo, departamento: v.departamento, filial: v.filial }, [v]);
}

// ---------------------------------------------------------------------
// Ações de movimentação (usadas em várias telas)
// ---------------------------------------------------------------------
async function perguntarTermo(vinculo) {
  if (await confirmar('Gerar o termo de responsabilidade?', 'O PDF sai pronto para imprimir e colher a assinatura do funcionário.', 'Gerar termo')) {
    termoDoVinculo(vinculo);
  }
}

async function acaoEntregar(e) {
  const funcs = await api('GET', `/funcionarios${qs({ status: 'ativo', filial_id: e.filial_id })}`);
  if (!funcs.length) {
    toast(`Não há funcionários ativos na filial ${e.filial}. Cadastre o funcionário ou transfira o equipamento antes.`, 'erro');
    return false;
  }
  const v = await formulario({
    titulo: `Entregar ${e.patrimonio}`,
    intro: `<p class="modal-intro">${esc(e.descricao)}, na filial ${esc(e.filial)}. Só aparecem funcionários ativos desta filial.</p>`,
    campos: [
      { nome: 'funcionario_id', rotulo: 'Funcionário', tipo: 'select', obrigatorio: true, largo: true, buscavel: true, opcoes: opcFuncionarios(funcs) },
      { nome: 'conservacao', rotulo: 'Estado na entrega', tipo: 'select', vazio: false, opcoes: opcMapa(CONSERVACAO) },
      { nome: 'data', rotulo: 'Data da entrega', tipo: 'date' },
      { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largo: true },
    ],
    valores: { conservacao: e.conservacao, data: hoje() },
    textoBotao: 'Registrar entrega',
    enviar: (d) => api('POST', '/mov/entregar', { ...d, equipamento_id: e.id }),
  });
  if (!v) return false;
  toast('Entrega registrada.');
  await perguntarTermo(v);
  return true;
}

async function acaoEntregarParaFuncionario(f) {
  const [disp, dev] = await Promise.all([
    api('GET', `/equipamentos${qs({ status: 'disponivel', filial_id: f.filial_id })}`),
    api('GET', `/equipamentos${qs({ status: 'devolvido', filial_id: f.filial_id })}`),
  ]);
  const lista = [...disp, ...dev];
  if (!lista.length) {
    toast(`Não há equipamentos disponíveis na filial ${f.filial}.`, 'erro');
    return false;
  }
  const v = await formulario({
    titulo: `Entregar equipamento para ${f.nome}`,
    intro: `<p class="modal-intro">Só aparecem equipamentos disponíveis na filial ${esc(f.filial)}.</p>`,
    campos: [
      { nome: 'equipamento_id', rotulo: 'Equipamento', tipo: 'select', obrigatorio: true, largo: true, opcoes: lista.map((e) => ({ valor: e.id, texto: `${e.patrimonio} - ${e.descricao} (${e.categoria})` })) },
      { nome: 'conservacao', rotulo: 'Estado na entrega', tipo: 'select', vazio: false, opcoes: opcMapa(CONSERVACAO) },
      { nome: 'data', rotulo: 'Data da entrega', tipo: 'date' },
      { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largo: true },
    ],
    valores: { conservacao: 'bom', data: hoje() },
    textoBotao: 'Registrar entrega',
    enviar: (d) => api('POST', '/mov/entregar', { ...d, funcionario_id: f.id }),
  });
  if (!v) return false;
  toast('Entrega registrada.');
  await perguntarTermo(v);
  return true;
}

async function acaoDevolver(e) {
  const v = await formulario({
    titulo: `Devolução de ${e.patrimonio}`,
    intro: e.funcionario ? `<p class="modal-intro">Devolvido por ${esc(e.funcionario)}. O vínculo é encerrado e fica no histórico.</p>` : '',
    campos: [
      { nome: 'conservacao', rotulo: 'Estado na devolução', tipo: 'select', vazio: false, opcoes: opcMapa(CONSERVACAO) },
      { nome: 'status_final', rotulo: 'Para onde vai', tipo: 'select', vazio: false, opcoes: [
        { valor: 'disponivel', texto: 'Volta para o estoque (disponível)' },
        { valor: 'devolvido', texto: 'Aguarda conferência do TI' },
      ] },
      { nome: 'data', rotulo: 'Data da devolução', tipo: 'date' },
      { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largo: true },
    ],
    valores: { conservacao: e.conservacao, data: hoje() },
    textoBotao: 'Registrar devolução',
    enviar: (d) => api('POST', '/mov/devolver', { ...d, equipamento_id: e.id }),
  });
  if (!v) return false;
  toast('Devolução registrada.');
  atualizarContador();
  return true;
}

async function acaoDevolverTodos(func, itens) {
  const r = await formulario({
    titulo: `Devolver todos os equipamentos de ${func.nome}`,
    intro: `<p class="modal-intro">Serão registradas ${plural(itens.length, 'devolução', 'devoluções')}: ${esc(itens.map((i) => i.patrimonio).join(', '))}. Se algum item estiver em estado diferente, registre-o individualmente.</p>`,
    campos: [
      { nome: 'conservacao', rotulo: 'Estado na devolução', tipo: 'select', vazio: false, opcoes: opcMapa(CONSERVACAO) },
      { nome: 'status_final', rotulo: 'Para onde vão', tipo: 'select', vazio: false, opcoes: [
        { valor: 'disponivel', texto: 'Voltam para o estoque (disponíveis)' },
        { valor: 'devolvido', texto: 'Aguardam conferência do TI' },
      ] },
      { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largo: true },
    ],
    valores: { conservacao: 'bom' },
    textoBotao: 'Registrar devoluções',
    enviar: async (d) => {
      const erros = [];
      for (const i of itens) {
        try { await api('POST', '/mov/devolver', { ...d, equipamento_id: i.equipamento_id }); } catch (e) { erros.push(`${i.patrimonio}: ${e.message}`); }
      }
      if (erros.length === itens.length) throw new Error(erros.join(' '));
      return { erros };
    },
  });
  if (!r) return false;
  if (r.erros.length) toast(`Algumas devoluções não foram registradas: ${r.erros.join(' ')}`, 'erro');
  else toast('Devoluções registradas.');
  atualizarContador();
  return true;
}

async function acaoRepassar(e) {
  const funcs = (await api('GET', `/funcionarios${qs({ status: 'ativo', filial_id: e.filial_id })}`)).filter((f) => f.id !== e.funcionario_id);
  if (!funcs.length) { toast('Não há outro funcionário ativo nesta filial.', 'erro'); return false; }
  const v = await formulario({
    titulo: `Repassar ${e.patrimonio}`,
    intro: `<p class="modal-intro">Registra a devolução de ${esc(e.funcionario)} e a entrega ao novo responsável de uma vez só.</p>`,
    campos: [
      { nome: 'funcionario_id', rotulo: 'Novo responsável', tipo: 'select', obrigatorio: true, largo: true, buscavel: true, opcoes: opcFuncionarios(funcs) },
      { nome: 'conservacao', rotulo: 'Estado do equipamento', tipo: 'select', vazio: false, opcoes: opcMapa(CONSERVACAO) },
      { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largo: true },
    ],
    valores: { conservacao: e.conservacao },
    textoBotao: 'Repassar',
    enviar: (d) => api('POST', '/mov/repassar', { ...d, equipamento_id: e.id }),
  });
  if (!v) return false;
  toast('Repasse registrado.');
  await perguntarTermo(v);
  return true;
}

async function acaoTransferir(e) {
  const destinos = opcFiliais(true).filter((o) => o.valor !== e.filial_id);
  if (!destinos.length) { toast('Cadastre outra filial ativa para transferir.', 'erro'); return false; }
  const campos = [
    { nome: 'filial_destino_id', rotulo: 'Filial de destino', tipo: 'select', obrigatorio: true, largo: true, opcoes: destinos },
  ];
  if (!e.funcionario_id) {
    const funcs = await api('GET', '/funcionarios?status=ativo');
    campos.push({ nome: 'funcionario_id', rotulo: 'Destinado a (opcional)', tipo: 'select', vazio: 'Ninguém em específico', largo: true, opcoes: opcFuncionarios(funcs), ajuda: 'Apenas informativo. A entrega é registrada depois do recebimento.' });
  }
  campos.push({ nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largo: true });
  const v = await formulario({
    titulo: `Transferir ${e.patrimonio}`,
    intro: `<p class="modal-intro">Sai de ${esc(e.filial)}. O equipamento fica "em transferência" até a filial de destino confirmar o recebimento.${e.funcionario ? ` Continua sob responsabilidade de ${esc(e.funcionario)}.` : ''}</p>`,
    campos,
    textoBotao: 'Enviar transferência',
    enviar: (d) => api('POST', '/mov/transferir', { ...d, equipamento_id: e.id }),
  });
  if (!v) return false;
  toast('Transferência registrada. Aguardando recebimento.');
  return true;
}

async function acaoReceber(t) {
  const v = await formulario({
    titulo: `Confirmar recebimento de ${t.patrimonio}`,
    intro: `<p class="modal-intro">De ${esc(t.filial_origem)} para ${esc(t.filial_destino)}. A filial do equipamento passa a ser ${esc(t.filial_destino)}.</p>`,
    campos: [{ nome: 'observacoes', rotulo: 'Observações do recebimento', tipo: 'textarea', largo: true }],
    textoBotao: 'Confirmar recebimento',
    enviar: (d) => api('POST', `/transferencias/${t.id}/receber`, d),
  });
  if (!v) return false;
  toast('Recebimento confirmado.');
  return true;
}

async function acaoCancelarTransferencia(t) {
  const v = await formulario({
    titulo: `Cancelar transferência de ${t.patrimonio}`,
    intro: '<p class="modal-intro">O equipamento volta à situação anterior, na filial de origem.</p>',
    campos: [{ nome: 'motivo', rotulo: 'Motivo do cancelamento', tipo: 'textarea', obrigatorio: true, largo: true }],
    textoBotao: 'Cancelar transferência', classeBotao: 'btn-perigo',
    enviar: (d) => api('POST', `/transferencias/${t.id}/cancelar`, d),
  });
  if (!v) return false;
  toast('Transferência cancelada.');
  return true;
}

async function acaoManutencao(e) {
  const v = await formulario({
    titulo: `Enviar ${e.patrimonio} para manutenção`,
    intro: e.funcionario ? `<p class="modal-intro">O equipamento continua vinculado a ${esc(e.funcionario)} durante a manutenção.</p>` : '',
    campos: [
      { nome: 'motivo', rotulo: 'Motivo / defeito', tipo: 'textarea', obrigatorio: true, largo: true },
      { nome: 'fornecedor', rotulo: 'Assistência / fornecedor', largo: true },
    ],
    textoBotao: 'Enviar para manutenção',
    enviar: (d) => api('POST', '/mov/manutencao', { ...d, equipamento_id: e.id }),
  });
  if (!v) return false;
  toast('Envio para manutenção registrado.');
  return true;
}

async function acaoRetornarManutencao(e) {
  const v = await formulario({
    titulo: `Retorno de manutenção de ${e.patrimonio}`,
    intro: `<p class="modal-intro">${e.funcionario ? `Volta a ficar em uso com ${esc(e.funcionario)}.` : 'Volta para o estoque como disponível.'}</p>`,
    campos: [
      { nome: 'conservacao', rotulo: 'Estado no retorno', tipo: 'select', vazio: false, opcoes: opcMapa(CONSERVACAO) },
      { nome: 'custo', rotulo: 'Custo (R$)', tipo: 'number', attrs: 'step="0.01" min="0"' },
      { nome: 'solucao', rotulo: 'Serviço realizado', tipo: 'textarea', largo: true },
    ],
    valores: { conservacao: e.conservacao },
    textoBotao: 'Registrar retorno',
    enviar: (d) => api('POST', '/mov/retorno-manutencao', { ...d, equipamento_id: e.id }),
  });
  if (!v) return false;
  toast('Retorno registrado.');
  return true;
}

async function acaoExcluirEquipamento(e) {
  const v = await formulario({
    titulo: `Excluir ${e.patrimonio}?`,
    intro: `<p class="modal-intro">O cadastro de <strong>${esc(e.descricao)}</strong> será apagado definitivamente. Só é possível excluir equipamentos que nunca foram entregues, transferidos, enviados para manutenção nem ligados a uma linha. Se ele já tem histórico, use "Dar baixa".</p>`,
    textoBotao: 'Excluir equipamento', classeBotao: 'btn-perigo',
    enviar: () => api('DELETE', `/equipamentos/${e.id}`),
  });
  if (!v) return false;
  toast('Equipamento excluído.');
  return true;
}

async function acaoBaixa(e) {
  const v = await formulario({
    titulo: `Dar baixa em ${e.patrimonio}`,
    intro: '<p class="modal-intro">A baixa patrimonial tira o equipamento de circulação de forma definitiva. Todo o histórico continua disponível para consulta.</p>',
    campos: [
      { nome: 'motivo', rotulo: 'Motivo da baixa', tipo: 'textarea', obrigatorio: true, largo: true },
      { nome: 'data', rotulo: 'Data da baixa', tipo: 'date' },
    ],
    valores: { data: hoje() },
    textoBotao: 'Dar baixa', classeBotao: 'btn-perigo',
    enviar: (d) => api('POST', '/mov/baixa', { ...d, equipamento_id: e.id }),
  });
  if (!v) return false;
  toast('Baixa registrada.');
  return true;
}

async function alternarTermo(vinculoId, assinado) {
  await api('PUT', `/vinculos/${vinculoId}/termo`, { assinado });
  toast(assinado ? 'Termo marcado como assinado.' : 'Marcação de termo assinado removida.');
  return true;
}

// ---------------------------------------------------------------------
// Formulários de cadastro
// ---------------------------------------------------------------------
function formEquipamento(e = null) {
  const novo = !e;
  const campos = [
    { nome: 'patrimonio', rotulo: 'Patrimônio / código interno', obrigatorio: true },
    { nome: 'categoria_id', rotulo: 'Categoria', tipo: 'select', obrigatorio: true, opcoes: opcCategorias(true, e?.categoria_id) },
    { nome: 'descricao', rotulo: 'Descrição / modelo', obrigatorio: true, largo: true },
    { nome: 'fabricante', rotulo: 'Fabricante' },
    { nome: 'numero_serie', rotulo: 'Número de série' },
    { nome: 'imei', rotulo: 'IMEI', ajuda: 'Para celulares: 15 dígitos.', attrs: 'inputmode="numeric"' },
    { nome: 'numero_telefone', rotulo: 'Número do telefone' },
    { nome: 'operadora', rotulo: 'Operadora' },
    { nome: 'login_usuario', rotulo: 'E-mail / login da conta', attrs: 'autocomplete="off"', ajuda: 'Conta configurada no equipamento (Google, Microsoft, e-mail corporativo…).' },
    { nome: 'login_senha', rotulo: 'Senha da conta', tipo: 'password', attrs: 'autocomplete="new-password"', ajuda: 'Visível só para Administrador e TI.' },
    { nome: 'login_padrao', rotulo: 'Padrão de desbloqueio (desenho)', tipo: 'padrao', largo: true, ajuda: 'Para celular Android: arraste o dedo ou o mouse ligando as bolinhas na mesma ordem do aparelho. Visível só para Administrador e TI.' },
    { nome: 'vpn_instalada', rotulo: 'VPN já está instalada?', tipo: 'select', vazio: false, opcoes: [{ valor: '0', texto: 'Não' }, { valor: '1', texto: 'Sim' }], padrao: '0' },
    { nome: 'data_aquisicao', rotulo: 'Data de aquisição', tipo: 'date' },
    { nome: 'nota_fiscal', rotulo: 'Nota fiscal' },
    { nome: 'valor_aquisicao', rotulo: 'Valor de aquisição (R$)', tipo: 'number', attrs: 'step="0.01" min="0"' },
    { nome: 'conservacao', rotulo: 'Estado de conservação', tipo: 'select', vazio: false, opcoes: opcMapa(CONSERVACAO), padrao: 'bom' },
  ];
  if (novo) campos.push({ nome: 'filial_id', rotulo: 'Filial onde está', tipo: 'select', obrigatorio: true, opcoes: opcFiliais(true) });
  campos.push({ nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largo: true });
  const aberto = formulario({
    titulo: novo ? 'Cadastrar equipamento' : `Editar ${e.patrimonio}`,
    intro: novo ? '<p class="modal-intro">O equipamento entra como disponível na filial escolhida. Para entregar a alguém, use "Entregar" na ficha dele.</p>'
      : '<p class="modal-intro">Situação, filial e responsável mudam apenas pelas movimentações (entrega, devolução, transferência).</p>',
    campos, valores: e || {},
    textoBotao: novo ? 'Cadastrar' : 'Salvar alterações',
    enviar: async (d) => {
      const r = await api(novo ? 'POST' : 'PUT', novo ? '/equipamentos' : `/equipamentos/${e.id}`, d);
      toast(novo ? 'Equipamento cadastrado.' : 'Alterações salvas.');
      return r;
    },
  });
  // A pergunta da VPN só aparece nas categorias marcadas com "Usa VPN";
  // o padrão de desbloqueio, só nas que têm IMEI (celulares)
  const selCat = $('#f_categoria_id');
  const campoVpn = $('#f_vpn_instalada')?.closest('.campo');
  const campoPadrao = $('#f_login_padrao')?.closest('.campo');
  if (selCat && campoVpn && campoPadrao) {
    const ajustar = () => {
      campoVpn.hidden = !categoriaUsaVpn(selCat.value);
      campoPadrao.hidden = !(categoriaTemImei(selCat.value) || $('#f_login_padrao').value);
    };
    selCat.addEventListener('change', ajustar);
    ajustar();
  }
  return aberto;
}

const categoriaUsaVpn = (id) => !!estado.categorias.find((c) => c.id === id)?.usa_vpn;
const categoriaTemImei = (id) => !!estado.categorias.find((c) => c.id === id)?.usa_imei;
const textoVpn = (v) => (v === 1 ? 'Instalada' : v === 0 ? 'Não instalada' : '—');

function formFuncionario(f = null) {
  const novo = !f;
  return formulario({
    titulo: novo ? 'Cadastrar funcionário' : `Editar ${f.nome}`,
    campos: [
      { nome: 'matricula', rotulo: 'Matrícula', obrigatorio: true },
      { nome: 'cpf', rotulo: 'CPF', attrs: 'inputmode="numeric"' },
      { nome: 'nome', rotulo: 'Nome completo', obrigatorio: true, largo: true },
      { nome: 'cargo', rotulo: 'Cargo' },
      { nome: 'departamento', rotulo: 'Departamento' },
      { nome: 'filial_id', rotulo: 'Filial', tipo: 'select', obrigatorio: true, opcoes: opcFiliais(true, f?.filial_id) },
      { nome: 'data_admissao', rotulo: 'Data de admissão', tipo: 'date' },
    ],
    valores: f ? { ...f, cpf: f.cpf ? fmtCpf(f.cpf) : '' } : {},
    textoBotao: novo ? 'Cadastrar' : 'Salvar alterações',
    enviar: async (d) => {
      const r = await api(novo ? 'POST' : 'PUT', novo ? '/funcionarios' : `/funcionarios/${f.id}`, d);
      toast(novo ? 'Funcionário cadastrado.' : 'Alterações salvas.');
      return r;
    },
  });
}

function formFilial(fi = null) {
  const nova = !fi;
  return formulario({
    titulo: nova ? 'Cadastrar filial' : `Editar ${fi.nome}`,
    campos: [
      { nome: 'codigo', rotulo: 'Código', obrigatorio: true },
      { nome: 'nome', rotulo: 'Nome', obrigatorio: true },
      { nome: 'cidade', rotulo: 'Cidade' },
      { nome: 'uf', rotulo: 'UF', attrs: 'maxlength="2"' },
      { nome: 'responsavel', rotulo: 'Responsável pela filial', largo: true },
      { nome: 'ativa', rotulo: 'Filial ativa', tipo: 'checkbox', padrao: true, largo: true },
    ],
    valores: fi || {},
    textoBotao: nova ? 'Cadastrar' : 'Salvar alterações',
    enviar: async (d) => {
      const r = await api(nova ? 'POST' : 'PUT', nova ? '/filiais' : `/filiais/${fi.id}`, d);
      await carregarBase();
      toast(nova ? 'Filial cadastrada.' : 'Alterações salvas.');
      return r;
    },
  });
}

async function formLinha(l = null, foco = null) {
  const nova = !l;
  const [funcs, equips] = await Promise.all([
    api('GET', '/funcionarios?status=ativo'),
    api('GET', '/equipamentos'),
  ]);
  const aparelhos = equips.filter((e) => e.usa_linha);
  if (l?.funcionario_id && !funcs.some((f) => f.id === l.funcionario_id)) funcs.push({ id: l.funcionario_id, nome: l.funcionario, matricula: l.matricula, status: 'desligado' });
  const todos = {
    numero: { nome: 'numero', rotulo: 'Número da linha', obrigatorio: true },
    operadora: { nome: 'operadora', rotulo: 'Operadora', obrigatorio: true },
    plano: { nome: 'plano', rotulo: 'Plano contratado' },
    numero_chip: { nome: 'numero_chip', rotulo: 'Número do chip' },
    iccid: { nome: 'iccid', rotulo: 'ICCID' },
    status: { nome: 'status', rotulo: 'Situação', tipo: 'select', vazio: false, opcoes: opcMapa(STATUS_LINHA), padrao: 'disponivel', ajuda: 'Disponível e Cancelada não podem ter responsável.' },
    filial_id: { nome: 'filial_id', rotulo: 'Filial', tipo: 'select', vazio: 'Nenhuma', opcoes: opcFiliais(true, l?.filial_id) },
    funcionario_id: { nome: 'funcionario_id', rotulo: 'Funcionário responsável', tipo: 'select', vazio: 'Nenhum', largo: true, opcoes: opcFuncionarios(funcs) },
    aparelho_id: { nome: 'aparelho_id', rotulo: 'Aparelho vinculado', tipo: 'select', vazio: 'Nenhum', largo: true, opcoes: aparelhos.map((e) => ({ valor: e.id, texto: `${e.patrimonio} - ${e.descricao}${e.funcionario ? ` (com ${e.funcionario})` : ''}` })) },
    observacoes: { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largo: true },
  };
  const titulos = { chip: 'Trocar chip', responsavel: 'Transferir linha para outro funcionário', aparelho: 'Trocar aparelho', status: 'Alterar situação' };
  const grupos = {
    chip: ['iccid', 'numero_chip'],
    responsavel: ['funcionario_id', 'filial_id', 'status'],
    aparelho: ['aparelho_id'],
    status: ['status'],
  };
  const campos = (foco ? grupos[foco] : Object.keys(todos)).map((k) => todos[k]);
  const valores = l ? { ...l } : {};
  if (foco === 'responsavel' && l?.status !== 'ativa') valores.status = 'ativa';
  if (foco === 'chip') { valores.iccid = ''; valores.numero_chip = ''; }
  return formulario({
    titulo: nova ? 'Cadastrar linha' : (foco ? `${titulos[foco]}: ${l.numero}` : `Editar linha ${l.numero}`),
    intro: foco ? '<p class="modal-intro">A alteração fica registrada no histórico da linha.</p>' : '',
    campos, valores,
    textoBotao: nova ? 'Cadastrar' : 'Salvar',
    enviar: async (d) => {
      if (['disponivel', 'cancelada'].includes(d.status) && 'funcionario_id' in d && d.funcionario_id) {
        throw new Error('Para ter responsável, a linha precisa estar Ativa ou Suspensa.');
      }
      const r = await api(nova ? 'POST' : 'PUT', nova ? '/linhas' : `/linhas/${l.id}`, d);
      toast(nova ? 'Linha cadastrada.' : 'Linha atualizada.');
      atualizarContador();
      return r;
    },
  });
}

// ---------------------------------------------------------------------
// PÁGINA: Painel
// ---------------------------------------------------------------------
function criarGrafico(id, cfg) {
  const cv = document.getElementById(id);
  if (!cv || !window.Chart) return;
  estado.graficos.push(new Chart(cv, cfg));
}

async function paginaPainel(el) {
  const d = await api('GET', '/dashboard');
  const i = d.indicadores;
  const ind = (valor, rotulo, href, alerta) => `<a class="indicador${alerta ? ' alerta' : ''}" href="${href}"><div class="valor">${valor}</div><div class="rotulo">${esc(rotulo)}</div></a>`;
  el.innerHTML = `
    <div class="topo-pagina"><div><h1>Painel</h1><p class="sub">Onde estão os equipamentos de TI e com quem, em todas as filiais.</p></div></div>
    ${i.equipamentos_pendentes ? `<div class="aviso"><p><strong>${plural(i.desligados_com_pendencia, 'funcionário desligado ainda está', 'funcionários desligados ainda estão')}</strong> com ${plural(i.equipamentos_pendentes, 'equipamento', 'equipamentos')} para devolver.</p><a class="btn btn-sm" href="#/pendencias">Ver pendências</a></div>` : ''}
    ${d.fornecedores.vencimentos ? `<div class="aviso neutro"><p>${plural(d.fornecedores.vencimentos, 'cobrança de fornecedor vence', 'cobranças de fornecedores vencem')} nos próximos 7 dias${d.fornecedores.valor_vencimentos ? ` (${esc(fmtMoeda(d.fornecedores.valor_vencimentos))})` : ''}.</p><a class="btn btn-sm" href="#/pendencias">Ver vencimentos</a></div>` : ''}
    ${d.fornecedores.contratos ? `<div class="aviso neutro"><p>${plural(d.fornecedores.contratos, 'contrato de fornecedor termina', 'contratos de fornecedores terminam')} em até 30 dias (ou já terminou).</p><a class="btn btn-sm" href="#/pendencias">Ver contratos</a></div>` : ''}
    ${i.linhas_pendentes ? `<div class="aviso neutro"><p>${plural(i.linhas_pendentes, 'linha telefônica continua', 'linhas telefônicas continuam')} com funcionários desligados.</p><a class="btn btn-sm" href="#/pendencias">Resolver</a></div>` : ''}
    <div class="indicadores">
      ${ind(i.total_equipamentos, 'Equipamentos cadastrados', '#/equipamentos')}
      ${ind(i.em_uso, 'Em uso', '#/equipamentos?status=em_uso')}
      ${ind(i.disponiveis, 'Disponíveis em estoque', '#/equipamentos?status=disponivel')}
      ${ind(i.em_manutencao, 'Em manutenção', '#/equipamentos?status=manutencao')}
      ${ind(i.em_transferencia, 'Em transferência', '#/movimentacoes')}
      ${ind(i.sem_responsavel, 'Sem responsável', '#/equipamentos?sem_responsavel=1')}
      ${ind(i.funcionarios_com_equipamentos, 'Funcionários com equipamentos', '#/funcionarios')}
      ${ind(i.filiais_ativas, 'Filiais ativas', '#/filiais')}
      ${ind(i.desligados_com_pendencia, 'Desligados com pendência', '#/pendencias', i.desligados_com_pendencia > 0)}
      ${ind(i.linhas_ativas, 'Linhas ativas', '#/linhas?status=ativa')}
      ${d.fornecedores.ativos ? ind(fmtMoeda(d.fornecedores.custo_mensal), `Custo mensal com ${plural(d.fornecedores.ativos, 'fornecedor', 'fornecedores')}`, '#/fornecedores') : ''}
    </div>
    <div class="grade-2">
      <section class="bloco"><h2>Por categoria</h2>${d.porCategoria.length ? '<div class="grafico"><canvas id="gCat" aria-label="Equipamentos por categoria" role="img"></canvas></div>' : '<p class="fraco">Cadastre equipamentos para ver o gráfico.</p>'}</section>
      <section class="bloco"><h2>Por situação</h2>${d.porStatus.length ? '<div class="grafico"><canvas id="gStatus" aria-label="Equipamentos por situação" role="img"></canvas></div>' : '<p class="fraco">Cadastre equipamentos para ver o gráfico.</p>'}</section>
    </div>
    <div class="grade-2">
      <section class="bloco"><h2>Por filial</h2>${d.porFilial.some((f) => f.total) ? '<div class="grafico"><canvas id="gFil" aria-label="Equipamentos por filial" role="img"></canvas></div>' : '<p class="fraco">Nenhum equipamento nas filiais ainda.</p>'}</section>
      <section class="bloco"><div class="bloco-cab"><h2>Movimentações recentes</h2><a href="#/movimentacoes">Ver todas</a></div>${timeline(d.recentes)}</section>
    </div>`;

  criarGrafico('gCat', {
    type: 'bar',
    data: { labels: d.porCategoria.map((c) => c.nome), datasets: [{ data: d.porCategoria.map((c) => c.total), backgroundColor: '#344250', borderRadius: 3 }] },
    options: { indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { precision: 0 } } } },
  });
  criarGrafico('gStatus', {
    type: 'doughnut',
    data: {
      labels: d.porStatus.map((s) => rot(STATUS, s.status)),
      datasets: [{ data: d.porStatus.map((s) => s.total), backgroundColor: d.porStatus.map((s) => CORES_STATUS[s.status]), borderWidth: 2, borderColor: '#fff' }],
    },
    options: { maintainAspectRatio: false, cutout: '62%', plugins: { legend: { position: 'right' } } },
  });
  const fil = d.porFilial.filter((f) => f.total);
  criarGrafico('gFil', {
    type: 'bar',
    data: {
      labels: fil.map((f) => f.nome),
      datasets: [
        { label: 'Em uso', data: fil.map((f) => f.em_uso), backgroundColor: CORES_STATUS.em_uso },
        { label: 'Disponíveis', data: fil.map((f) => f.disponiveis), backgroundColor: CORES_STATUS.disponivel },
        { label: 'Outros', data: fil.map((f) => f.total - f.em_uso - f.disponiveis), backgroundColor: '#b5bdc4' },
      ],
    },
    options: { maintainAspectRatio: false, scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true, ticks: { precision: 0 } } }, plugins: { legend: { position: 'bottom' } } },
  });
}

// ---------------------------------------------------------------------
// PÁGINA: Equipamentos
// ---------------------------------------------------------------------
async function paginaEquipamentos(el, _p, params) {
  el.innerHTML = `
    <div class="topo-pagina"><div><h1>Equipamentos</h1><p class="sub">Clique em um equipamento para ver a ficha, o responsável e todo o histórico.</p></div>
    <div class="acoes">${pode() ? '<button class="btn btn-primario" id="novo" type="button">Cadastrar equipamento</button>' : ''}</div></div>
    <div id="lista"></div>`;
  // "Responsável": digita o nome (com sugestões) ou escolhe "Sem responsável"
  const SEM_RESP = 'Sem responsável';
  const nomesFuncs = await api('GET', '/funcionarios').then((l) => [...new Set(l.map((f) => f.nome))]).catch(() => []);
  const { sem_responsavel: semResp, ...outros } = params || {};
  await montarLista($('#lista', el), {
    filtros: [
      { nome: 'busca', tipo: 'busca', rotulo: 'Buscar', placeholder: 'Patrimônio, modelo, série, IMEI, e-mail, responsável…' },
      { nome: 'categoria_id', rotulo: 'Categoria', todos: 'Todas', opcoes: opcCategorias(false) },
      { nome: 'filial_id', rotulo: 'Filial', todos: 'Todas', opcoes: opcFiliais(false) },
      { nome: 'status', rotulo: 'Situação', todos: 'Todas (menos baixados)', opcoes: opcMapa(STATUS) },
      { nome: 'responsavel', tipo: 'busca', rotulo: 'Responsável', placeholder: 'Nome do funcionário…', sugestoes: [SEM_RESP, ...nomesFuncs] },
      { nome: 'vpn_instalada', rotulo: 'VPN', todos: 'Qualquer', opcoes: [{ valor: '1', texto: 'Instalada' }, { valor: '0', texto: 'Não instalada' }] },
    ],
    valores: semResp === '1' ? { ...outros, responsavel: SEM_RESP } : outros,
    carregar: ({ responsavel, ...v }) => {
      const r = (responsavel || '').trim();
      if (r && semAcento(r) === semAcento(SEM_RESP)) v.sem_responsavel = '1';
      else if (r) v.funcionario_nome = r;
      return api('GET', '/equipamentos' + qs(v));
    },
    colunas: [...COLS_EQUIP, { titulo: 'VPN', texto: (l) => textoVpn(l.vpn_instalada) }],
    aoClicar: (l) => ir(`#/equipamentos/${l.id}`),
    tituloExport: 'Equipamentos',
    vazio: 'Nenhum equipamento encontrado com esses filtros.',
  });
  $('#novo', el)?.addEventListener('click', async () => { const r = await formEquipamento(); if (r) ir(`#/equipamentos/${r.id}`); });
}

async function paginaEquipamento(el, [id]) {
  const d = await api('GET', `/equipamentos/${id}`);
  const e = d.equipamento;
  const vinculoAtual = d.vinculos.find((v) => v.id === e.vinculo_id);
  const b = [];
  if (pode()) {
    if (['disponivel', 'devolvido'].includes(e.status)) b.push(['entregar', 'Entregar', 'btn-primario']);
    if (e.status === 'em_uso') b.push(['devolver', 'Registrar devolução', 'btn-primario'], ['repassar', 'Repassar']);
    if (e.status === 'em_transferencia' && d.transferencia) b.push(['receber', 'Confirmar recebimento', 'btn-primario'], ['cancelarTransf', 'Cancelar transferência']);
    if (e.status === 'manutencao') b.push(['retornar', 'Registrar retorno', 'btn-primario']);
    if (e.status === 'manutencao' && e.funcionario_id) b.push(['devolver', 'Encerrar vínculo com o funcionário']);
    if (['disponivel', 'em_uso', 'devolvido'].includes(e.status)) b.push(['transferir', 'Transferir de filial'], ['manutencao', 'Enviar para manutenção']);
  }
  if (vinculoAtual) b.push(['termo', 'Termo (PDF)']);
  if (pode() && e.status !== 'baixado') b.push(['editar', 'Editar cadastro']);
  if (ehAdmin() && ['disponivel', 'devolvido'].includes(e.status)) b.push(['baixa', 'Dar baixa', 'btn-perigo']);
  if (ehAdmin()) b.push(['excluir', 'Excluir', 'btn-perigo']);

  let avisos = '';
  if (d.transferencia) avisos += `<div class="aviso neutro"><p>Em trânsito de <strong>${esc(d.transferencia.filial_origem)}</strong> para <strong>${esc(d.transferencia.filial_destino)}</strong> desde ${esc(fmtDataHora(d.transferencia.data_envio))}.</p></div>`;
  if (d.manutencao) avisos += `<div class="aviso neutro"><p>Em manutenção desde ${esc(fmtData(d.manutencao.data_envio))}: ${esc(d.manutencao.motivo)}${d.manutencao.fornecedor ? ` (${esc(d.manutencao.fornecedor)})` : ''}.</p></div>`;
  if (e.funcionario_status === 'desligado') avisos += `<div class="aviso"><p>O responsável <strong>${esc(e.funcionario)}</strong> foi desligado. Registre a devolução deste equipamento.</p></div>`;

  el.innerHTML = `
    <a class="voltar" href="#/equipamentos">← Equipamentos</a>
    <div class="topo-pagina">
      <div><div class="ficha-cab">${tag(e.patrimonio, true)} ${selo(e.status)}</div>
        <h1>${esc(e.descricao)}</h1><p class="sub">${esc([e.categoria, e.fabricante].filter(Boolean).join(', '))}</p></div>
      <div class="acoes">${botoesAcao(b)}</div>
    </div>
    ${avisos}
    <div class="grade-2">
      <section class="bloco"><h2>Situação atual</h2>${dados([
        ['Filial', `<a href="#/filiais/${esc(e.filial_id)}">${esc(e.filial)}</a>`, true],
        ['Responsável', e.funcionario_id ? `<a href="#/funcionarios/${esc(e.funcionario_id)}">${esc(e.funcionario)}</a>` : 'Sem responsável', true],
        e.data_entrega && ['Com o responsável desde', fmtData(e.data_entrega)],
        e.termo_numero && ['Termo de responsabilidade', `nº ${e.termo_numero}, ${e.termo_assinado ? 'assinado' : 'assinatura pendente'}${pode() ? ` <button class="btn btn-sm" type="button" data-btn="assinatura">${e.termo_assinado ? 'Desmarcar' : 'Marcar como assinado'}</button>` : ''}`, true],
        ['Conservação', CONSERVACAO[e.conservacao]],
        e.status === 'baixado' && ['Baixa', `${fmtData(e.baixa_data)}: ${e.baixa_motivo}`],
      ])}</section>
      <section class="bloco"><h2>Cadastro</h2>${dados([
        ['Categoria', e.categoria], ['Fabricante', e.fabricante], ['Nº de série', e.numero_serie], ['IMEI', e.imei],
        ['Telefone', e.numero_telefone], ['Operadora', e.operadora],
        ['E-mail / login', e.login_usuario],
        pode() && e.login_padrao && ['Padrão de desbloqueio', `<button class="btn btn-sm" type="button" data-btn="verPadrao">Mostrar desenho</button><div id="padraoEquip" class="padrao-ficha" hidden>${svgPadrao(e.login_padrao)}<small>Ordem dos pontos: ${esc([...e.login_padrao].join(' → '))}</small></div>`, true],
        (categoriaUsaVpn(e.categoria_id) || e.vpn_instalada !== null) && ['VPN', textoVpn(e.vpn_instalada)],
        pode() && ['Senha', e.login_senha ? `<span id="senhaEquip" data-oculta="1">••••••••</span> <button class="btn btn-sm" type="button" data-btn="verSenha">Mostrar</button> <button class="btn btn-sm" type="button" data-btn="copiarSenha">Copiar</button>` : '—', true],
        ['Aquisição', fmtData(e.data_aquisicao)],
        ['Nota fiscal', e.nota_fiscal], ['Valor', fmtMoeda(e.valor_aquisicao)], ['Observações', e.observacoes],
      ])}</section>
    </div>
    <section class="bloco" id="abasEquip"></section>`;

  abas($('#abasEquip', el), [
    {
      titulo: `Responsáveis (${d.vinculos.length})`,
      render: (c) => {
        c.innerHTML = '<div></div>';
        const cols = [
          { titulo: 'Termo', texto: (v) => `nº ${v.termo_numero}` },
          { titulo: 'Funcionário', campo: 'funcionario' },
          { titulo: 'Filial', campo: 'filial' },
          { titulo: 'Entrega', texto: (v) => fmtData(v.data_entrega) },
          { titulo: 'Estado na entrega', texto: (v) => CONSERVACAO[v.conservacao_entrega] },
          { titulo: 'Devolução', html: (v) => (v.data_devolucao ? esc(fmtData(v.data_devolucao)) : selo('em_uso', { em_uso: ['Atual', 'azul'] })), texto: (v) => (v.data_devolucao ? fmtData(v.data_devolucao) : 'Atual') },
          { titulo: 'Estado na devolução', texto: (v) => CONSERVACAO[v.conservacao_devolucao] },
          { titulo: 'Assinado', texto: (v) => (v.termo_assinado ? 'Sim' : 'Não') },
          { titulo: '', semExportar: true, html: () => '<button class="btn btn-sm" type="button" data-acao="pdf">PDF</button>' },
        ];
        c.innerHTML = tabela(cols, d.vinculos, { clicavel: true, vazio: 'Este equipamento ainda não foi entregue a ninguém.' });
        ligarTabela(c, d.vinculos, (v) => ir(`#/funcionarios/${v.funcionario_id}`), { pdf: termoDoVinculo });
      },
    },
    { titulo: `Linha do tempo (${d.movimentacoes.length})`, render: (c) => { c.innerHTML = timeline(d.movimentacoes); } },
    {
      titulo: `Linhas telefônicas (${d.linhas.length})`,
      render: (c) => {
        c.innerHTML = tabela([
          { titulo: 'Número', campo: 'numero' }, { titulo: 'Operadora', campo: 'operadora' }, { titulo: 'ICCID', campo: 'iccid' },
          { titulo: 'Situação', html: (l) => selo(l.status, STATUS_LINHA) },
        ], d.linhas, { clicavel: true, vazio: 'Nenhuma linha vinculada a este aparelho.' });
        ligarTabela(c, d.linhas, (l) => ir(`#/linhas/${l.id}`));
      },
    },
  ]);

  ligarBotoes(el, {
    entregar: () => acaoEntregar(e),
    devolver: () => acaoDevolver(e),
    repassar: () => acaoRepassar(e),
    transferir: () => acaoTransferir(e),
    receber: () => acaoReceber(d.transferencia),
    cancelarTransf: () => acaoCancelarTransferencia(d.transferencia),
    manutencao: () => acaoManutencao(e),
    retornar: () => acaoRetornarManutencao(e),
    termo: () => termoDoVinculo(vinculoAtual),
    editar: () => formEquipamento(e),
    baixa: () => acaoBaixa(e),
    excluir: async () => {
      if (await acaoExcluirEquipamento(e)) ir('#/equipamentos');
      return false;
    },
    assinatura: () => alternarTermo(e.vinculo_id, !e.termo_assinado),
    verSenha: () => {
      const span = $('#senhaEquip', el);
      const btn = $('[data-btn="verSenha"]', el);
      const oculta = span.dataset.oculta === '1';
      span.textContent = oculta ? e.login_senha : '••••••••';
      span.dataset.oculta = oculta ? '0' : '1';
      btn.textContent = oculta ? 'Ocultar' : 'Mostrar';
    },
    verPadrao: () => {
      const caixa = $('#padraoEquip', el);
      caixa.hidden = !caixa.hidden;
      $('[data-btn="verPadrao"]', el).textContent = caixa.hidden ? 'Mostrar desenho' : 'Ocultar desenho';
    },
    copiarSenha: async () => {
      try { await navigator.clipboard.writeText(e.login_senha); toast('Senha copiada.'); } catch { toast('Não foi possível copiar. Use "Mostrar".', 'erro'); }
    },
  });
}

// ---------------------------------------------------------------------
// PÁGINA: Funcionários
// ---------------------------------------------------------------------
const seloFuncionario = (f) => (f.status === 'ativo' ? selo('ativo', { ativo: ['Ativo', 'verde'] })
  : (f.qtd_equipamentos > 0 ? selo('p', { p: ['Desligado com pendência', 'vermelho'] }) : selo('d', { d: ['Desligado', 'cinza'] })));

async function paginaFuncionarios(el, _p, params) {
  el.innerHTML = `
    <div class="topo-pagina"><div><h1>Funcionários</h1><p class="sub">Quem está com cada equipamento. O histórico de quem já saiu da empresa fica guardado.</p></div>
    <div class="acoes">${pode() ? '<button class="btn btn-primario" id="novo" type="button">Cadastrar funcionário</button>' : ''}</div></div>
    <div id="lista"></div>`;
  await montarLista($('#lista', el), {
    filtros: [
      { nome: 'busca', tipo: 'busca', rotulo: 'Buscar', placeholder: 'Nome, matrícula, CPF, cargo…' },
      { nome: 'filial_id', rotulo: 'Filial', todos: 'Todas', opcoes: opcFiliais(false) },
      { nome: 'status', rotulo: 'Situação', todos: 'Todos', opcoes: [{ valor: 'ativo', texto: 'Ativos' }, { valor: 'desligado', texto: 'Desligados' }] },
    ],
    valores: { status: 'ativo', ...params },
    carregar: (v) => api('GET', '/funcionarios' + qs(v)),
    colunas: [
      { titulo: 'Matrícula', campo: 'matricula' },
      { titulo: 'Nome', campo: 'nome' },
      { titulo: 'Cargo', campo: 'cargo' },
      { titulo: 'Departamento', campo: 'departamento' },
      { titulo: 'Filial', campo: 'filial' },
      { titulo: 'Equipamentos', campo: 'qtd_equipamentos', classe: 'num' },
      { titulo: 'Situação', html: seloFuncionario, texto: (f) => (f.status === 'ativo' ? 'Ativo' : 'Desligado') },
    ],
    aoClicar: (f) => ir(`#/funcionarios/${f.id}`),
    tituloExport: 'Funcionários',
    vazio: 'Nenhum funcionário encontrado.',
  });
  $('#novo', el)?.addEventListener('click', async () => { const r = await formFuncionario(); if (r) ir(`#/funcionarios/${r.id}`); });
}

async function paginaFuncionario(el, [id]) {
  const d = await api('GET', `/funcionarios/${id}`);
  const f = d.funcionario;
  const ativo = f.status === 'ativo';
  const b = [];
  if (pode() && ativo) b.push(['entregar', 'Entregar equipamento', 'btn-primario']);
  if (d.atuais.length) b.push(['termo', 'Termo com todos os equipamentos']);
  if (pode()) b.push(['editar', 'Editar']);
  if (pode() && ativo) b.push(['desligar', 'Desligar', 'btn-perigo']);
  if (pode() && !ativo) b.push(['reativar', 'Reativar']);

  let avisos = '';
  if (!ativo && d.atuais.length) {
    avisos += `<div class="aviso"><p><strong>Desligado em ${esc(fmtData(f.data_desligamento))}</strong> e ainda com ${plural(d.atuais.length, 'equipamento', 'equipamentos')}. Registre a devolução de cada item abaixo.</p>${pode() ? '<button class="btn btn-sm" type="button" data-btn="devolverTodos">Devolver todos</button>' : ''}</div>`;
  }
  if (!ativo && d.linhas.length) {
    avisos += `<div class="aviso neutro"><p>${plural(d.linhas.length, 'linha telefônica continua', 'linhas telefônicas continuam')} em nome deste funcionário. Abra a linha para liberar ou transferir.</p></div>`;
  }

  const acessosAtivos = d.acessos.filter((a) => a.ativo);
  if (!ativo && acessosAtivos.length) {
    avisos += `<div class="aviso"><p>${plural(acessosAtivos.length, 'acesso continua ativo', 'acessos continuam ativos')} (sistemas/e-mails) em nome deste funcionário. Troque as senhas ou desative e atualize o cadastro.</p></div>`;
  }

  el.innerHTML = `
    <a class="voltar" href="#/funcionarios">← Funcionários</a>
    <div class="topo-pagina">
      <div><div class="ficha-cab">${seloFuncionario(f)}</div><h1>${esc(f.nome)}</h1>
        <p class="sub">${esc([f.cargo, f.departamento].filter(Boolean).join(', ') || 'Cargo não informado')}</p></div>
      <div class="acoes">${botoesAcao(b)}</div>
    </div>
    ${avisos}
    <section class="bloco">${dados([
      ['Matrícula', f.matricula], ['CPF', fmtCpf(f.cpf)],
      ['Filial', `<a href="#/filiais/${esc(f.filial_id)}">${esc(f.filial)}</a>`, true],
      ['Admissão', fmtData(f.data_admissao)], !ativo && ['Desligamento', fmtData(f.data_desligamento)],
    ])}</section>
    <section class="bloco mt" id="atuais"></section>
    ${d.linhas.length ? '<section class="bloco mt" id="linhasFunc"></section>' : ''}
    ${d.acessos.length ? '<section class="bloco mt" id="acessosFunc"></section>' : ''}
    <section class="bloco mt" id="historico"></section>`;

  const itemEq = (v) => ({ id: v.equipamento_id, patrimonio: v.patrimonio, conservacao: v.conservacao_entrega, funcionario: f.nome });
  blocoTabela($('#atuais', el), {
    titulo: `Equipamentos com ${f.nome.split(' ')[0]} agora`,
    colunas: [
      COL.patrimonio, { titulo: 'Equipamento', campo: 'equipamento' }, COL.categoria,
      { titulo: 'Desde', texto: (v) => fmtData(v.data_entrega) },
      { titulo: 'Termo', texto: (v) => `nº ${v.termo_numero}${v.termo_assinado ? ' (assinado)' : ''}` },
      ...(pode() ? [{ titulo: '', semExportar: true, html: () => '<button class="btn btn-sm" type="button" data-acao="devolver">Registrar devolução</button>' }] : []),
    ],
    linhas: d.atuais,
    aoClicar: (v) => ir(`#/equipamentos/${v.equipamento_id}`),
    acoes: { devolver: async (v) => { if (await acaoDevolver(itemEq(v))) navegar(); } },
    vazio: 'Nenhum equipamento com este funcionário.',
  });
  if (d.linhas.length) {
    blocoTabela($('#linhasFunc', el), {
      titulo: 'Linhas telefônicas',
      colunas: [{ titulo: 'Número', campo: 'numero' }, { titulo: 'Operadora', campo: 'operadora' }, { titulo: 'Aparelho', campo: 'aparelho_patrimonio' }, { titulo: 'Situação', html: (l) => selo(l.status, STATUS_LINHA), texto: (l) => rot(STATUS_LINHA, l.status) }],
      linhas: d.linhas, aoClicar: (l) => ir(`#/linhas/${l.id}`), exportavel: false,
    });
  }
  if (d.acessos.length) {
    blocoTabela($('#acessosFunc', el), {
      titulo: 'Sistemas e e-mails',
      colunas: COLS_ACESSO_RESUMO,
      linhas: d.acessos, aoClicar: (a) => ir(`#/acessos/${a.id}`), exportavel: false,
    });
  }
  blocoTabela($('#historico', el), {
    titulo: 'Todos os equipamentos que já ficaram com este funcionário',
    colunas: [
      COL.patrimonio, { titulo: 'Equipamento', campo: 'equipamento' }, COL.categoria,
      { titulo: 'Entrega', texto: (v) => fmtData(v.data_entrega) },
      { titulo: 'Devolução', texto: (v) => (v.data_devolucao ? fmtData(v.data_devolucao) : 'Ainda com ele(a)') },
      { titulo: 'Estado na devolução', texto: (v) => CONSERVACAO[v.conservacao_devolucao] },
      { titulo: 'Termo', texto: (v) => `nº ${v.termo_numero}` },
    ],
    linhas: d.historico, aoClicar: (v) => ir(`#/equipamentos/${v.equipamento_id}`),
    vazio: 'Nenhum equipamento entregue até agora.',
  });

  ligarBotoes(el, {
    entregar: () => acaoEntregarParaFuncionario(f),
    termo: () => gerarTermo(f, d.atuais),
    editar: () => formFuncionario(f),
    devolverTodos: () => acaoDevolverTodos(f, d.atuais),
    desligar: async () => {
      const r = await formulario({
        titulo: `Desligar ${f.nome}`,
        intro: `<p class="modal-intro">O cadastro e todo o histórico ficam guardados. ${d.atuais.length ? `Os ${plural(d.atuais.length, 'equipamento', 'equipamentos')} com este funcionário entram na lista de pendências até a devolução.` : 'Este funcionário não está com equipamentos.'}</p>`,
        campos: [{ nome: 'data', rotulo: 'Data do desligamento', tipo: 'date', obrigatorio: true }],
        valores: { data: hoje() },
        textoBotao: 'Desligar', classeBotao: 'btn-perigo',
        enviar: (dd) => api('POST', `/funcionarios/${f.id}/desligar`, dd),
      });
      if (!r) return false;
      const n = r.pendentes.length;
      toast(n ? `Desligamento registrado. ${plural(n, 'equipamento aguarda', 'equipamentos aguardam')} devolução.` : 'Desligamento registrado.');
      atualizarContador();
      return true;
    },
    reativar: async () => {
      const r = await formulario({
        titulo: `Reativar ${f.nome}`,
        intro: '<p class="modal-intro">Use quando o funcionário for readmitido.</p>',
        campos: [{ nome: 'data_admissao', rotulo: 'Nova data de admissão', tipo: 'date', obrigatorio: true }],
        valores: { data_admissao: hoje() },
        textoBotao: 'Reativar',
        enviar: (dd) => api('POST', `/funcionarios/${f.id}/reativar`, dd),
      });
      if (r) { toast('Funcionário reativado.'); atualizarContador(); }
      return !!r;
    },
  });
}

// ---------------------------------------------------------------------
// PÁGINA: Filiais
// ---------------------------------------------------------------------
async function paginaFiliais(el, _p, params) {
  el.innerHTML = `
    <div class="topo-pagina"><div><h1>Filiais</h1><p class="sub">Visão geral dos equipamentos em cada filial.</p></div>
    <div class="acoes">${pode() ? '<button class="btn btn-primario" id="novo" type="button">Cadastrar filial</button>' : ''}</div></div>
    <div id="lista"></div>`;
  await montarLista($('#lista', el), {
    filtros: [
      { nome: 'busca', tipo: 'busca', rotulo: 'Buscar', placeholder: 'Código, nome, cidade…' },
      { nome: 'ativa', rotulo: 'Situação', todos: 'Todas', opcoes: [{ valor: '1', texto: 'Ativas' }, { valor: '0', texto: 'Inativas' }] },
    ],
    valores: params,
    carregar: (v) => api('GET', '/filiais' + qs(v)),
    colunas: [
      { titulo: 'Código', campo: 'codigo' },
      { titulo: 'Filial', campo: 'nome' },
      { titulo: 'Cidade/UF', texto: (f) => [f.cidade, f.uf].filter(Boolean).join('/') },
      { titulo: 'Responsável', campo: 'responsavel' },
      { titulo: 'Equipamentos', campo: 'total', classe: 'num' },
      { titulo: 'Em uso', campo: 'em_uso', classe: 'num' },
      { titulo: 'Disponíveis', campo: 'disponiveis', classe: 'num' },
      { titulo: 'Manutenção', campo: 'em_manutencao', classe: 'num' },
      { titulo: 'Situação', html: (f) => (f.ativa ? selo('a', { a: ['Ativa', 'verde'] }) : selo('i', { i: ['Inativa', 'cinza'] })), texto: (f) => (f.ativa ? 'Ativa' : 'Inativa') },
    ],
    aoClicar: (f) => ir(`#/filiais/${f.id}`),
    tituloExport: 'Filiais',
    vazio: 'Nenhuma filial cadastrada. Comece cadastrando as filiais da empresa.',
  });
  $('#novo', el)?.addEventListener('click', async () => { const r = await formFilial(); if (r) ir(`#/filiais/${r.id}`); });
}

async function paginaFilial(el, [id]) {
  const d = await api('GET', `/filiais/${id}`);
  const fi = d.filial;
  el.innerHTML = `
    <a class="voltar" href="#/filiais">← Filiais</a>
    <div class="topo-pagina">
      <div><div class="ficha-cab">${fi.ativa ? selo('a', { a: ['Ativa', 'verde'] }) : selo('i', { i: ['Inativa', 'cinza'] })}</div>
        <h1>${esc(fi.nome)}</h1><p class="sub">Código ${esc(fi.codigo)}${fi.cidade ? `, ${esc(fi.cidade)}${fi.uf ? '/' + esc(fi.uf) : ''}` : ''}</p></div>
      <div class="acoes">${pode() ? botoesAcao([['editar', 'Editar']]) : ''}</div>
    </div>
    <div class="indicadores">
      <a class="indicador" href="#/equipamentos?filial_id=${esc(fi.id)}"><div class="valor">${fi.total}</div><div class="rotulo">Equipamentos</div></a>
      <a class="indicador" href="#/equipamentos?filial_id=${esc(fi.id)}&status=em_uso"><div class="valor">${fi.em_uso}</div><div class="rotulo">Em uso</div></a>
      <a class="indicador" href="#/equipamentos?filial_id=${esc(fi.id)}&status=disponivel"><div class="valor">${fi.disponiveis}</div><div class="rotulo">Disponíveis</div></a>
      <a class="indicador" href="#/equipamentos?filial_id=${esc(fi.id)}&status=manutencao"><div class="valor">${fi.em_manutencao}</div><div class="rotulo">Em manutenção</div></a>
      <div class="indicador"><div class="valor">${d.funcionarios.length}</div><div class="rotulo">Funcionários ativos</div></div>
    </div>
    <p class="fraco">Responsável pela filial: ${esc(val(fi.responsavel))}</p>
    <section class="bloco" id="abasFilial"></section>`;
  abas($('#abasFilial', el), [
    {
      titulo: `Equipamentos (${d.equipamentos.length})`,
      render: (c) => blocoTabela(c, { titulo: `Equipamentos em ${fi.nome}`, colunas: [COL.patrimonio, COL.categoria, COL.descricao, COL.responsavel, COL.status], linhas: d.equipamentos, aoClicar: (e) => ir(`#/equipamentos/${e.id}`), vazio: 'Nenhum equipamento nesta filial.' }),
    },
    {
      titulo: `Funcionários (${d.funcionarios.length})`,
      render: (c) => blocoTabela(c, { titulo: `Funcionários de ${fi.nome}`, colunas: [{ titulo: 'Matrícula', campo: 'matricula' }, { titulo: 'Nome', campo: 'nome' }, { titulo: 'Cargo', campo: 'cargo' }, { titulo: 'Equipamentos', campo: 'qtd_equipamentos', classe: 'num' }], linhas: d.funcionarios, aoClicar: (f) => ir(`#/funcionarios/${f.id}`), vazio: 'Nenhum funcionário ativo nesta filial.' }),
    },
    {
      titulo: `Linhas (${d.linhas.length})`,
      render: (c) => blocoTabela(c, { titulo: `Linhas de ${fi.nome}`, colunas: [{ titulo: 'Número', campo: 'numero' }, { titulo: 'Operadora', campo: 'operadora' }, { titulo: 'Responsável', campo: 'funcionario' }, { titulo: 'Situação', html: (l) => selo(l.status, STATUS_LINHA), texto: (l) => rot(STATUS_LINHA, l.status) }], linhas: d.linhas, aoClicar: (l) => ir(`#/linhas/${l.id}`), vazio: 'Nenhuma linha nesta filial.' }),
    },
    {
      titulo: `Câmeras (${d.cameras.length})`,
      render: (c) => blocoTabela(c, { titulo: `Câmeras ativas em ${fi.nome}`, colunas: COLS_CAMERA.filter((k) => !['Filial', 'Situação'].includes(k.titulo)), linhas: d.cameras, aoClicar: (k) => ir(`#/acessos/cameras/${k.id}`), vazio: 'Nenhuma câmera cadastrada nesta filial.' }),
    },
    {
      titulo: `Fornecedores (${d.fornecedores.length})`,
      render: (c) => blocoTabela(c, { titulo: `Fornecedores que atendem só ${fi.nome}`, colunas: COLS_FORNECEDOR.filter((k) => !['Filial', 'Situação'].includes(k.titulo)), linhas: d.fornecedores, aoClicar: (f) => ir(`#/fornecedores/${f.id}`), vazio: 'Nenhum fornecedor ligado só a esta filial. Os que atendem a empresa toda ficam em Fornecedores.' }),
    },
    {
      titulo: `Sistemas e e-mails (${d.acessos.length})`,
      render: (c) => blocoTabela(c, { titulo: `Sistemas e e-mails de ${fi.nome}`, colunas: COLS_ACESSO_RESUMO, linhas: d.acessos, aoClicar: (a) => ir(`#/acessos/${a.id}`), vazio: 'Nenhum acesso ativo ligado a esta filial.' }),
    },
  ]);
  ligarBotoes(el, { editar: () => formFilial(fi) });
}

// ---------------------------------------------------------------------
// PÁGINA: Movimentações
// ---------------------------------------------------------------------
async function paginaMovimentacoes(el, _p, params) {
  el.innerHTML = `
    <div class="topo-pagina"><div><h1>Movimentações</h1><p class="sub">Entregas, devoluções, transferências, manutenções e baixas. Para registrar uma movimentação, abra a ficha do equipamento.</p></div></div>
    <section class="bloco" id="transito"></section>
    <h2 class="titulo-secao">Histórico</h2>
    <div id="hist"></div>`;
  const trans = await api('GET', '/transferencias?status=em_transito');
  blocoTabela($('#transito', el), {
    titulo: `Transferências aguardando recebimento (${trans.length})`,
    colunas: [
      COL.patrimonio, { titulo: 'Equipamento', campo: 'equipamento' },
      { titulo: 'De', campo: 'filial_origem' }, { titulo: 'Para', campo: 'filial_destino' },
      { titulo: 'Responsável', campo: 'funcionario' },
      { titulo: 'Enviado em', texto: (t) => fmtDataHora(t.data_envio) }, { titulo: 'Por', campo: 'enviado_por_nome' },
      ...(pode() ? [{ titulo: '', semExportar: true, html: () => '<div class="acoes"><button class="btn btn-sm btn-primario" type="button" data-acao="receber">Confirmar recebimento</button><button class="btn btn-sm" type="button" data-acao="cancelar">Cancelar</button></div>' }] : []),
    ],
    linhas: trans,
    aoClicar: (t) => ir(`#/equipamentos/${t.equipamento_id}`),
    acoes: {
      receber: async (t) => { if (await acaoReceber(t)) navegar(); },
      cancelar: async (t) => { if (await acaoCancelarTransferencia(t)) navegar(); },
    },
    vazio: 'Nenhuma transferência em trânsito.',
  });
  await montarLista($('#hist', el), {
    filtros: [
      { nome: 'busca', tipo: 'busca', rotulo: 'Buscar', placeholder: 'Patrimônio, equipamento, funcionário…' },
      { nome: 'tipo', rotulo: 'Tipo', opcoes: TIPOS_MOV.map((t) => ({ valor: t, texto: t })) },
      { nome: 'filial_id', rotulo: 'Filial', todos: 'Todas', opcoes: opcFiliais(false) },
      { nome: 'de', tipo: 'date', rotulo: 'De' },
      { nome: 'ate', tipo: 'date', rotulo: 'Até' },
    ],
    valores: params,
    carregar: (v) => api('GET', '/movimentacoes' + qs(v)),
    colunas: COLS_MOV,
    aoClicar: (m) => ir(`#/equipamentos/${m.equipamento_id}`),
    tituloExport: 'Histórico de movimentações',
    vazio: 'Nenhuma movimentação encontrada.',
  });
}

const COLS_MOV = [
  { titulo: 'Data', texto: (m) => fmtDataHora(m.data) },
  { titulo: 'Tipo', campo: 'tipo' },
  COL.patrimonio,
  { titulo: 'Equipamento', campo: 'equipamento' },
  { titulo: 'Funcionário', campo: 'funcionario' },
  { titulo: 'Filial', texto: (m) => (m.filial_destino ? `${m.filial} para ${m.filial_destino}` : m.filial) },
  { titulo: 'Observações', campo: 'observacoes' },
  { titulo: 'Registrado por', campo: 'usuario' },
];

// ---------------------------------------------------------------------
// PÁGINA: Linhas e chips
// ---------------------------------------------------------------------
const COLS_LINHA = [
  { titulo: 'Número', campo: 'numero' },
  { titulo: 'Operadora', campo: 'operadora' },
  { titulo: 'Plano', campo: 'plano' },
  { titulo: 'ICCID', campo: 'iccid' },
  { titulo: 'Filial', campo: 'filial' },
  { titulo: 'Responsável', campo: 'funcionario' },
  { titulo: 'Aparelho', texto: (l) => (l.aparelho_patrimonio ? `${l.aparelho_patrimonio} - ${l.aparelho}` : '') },
  { titulo: 'Situação', html: (l) => selo(l.status, STATUS_LINHA), texto: (l) => rot(STATUS_LINHA, l.status) },
];

async function paginaLinhas(el, _p, params) {
  el.innerHTML = `
    <div class="topo-pagina"><div><h1>Linhas e chips</h1><p class="sub">Linhas telefônicas da empresa, o chip de cada uma, o aparelho e o responsável.</p></div>
    <div class="acoes">${pode() ? '<button class="btn btn-primario" id="novo" type="button">Cadastrar linha</button>' : ''}</div></div>
    <div id="lista"></div>`;
  await montarLista($('#lista', el), {
    filtros: [
      { nome: 'busca', tipo: 'busca', rotulo: 'Buscar', placeholder: 'Número, ICCID, responsável, aparelho…' },
      { nome: 'status', rotulo: 'Situação', todos: 'Todas', opcoes: opcMapa(STATUS_LINHA) },
      { nome: 'filial_id', rotulo: 'Filial', todos: 'Todas', opcoes: opcFiliais(false) },
    ],
    valores: params,
    carregar: (v) => api('GET', '/linhas' + qs(v)),
    colunas: COLS_LINHA,
    aoClicar: (l) => ir(`#/linhas/${l.id}`),
    tituloExport: 'Linhas e chips',
    vazio: 'Nenhuma linha encontrada.',
  });
  $('#novo', el)?.addEventListener('click', async () => { const r = await formLinha(); if (r) ir(`#/linhas/${r.id}`); });
}

async function paginaLinha(el, [id]) {
  const d = await api('GET', `/linhas/${id}`);
  const l = d.linha;
  const b = [];
  if (pode() && l.status !== 'cancelada') {
    b.push(['responsavel', 'Transferir para outro funcionário', 'btn-primario'], ['chip', 'Trocar chip'], ['aparelho', 'Trocar aparelho'], ['status', 'Alterar situação']);
    if (l.funcionario_id || l.aparelho_id) b.push(['liberar', 'Liberar linha']);
  }
  if (pode()) b.push(['editar', 'Editar']);
  el.innerHTML = `
    <a class="voltar" href="#/linhas">← Linhas e chips</a>
    <div class="topo-pagina">
      <div><div class="ficha-cab">${selo(l.status, STATUS_LINHA)}</div><h1>${esc(l.numero)}</h1><p class="sub">${esc([l.operadora, l.plano].filter(Boolean).join(', '))}</p></div>
      <div class="acoes">${botoesAcao(b)}</div>
    </div>
    ${l.funcionario_status === 'desligado' ? `<div class="aviso"><p>O responsável <strong>${esc(l.funcionario)}</strong> foi desligado. Libere a linha ou transfira para outro funcionário.</p></div>` : ''}
    <section class="bloco">${dados([
      ['Responsável', l.funcionario_id ? `<a href="#/funcionarios/${esc(l.funcionario_id)}">${esc(l.funcionario)}</a>` : 'Nenhum', true],
      ['Aparelho', l.aparelho_id ? `<a href="#/equipamentos/${esc(l.aparelho_id)}">${esc(l.aparelho_patrimonio)} - ${esc(l.aparelho)}</a>` : 'Nenhum', true],
      ['Filial', l.filial], ['ICCID', l.iccid], ['Número do chip', l.numero_chip], ['Observações', l.observacoes],
    ])}</section>
    <section class="bloco mt" id="histLinha"></section>`;
  blocoTabela($('#histLinha', el), {
    titulo: 'Histórico da linha',
    colunas: [
      { titulo: 'Data', texto: (h) => fmtDataHora(h.ocorrido_em) },
      { titulo: 'Evento', campo: 'evento' },
      { titulo: 'Situação', html: (h) => selo(h.status, STATUS_LINHA), texto: (h) => rot(STATUS_LINHA, h.status) },
      { titulo: 'Responsável', campo: 'funcionario' },
      { titulo: 'Aparelho', campo: 'aparelho_patrimonio' },
      { titulo: 'ICCID', campo: 'iccid' },
      { titulo: 'Filial', campo: 'filial' },
      { titulo: 'Registrado por', campo: 'usuario' },
    ],
    linhas: d.historico,
  });
  ligarBotoes(el, {
    responsavel: () => formLinha(l, 'responsavel'),
    chip: () => formLinha(l, 'chip'),
    aparelho: () => formLinha(l, 'aparelho'),
    status: () => formLinha(l, 'status'),
    editar: () => formLinha(l),
    liberar: async () => {
      const ok = await confirmar(`Liberar a linha ${l.numero}?`, 'Remove o responsável e o aparelho e deixa a linha disponível. Fica registrado no histórico.', 'Liberar linha');
      if (!ok) return false;
      await api('PUT', `/linhas/${l.id}`, { status: 'disponivel', funcionario_id: '', aparelho_id: '' });
      toast('Linha liberada.');
      atualizarContador();
      return true;
    },
  });
}

// ---------------------------------------------------------------------
// PÁGINA: Acessos (câmeras das lojas, sistemas e e-mails)
// Senhas e QR code só chegam do servidor para Administrador e TI.
// ---------------------------------------------------------------------
const TIPOS_ACESSO = { sistema: 'Sistema', email: 'E-mail' };
const ABAS_ACESSOS = ['cameras', 'sistema', 'email'];
const seloAtivo = (ativo, fem) => (ativo ? selo('a', { a: [fem ? 'Ativa' : 'Ativo', 'verde'] }) : selo('i', { i: [fem ? 'Inativa' : 'Inativo', 'cinza'] }));
const textoAtivo = (ativo, fem) => (ativo ? (fem ? 'Ativa' : 'Ativo') : (fem ? 'Inativa' : 'Inativo'));
// Só vira link o que começa com http(s):// (evita links "javascript:")
const linkOuTexto = (v) => (/^https?:\/\//i.test(v || '') ? `<a href="${esc(v)}" target="_blank" rel="noopener noreferrer">${esc(v)}</a>` : esc(val(v)));

async function copiarTexto(texto, msg) {
  try { await navigator.clipboard.writeText(texto); toast(msg); } catch { toast('Não foi possível copiar. Selecione o texto e copie manualmente.', 'erro'); }
}

// Senha escondida com botões Mostrar/Copiar (use com acoesSenha em ligarBotoes)
const htmlSenha = (s) => (s ? `<span data-senha data-oculta="1">••••••••</span> <button class="btn btn-sm" type="button" data-btn="verSenha">Mostrar</button> <button class="btn btn-sm" type="button" data-btn="copiarSenha">Copiar</button>` : '—');
const acoesSenha = (el, senha) => ({
  verSenha: () => {
    const span = $('[data-senha]', el);
    const oculta = span.dataset.oculta === '1';
    span.textContent = oculta ? senha : '••••••••';
    span.dataset.oculta = oculta ? '0' : '1';
    $('[data-btn="verSenha"]', el).textContent = oculta ? 'Ocultar' : 'Mostrar';
  },
  copiarSenha: () => copiarTexto(senha, 'Senha copiada.'),
});

function svgQr(texto) {
  if (!window.qrcode) return '<small class="fraco">Não foi possível carregar o gerador de QR code. Recarregue a página.</small>';
  try {
    if (qrcode.stringToBytesFuncs?.['UTF-8']) qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
    const q = qrcode(0, 'M');
    q.addData(texto);
    q.make();
    return `<div class="qr-imagem" role="img" aria-label="QR code da câmera">${q.createSvgTag({ cellSize: 4, margin: 2, scalable: true })}</div>`;
  } catch {
    return '<small class="fraco">Código longo demais para gerar o QR.</small>';
  }
}

const COLS_CAMERA = [
  { titulo: 'Filial', campo: 'filial' },
  { titulo: 'Local', campo: 'descricao' },
  { titulo: 'Fabricante / modelo', texto: (l) => [l.fabricante, l.modelo].filter(Boolean).join(' ') },
  { titulo: 'Nº de série', campo: 'numero_serie' },
  { titulo: 'Aplicativo', campo: 'aplicativo' },
  { titulo: 'IP / link', texto: (l) => [l.endereco, l.porta].filter(Boolean).join(':') },
  { titulo: 'Usuário', campo: 'login_usuario' },
  { titulo: 'Situação', html: (l) => seloAtivo(l.ativa, true), texto: (l) => textoAtivo(l.ativa, true) },
];

const colsAcesso = (tipo) => [
  ...(tipo === 'email'
    ? [{ titulo: 'E-mail', campo: 'login_usuario' }, { titulo: 'Provedor', campo: 'nome' }]
    : [{ titulo: 'Sistema', campo: 'nome' }, { titulo: 'Login', campo: 'login_usuario' }, { titulo: 'Link', campo: 'endereco' }]),
  { titulo: 'Responsável', texto: (l) => (l.funcionario ? `${l.funcionario}${l.funcionario_status === 'desligado' ? ' (desligado)' : ''}` : '') },
  { titulo: 'Filial', campo: 'filial' },
  { titulo: 'Situação', html: (l) => seloAtivo(l.ativo), texto: (l) => textoAtivo(l.ativo) },
];

// Lista curta (ficha da filial e do funcionário): sistemas e e-mails juntos
const COLS_ACESSO_RESUMO = [
  { titulo: 'Tipo', texto: (a) => TIPOS_ACESSO[a.tipo] },
  { titulo: 'Sistema / provedor', campo: 'nome' },
  { titulo: 'Login / e-mail', campo: 'login_usuario' },
  { titulo: 'Responsável', campo: 'funcionario' },
  { titulo: 'Situação', html: (a) => seloAtivo(a.ativo), texto: (a) => textoAtivo(a.ativo) },
];

function formCamera(cam = null) {
  const nova = !cam;
  return formulario({
    titulo: nova ? 'Cadastrar câmera' : `Editar câmera: ${cam.descricao}`,
    campos: [
      { nome: 'filial_id', rotulo: 'Filial / loja', tipo: 'select', obrigatorio: true, opcoes: opcFiliais(true, cam?.filial_id) },
      { nome: 'descricao', rotulo: 'Local / identificação', obrigatorio: true, ajuda: 'Ex.: Caixa 1, Fachada, DVR do estoque.' },
      { nome: 'fabricante', rotulo: 'Fabricante' },
      { nome: 'modelo', rotulo: 'Modelo' },
      { nome: 'numero_serie', rotulo: 'Número de série' },
      { nome: 'qrcode', rotulo: 'Código do QR code', attrs: 'autocomplete="off"', ajuda: 'O código impresso junto ao QR da etiqueta (ID da nuvem). O sistema desenha o QR na ficha. Visível só para Administrador e TI.' },
      { nome: 'aplicativo', rotulo: 'Aplicativo de acesso', ajuda: 'App usado para ver as imagens.' },
      { nome: 'endereco', rotulo: 'IP / DDNS / link' },
      { nome: 'porta', rotulo: 'Porta' },
      { nome: 'login_usuario', rotulo: 'Usuário', attrs: 'autocomplete="off"' },
      { nome: 'login_senha', rotulo: 'Senha', tipo: 'password', attrs: 'autocomplete="new-password"', ajuda: 'Visível só para Administrador e TI.' },
      { nome: 'ativa', rotulo: 'Câmera ativa', tipo: 'checkbox', padrao: true, largo: true },
      { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largo: true },
    ],
    valores: cam || {},
    textoBotao: nova ? 'Cadastrar' : 'Salvar alterações',
    enviar: async (d) => {
      const r = await api(nova ? 'POST' : 'PUT', nova ? '/cameras' : `/cameras/${cam.id}`, d);
      toast(nova ? 'Câmera cadastrada.' : 'Alterações salvas.');
      return r;
    },
  });
}

async function formAcesso(tipo, a = null) {
  const novo = !a;
  const email = tipo === 'email';
  const funcs = await api('GET', '/funcionarios?status=ativo');
  if (a?.funcionario_id && !funcs.some((f) => f.id === a.funcionario_id)) funcs.push({ id: a.funcionario_id, nome: a.funcionario, matricula: a.matricula, status: 'desligado' });
  const campos = email ? [
    { nome: 'login_usuario', rotulo: 'Endereço de e-mail', tipo: 'email', obrigatorio: true, largo: true, attrs: 'autocomplete="off"' },
    { nome: 'nome', rotulo: 'Provedor / serviço', ajuda: 'Ex.: Gmail, Microsoft 365, hospedagem do site.' },
    { nome: 'endereco', rotulo: 'Link do webmail' },
  ] : [
    { nome: 'nome', rotulo: 'Sistema', obrigatorio: true, ajuda: 'Ex.: ERP, PDV, portal do banco.' },
    { nome: 'endereco', rotulo: 'Link / endereço de acesso' },
    { nome: 'login_usuario', rotulo: 'Usuário / login', obrigatorio: true, attrs: 'autocomplete="off"' },
  ];
  campos.push(
    { nome: 'login_senha', rotulo: 'Senha', tipo: 'password', attrs: 'autocomplete="new-password"', ajuda: 'Visível só para Administrador e TI.' },
    { nome: 'funcionario_id', rotulo: 'Funcionário responsável', tipo: 'select', vazio: 'Nenhum', largo: true, opcoes: opcFuncionarios(funcs) },
    { nome: 'filial_id', rotulo: 'Filial', tipo: 'select', vazio: 'Nenhuma', opcoes: opcFiliais(true, a?.filial_id) },
    { nome: 'ativo', rotulo: 'Acesso ativo', tipo: 'checkbox', padrao: true },
    { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largo: true },
  );
  const rotulo = email ? 'e-mail' : 'acesso ao sistema';
  const aberto = formulario({
    titulo: novo ? `Cadastrar ${rotulo}` : `Editar ${rotulo}`,
    campos, valores: a || {},
    textoBotao: novo ? 'Cadastrar' : 'Salvar alterações',
    enviar: async (d) => {
      const r = await api(novo ? 'POST' : 'PUT', novo ? '/acessos' : `/acessos/${a.id}`, novo ? { ...d, tipo } : d);
      toast(novo ? 'Acesso cadastrado.' : 'Alterações salvas.');
      return r;
    },
  });
  // Ao escolher o funcionário, já sugere a filial dele
  const selFunc = $('#f_funcionario_id');
  const selFilial = $('#f_filial_id');
  selFunc?.addEventListener('change', () => {
    const f = funcs.find((x) => x.id === selFunc.value);
    if (f?.filial_id && !selFilial.value && [...selFilial.options].some((o) => o.value === f.filial_id)) selFilial.value = f.filial_id;
  });
  return aberto;
}

async function listaCameras(c, filtros) {
  c.innerHTML = `<div class="bloco-cab"><h2>Câmeras das lojas</h2><div class="acoes">${pode() ? '<button class="btn btn-primario" type="button" data-novo>Cadastrar câmera</button>' : ''}</div></div><div class="lista-acessos"></div>`;
  $('[data-novo]', c)?.addEventListener('click', async () => { const r = await formCamera(); if (r) ir(`#/acessos/cameras/${r.id}`); });
  await montarLista($('.lista-acessos', c), {
    filtros: [
      { nome: 'busca', tipo: 'busca', rotulo: 'Buscar', placeholder: 'Local, modelo, série, IP, aplicativo…' },
      { nome: 'filial_id', rotulo: 'Filial', todos: 'Todas', opcoes: opcFiliais(false) },
      { nome: 'ativa', rotulo: 'Situação', todos: 'Todas', opcoes: [{ valor: '1', texto: 'Ativas' }, { valor: '0', texto: 'Inativas' }] },
    ],
    valores: { ativa: '1', ...filtros },
    carregar: (v) => api('GET', '/cameras' + qs(v)),
    colunas: COLS_CAMERA,
    aoClicar: (l) => ir(`#/acessos/cameras/${l.id}`),
    tituloExport: 'Câmeras',
    vazio: 'Nenhuma câmera encontrada.',
  });
}

async function listaAcessos(c, tipo, filtros) {
  const email = tipo === 'email';
  c.innerHTML = `<div class="bloco-cab"><h2>${email ? 'E-mails' : 'Acessos a sistemas'}</h2><div class="acoes">${pode() ? `<button class="btn btn-primario" type="button" data-novo>${email ? 'Cadastrar e-mail' : 'Cadastrar acesso'}</button>` : ''}</div></div><div class="lista-acessos"></div>`;
  $('[data-novo]', c)?.addEventListener('click', async () => { const r = await formAcesso(tipo); if (r) ir(`#/acessos/${r.id}`); });
  await montarLista($('.lista-acessos', c), {
    filtros: [
      { nome: 'busca', tipo: 'busca', rotulo: 'Buscar', placeholder: email ? 'E-mail, provedor, responsável…' : 'Sistema, login, responsável…' },
      { nome: 'filial_id', rotulo: 'Filial', todos: 'Todas', opcoes: opcFiliais(false) },
      { nome: 'ativo', rotulo: 'Situação', todos: 'Todos', opcoes: [{ valor: '1', texto: 'Ativos' }, { valor: '0', texto: 'Inativos' }] },
    ],
    valores: { ativo: '1', ...filtros },
    carregar: (v) => api('GET', '/acessos' + qs({ ...v, tipo })),
    colunas: colsAcesso(tipo),
    aoClicar: (l) => ir(`#/acessos/${l.id}`),
    tituloExport: email ? 'E-mails' : 'Acessos a sistemas',
    vazio: email ? 'Nenhum e-mail encontrado.' : 'Nenhum acesso encontrado.',
  });
}

async function paginaAcessos(el, _p, params) {
  const { aba, ...filtros } = params || {};
  el.innerHTML = `
    <div class="topo-pagina"><div><h1>Acessos</h1><p class="sub">Câmeras das lojas, sistemas e e-mails. Senhas e QR code aparecem só para Administrador e TI, na ficha de cada item.</p></div></div>
    <section class="bloco" id="abasAcessos"></section>`;
  // Guarda a aba no endereço (sem recarregar), para o "voltar" cair na mesma aba
  const marcar = (i) => history.replaceState(null, '', `#/acessos?aba=${ABAS_ACESSOS[i]}`);
  abas($('#abasAcessos', el), [
    { titulo: 'Câmeras', render: (c) => { marcar(0); return listaCameras(c, filtros); } },
    { titulo: 'Sistemas', render: (c) => { marcar(1); return listaAcessos(c, 'sistema', filtros); } },
    { titulo: 'E-mails', render: (c) => { marcar(2); return listaAcessos(c, 'email', filtros); } },
  ], Math.max(0, ABAS_ACESSOS.indexOf(aba)));
}

async function paginaCamera(el, [id]) {
  const c = await api('GET', `/cameras/${id}`);
  const b = [];
  if (pode()) b.push(['editar', 'Editar', 'btn-primario']);
  if (ehAdmin()) b.push(['excluir', 'Excluir', 'btn-perigo']);
  el.innerHTML = `
    <a class="voltar" href="#/acessos?aba=cameras">← Acessos</a>
    <div class="topo-pagina">
      <div><div class="ficha-cab">${seloAtivo(c.ativa, true)}</div><h1>${esc(c.descricao)}</h1>
        <p class="sub">Câmera da filial <a href="#/filiais/${esc(c.filial_id)}">${esc(c.filial)}</a></p></div>
      <div class="acoes">${botoesAcao(b)}</div>
    </div>
    <div class="grade-2">
      <section class="bloco"><h2>Acesso</h2>${dados([
        ['Aplicativo', c.aplicativo],
        ['IP / DDNS / link', linkOuTexto(c.endereco), true],
        ['Porta', c.porta],
        ['Usuário', c.login_usuario],
        pode() && ['Senha', htmlSenha(c.login_senha), true],
      ])}
      ${pode() && c.qrcode ? `<div class="qr-ficha"><h3>QR code</h3>${svgQr(c.qrcode)}<code>${esc(c.qrcode)}</code><button class="btn btn-sm" type="button" data-btn="copiarQr">Copiar código</button></div>` : ''}
      </section>
      <section class="bloco"><h2>Câmera</h2>${dados([
        ['Filial', `<a href="#/filiais/${esc(c.filial_id)}">${esc(c.filial)}</a>`, true],
        ['Fabricante', c.fabricante], ['Modelo', c.modelo], ['Nº de série', c.numero_serie],
        !pode() && ['QR code', c.tem_qrcode ? 'Cadastrado' : '—'],
        ['Observações', c.observacoes],
        ['Atualizado em', fmtDataHora(c.atualizado_em)],
      ])}</section>
    </div>`;
  ligarBotoes(el, {
    ...acoesSenha(el, c.login_senha),
    copiarQr: () => copiarTexto(c.qrcode, 'Código copiado.'),
    editar: () => formCamera(c),
    excluir: async () => {
      const ok = await formulario({
        titulo: `Excluir a câmera "${c.descricao}"?`,
        intro: '<p class="modal-intro">O cadastro é apagado, mas fica registrado na auditoria. Se a câmera só foi desligada, prefira editar e desmarcar "Câmera ativa".</p>',
        textoBotao: 'Excluir câmera', classeBotao: 'btn-perigo',
        enviar: () => api('DELETE', `/cameras/${c.id}`),
      });
      if (!ok) return false;
      toast('Câmera excluída.');
      ir('#/acessos?aba=cameras');
      return false;
    },
  });
}

async function paginaAcesso(el, [id]) {
  const a = await api('GET', `/acessos/${id}`);
  const email = a.tipo === 'email';
  const voltar = `#/acessos?aba=${a.tipo}`;
  const b = [];
  if (pode()) b.push(['editar', 'Editar', 'btn-primario']);
  if (ehAdmin()) b.push(['excluir', 'Excluir', 'btn-perigo']);
  const aviso = a.ativo && a.funcionario_status === 'desligado'
    ? `<div class="aviso"><p>O responsável <strong>${esc(a.funcionario)}</strong> foi desligado. Troque a senha${email ? ' ou desative o e-mail' : ' ou bloqueie o usuário no sistema'} e atualize este cadastro.</p></div>` : '';
  el.innerHTML = `
    <a class="voltar" href="${voltar}">← Acessos</a>
    <div class="topo-pagina">
      <div><div class="ficha-cab">${selo('t', { t: [TIPOS_ACESSO[a.tipo], 'azul'] })} ${seloAtivo(a.ativo)}</div>
        <h1>${esc(email ? a.login_usuario : a.nome)}</h1><p class="sub">${esc(email ? (a.nome || 'E-mail') : 'Acesso a sistema')}</p></div>
      <div class="acoes">${botoesAcao(b)}</div>
    </div>
    ${aviso}
    <section class="bloco">${dados([
      email ? ['Provedor', a.nome] : ['Sistema', a.nome],
      [email ? 'E-mail' : 'Usuário / login', a.login_usuario],
      pode() && ['Senha', htmlSenha(a.login_senha), true],
      [email ? 'Webmail' : 'Link de acesso', linkOuTexto(a.endereco), true],
      ['Responsável', a.funcionario_id ? `<a href="#/funcionarios/${esc(a.funcionario_id)}">${esc(a.funcionario)}</a>` : 'Nenhum', true],
      ['Filial', a.filial_id ? `<a href="#/filiais/${esc(a.filial_id)}">${esc(a.filial)}</a>` : 'Nenhuma', true],
      ['Observações', a.observacoes],
      ['Atualizado em', fmtDataHora(a.atualizado_em)],
    ])}</section>`;
  ligarBotoes(el, {
    ...acoesSenha(el, a.login_senha),
    editar: () => formAcesso(a.tipo, a),
    excluir: async () => {
      const ok = await formulario({
        titulo: 'Excluir este acesso?',
        intro: '<p class="modal-intro">O cadastro é apagado, mas fica registrado na auditoria. Se o acesso só foi desativado, prefira editar e desmarcar "Acesso ativo".</p>',
        textoBotao: 'Excluir acesso', classeBotao: 'btn-perigo',
        enviar: () => api('DELETE', `/acessos/${a.id}`),
      });
      if (!ok) return false;
      toast('Acesso excluído.');
      ir(voltar);
      return false;
    },
  });
}

// ---------------------------------------------------------------------
// PÁGINA: Fornecedores (valor, vencimento da mensalidade e contrato)
// O próximo vencimento e os dias que faltam vêm calculados do servidor.
// ---------------------------------------------------------------------
const SERVICOS = {
  internet: 'Internet', telefonia: 'Telefonia', sistema: 'Sistema / software', cameras: 'Câmeras / segurança',
  suporte: 'Manutenção / suporte', impressoras: 'Impressoras / locação', hospedagem: 'Hospedagem / e-mail', outros: 'Outros',
};
const PERIODICIDADES = { mensal: 'Mensal', bimestral: 'Bimestral', trimestral: 'Trimestral', semestral: 'Semestral', anual: 'Anual' };
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const fmtCnpj = (c) => {
  if (c && c.length === 14) return `${c.slice(0, 2)}.${c.slice(2, 5)}.${c.slice(5, 8)}/${c.slice(8, 12)}-${c.slice(12)}`;
  return fmtCpf(c);
};
const textoValor = (f) => (f.valor === null || f.valor === undefined ? '' : `${fmtMoeda(f.valor)}${f.periodicidade !== 'mensal' ? ` (${PERIODICIDADES[f.periodicidade].toLowerCase()})` : ''}`);
const textoDias = (n) => (n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `em ${n} dias`);
const textoVencimento = (f) => (f.proximo_vencimento ? `${fmtData(f.proximo_vencimento)} (${textoDias(f.dias_para_vencer)})` : '');
function seloVencimento(f) {
  if (!f.proximo_vencimento) return '—';
  const cor = !f.ativo ? 'cinza' : f.dias_para_vencer === 0 ? 'vermelho' : f.dias_para_vencer <= 7 ? 'ambar' : null;
  const t = `${fmtData(f.proximo_vencimento)} · ${textoDias(f.dias_para_vencer)}`;
  return cor ? selo('v', { v: [t, cor] }) : esc(t);
}
const textoContrato = (f) => {
  if (!f.contrato_fim) return '';
  const n = f.dias_fim_contrato;
  return `${fmtData(f.contrato_fim)}${n < 0 ? ' (terminou)' : n <= 30 ? ` (${textoDias(n)})` : ''}`;
};

const COLS_FORNECEDOR = [
  { titulo: 'Fornecedor', campo: 'nome' },
  { titulo: 'Serviço', texto: (f) => SERVICOS[f.servico] },
  { titulo: 'CNPJ', texto: (f) => (f.cnpj ? fmtCnpj(f.cnpj) : '') },
  { titulo: 'Telefone', campo: 'telefone' },
  { titulo: 'Filial', texto: (f) => f.filial || 'Todas' },
  { titulo: 'Valor', classe: 'num', texto: textoValor },
  { titulo: 'Próximo vencimento', html: seloVencimento, texto: textoVencimento },
  { titulo: 'Contrato até', texto: textoContrato },
  { titulo: 'Situação', html: (f) => seloAtivo(f.ativo), texto: (f) => textoAtivo(f.ativo) },
];

function formFornecedor(f = null) {
  const novo = !f;
  const aberto = formulario({
    titulo: novo ? 'Cadastrar fornecedor' : `Editar ${f.nome}`,
    campos: [
      { nome: 'nome', rotulo: 'Nome do fornecedor', obrigatorio: true, largo: true },
      { nome: 'cnpj', rotulo: 'CNPJ', attrs: 'inputmode="numeric"', ajuda: 'Se for autônomo, pode informar o CPF.' },
      { nome: 'servico', rotulo: 'Tipo de serviço', tipo: 'select', opcoes: opcMapa(SERVICOS) },
      { nome: 'contato', rotulo: 'Pessoa de contato' },
      { nome: 'telefone', rotulo: 'Telefone', attrs: 'inputmode="tel"' },
      { nome: 'email', rotulo: 'E-mail', tipo: 'email' },
      { nome: 'site', rotulo: 'Site / portal do cliente' },
      { nome: 'filial_id', rotulo: 'Filial atendida', tipo: 'select', vazio: 'Todas / empresa toda', opcoes: opcFiliais(true, f?.filial_id) },
      { nome: 'valor', rotulo: 'Valor de cada cobrança (R$)', tipo: 'number', attrs: 'step="0.01" min="0"' },
      { nome: 'periodicidade', rotulo: 'Cobrança', tipo: 'select', vazio: false, opcoes: opcMapa(PERIODICIDADES), padrao: 'mensal' },
      { nome: 'dia_vencimento', rotulo: 'Dia do vencimento', tipo: 'number', attrs: 'min="1" max="31" step="1"', ajuda: 'Dia do mês (1 a 31). Em meses mais curtos, vale o último dia.' },
      { nome: 'mes_referencia', rotulo: 'Mês em que vence', tipo: 'select', opcoes: MESES.map((m, i) => ({ valor: String(i + 1), texto: m })), ajuda: 'Qualquer mês em que a cobrança cai. Ex.: anual que vence em março → Março.' },
      { nome: 'contrato_inicio', rotulo: 'Início do contrato', tipo: 'date' },
      { nome: 'contrato_fim', rotulo: 'Fim do contrato / fidelidade', tipo: 'date', ajuda: 'O sistema avisa 30 dias antes.' },
      { nome: 'ativo', rotulo: 'Fornecedor ativo', tipo: 'checkbox', padrao: true, largo: true },
      { nome: 'observacoes', rotulo: 'Observações', tipo: 'textarea', largo: true },
    ],
    valores: f ? { ...f, cnpj: f.cnpj ? fmtCnpj(f.cnpj) : '', mes_referencia: f.mes_referencia ? String(f.mes_referencia) : '' } : {},
    textoBotao: novo ? 'Cadastrar' : 'Salvar alterações',
    enviar: async (d) => {
      const r = await api(novo ? 'POST' : 'PUT', novo ? '/fornecedores' : `/fornecedores/${f.id}`, d);
      toast(novo ? 'Fornecedor cadastrado.' : 'Alterações salvas.');
      atualizarContador();
      return r;
    },
  });
  // "Mês em que vence" só faz sentido fora da cobrança mensal
  const selPer = $('#f_periodicidade');
  const campoMes = $('#f_mes_referencia')?.closest('.campo');
  if (selPer && campoMes) {
    const ajustar = () => { campoMes.hidden = selPer.value === 'mensal'; };
    selPer.addEventListener('change', ajustar);
    ajustar();
  }
  return aberto;
}

async function paginaFornecedores(el, _p, params) {
  el.innerHTML = `
    <div class="topo-pagina"><div><h1>Fornecedores</h1><p class="sub">Internet, sistemas, câmeras, telefonia e outros serviços: contato, valor e quando vence cada cobrança.</p></div>
    <div class="acoes">${pode() ? '<button class="btn btn-primario" id="novo" type="button">Cadastrar fornecedor</button>' : ''}</div></div>
    <p class="fraco" id="resumoForn" aria-live="polite"></p>
    <div id="lista"></div>`;
  const resumo = $('#resumoForn', el);
  await montarLista($('#lista', el), {
    filtros: [
      { nome: 'busca', tipo: 'busca', rotulo: 'Buscar', placeholder: 'Nome, CNPJ, contato, telefone…' },
      { nome: 'servico', rotulo: 'Serviço', opcoes: opcMapa(SERVICOS) },
      { nome: 'filial_id', rotulo: 'Filial', todos: 'Todas', opcoes: opcFiliais(false) },
      { nome: 'ativo', rotulo: 'Situação', todos: 'Todos', opcoes: [{ valor: '1', texto: 'Ativos' }, { valor: '0', texto: 'Inativos' }] },
    ],
    valores: { ativo: '1', ...params },
    carregar: async (v) => {
      const l = await api('GET', '/fornecedores' + qs(v));
      const ativos = l.filter((f) => f.ativo);
      const total = ativos.reduce((t, f) => t + (f.valor_mensal || 0), 0);
      const semana = ativos.filter((f) => f.dias_para_vencer !== null && f.dias_para_vencer <= 7).length;
      resumo.textContent = ativos.length
        ? `Custo mensal estimado dos ativos listados: ${fmtMoeda(total)}${semana ? ` · ${plural(semana, 'cobrança vence', 'cobranças vencem')} nos próximos 7 dias` : ''}.`
        : '';
      return l;
    },
    colunas: COLS_FORNECEDOR,
    aoClicar: (f) => ir(`#/fornecedores/${f.id}`),
    tituloExport: 'Fornecedores',
    vazio: 'Nenhum fornecedor encontrado.',
  });
  $('#novo', el)?.addEventListener('click', async () => { const r = await formFornecedor(); if (r) ir(`#/fornecedores/${r.id}`); });
}

async function paginaFornecedor(el, [id]) {
  const f = await api('GET', `/fornecedores/${id}`);
  const b = [];
  if (pode()) b.push(['editar', 'Editar', 'btn-primario']);
  if (ehAdmin()) b.push(['excluir', 'Excluir', 'btn-perigo']);
  let avisos = '';
  if (f.ativo && f.dias_para_vencer !== null && f.dias_para_vencer <= 7) avisos += `<div class="aviso neutro"><p>Próxima cobrança vence <strong>${esc(textoDias(f.dias_para_vencer))}</strong> (${esc(fmtData(f.proximo_vencimento))})${f.valor ? `: ${esc(fmtMoeda(f.valor))}` : ''}.</p></div>`;
  if (f.ativo && f.dias_fim_contrato !== null && f.dias_fim_contrato <= 30) avisos += `<div class="aviso neutro"><p>${f.dias_fim_contrato < 0 ? `O contrato terminou em ${esc(fmtData(f.contrato_fim))}.` : `O contrato termina ${esc(textoDias(f.dias_fim_contrato))} (${esc(fmtData(f.contrato_fim))}).`} Hora de renovar ou renegociar, e depois atualizar a data aqui.</p></div>`;
  const vencimento = f.dia_vencimento
    ? `Todo dia ${f.dia_vencimento}${f.periodicidade === 'mensal' ? '' : `, ${PERIODICIDADES[f.periodicidade].toLowerCase()} (a partir de ${MESES[(f.mes_referencia || 1) - 1].toLowerCase()})`}`
    : 'Não informado';
  el.innerHTML = `
    <a class="voltar" href="#/fornecedores">← Fornecedores</a>
    <div class="topo-pagina">
      <div><div class="ficha-cab">${seloAtivo(f.ativo)}${f.servico ? ` ${selo('s', { s: [SERVICOS[f.servico], 'azul'] })}` : ''}</div>
        <h1>${esc(f.nome)}</h1><p class="sub">${f.cnpj ? `${f.cnpj.length === 14 ? 'CNPJ' : 'CPF'} ${esc(fmtCnpj(f.cnpj))}` : 'CNPJ não informado'}</p></div>
      <div class="acoes">${botoesAcao(b)}</div>
    </div>
    ${avisos}
    <div class="grade-2">
      <section class="bloco"><h2>Cobrança</h2>${dados([
        ['Valor', f.valor === null ? '—' : `${fmtMoeda(f.valor)} (${PERIODICIDADES[f.periodicidade].toLowerCase()})`],
        f.periodicidade !== 'mensal' && f.valor !== null && ['Equivale por mês a', fmtMoeda(f.valor_mensal)],
        ['Vencimento', vencimento],
        ['Próxima cobrança', seloVencimento(f), true],
        ['Contrato', f.contrato_inicio || f.contrato_fim ? `${fmtData(f.contrato_inicio)} até ${fmtData(f.contrato_fim)}` : '—'],
      ])}</section>
      <section class="bloco"><h2>Contato</h2>${dados([
        ['Pessoa de contato', f.contato],
        ['Telefone', f.telefone],
        ['E-mail', f.email ? `<a href="mailto:${esc(f.email)}">${esc(f.email)}</a>` : '—', true],
        ['Site / portal', linkOuTexto(f.site), true],
        ['Filial atendida', f.filial_id ? `<a href="#/filiais/${esc(f.filial_id)}">${esc(f.filial)}</a>` : 'Todas / empresa toda', true],
        f.outros.length && ['Também cadastrado em', f.outros.map((o) => `<a href="#/fornecedores/${esc(o.id)}">${esc(o.filial || 'Todas / empresa toda')}</a>${o.ativo ? '' : ' (inativo)'}`).join(', '), true],
        ['Observações', f.observacoes],
      ])}</section>
    </div>`;
  ligarBotoes(el, {
    editar: () => formFornecedor(f),
    excluir: async () => {
      const ok = await formulario({
        titulo: `Excluir ${f.nome}?`,
        intro: '<p class="modal-intro">O cadastro é apagado, mas fica registrado na auditoria. Se o serviço só foi cancelado, prefira editar e desmarcar "Fornecedor ativo" para manter o histórico.</p>',
        textoBotao: 'Excluir fornecedor', classeBotao: 'btn-perigo',
        enviar: () => api('DELETE', `/fornecedores/${f.id}`),
      });
      if (!ok) return false;
      toast('Fornecedor excluído.');
      atualizarContador();
      ir('#/fornecedores');
      return false;
    },
  });
}

// ---------------------------------------------------------------------
// PÁGINA: Pendências
// ---------------------------------------------------------------------
async function paginaPendencias(el) {
  const d = await api('GET', '/pendencias');
  el.innerHTML = `
    <div class="topo-pagina"><div><h1>Pendências</h1><p class="sub">Equipamentos e linhas com funcionários desligados, cobranças de fornecedores que vencem nos próximos 7 dias e contratos perto do fim.</p></div></div>
    <section class="bloco" id="pendEq"></section>
    <section class="bloco mt" id="pendLi"></section>
    <section class="bloco mt" id="pendVenc"></section>
    <section class="bloco mt" id="pendContr"></section>`;
  blocoTabela($('#pendVenc', el), {
    titulo: `Cobranças de fornecedores nos próximos 7 dias (${d.vencimentos.length})`,
    colunas: [
      { titulo: 'Vencimento', html: seloVencimento, texto: textoVencimento },
      { titulo: 'Fornecedor', campo: 'nome' },
      { titulo: 'Serviço', texto: (f) => SERVICOS[f.servico] },
      { titulo: 'Valor', classe: 'num', texto: (f) => (f.valor === null ? '' : fmtMoeda(f.valor)) },
      { titulo: 'Filial', texto: (f) => f.filial || 'Todas' },
      { titulo: 'Telefone', campo: 'telefone' },
    ],
    linhas: d.vencimentos,
    aoClicar: (f) => ir(`#/fornecedores/${f.id}`),
    vazio: 'Nenhuma cobrança vence nos próximos 7 dias.',
  });
  blocoTabela($('#pendContr', el), {
    titulo: `Contratos que terminam em até 30 dias ou já terminaram (${d.contratos.length})`,
    colunas: [
      { titulo: 'Fim do contrato', texto: textoContrato },
      { titulo: 'Fornecedor', campo: 'nome' },
      { titulo: 'Serviço', texto: (f) => SERVICOS[f.servico] },
      { titulo: 'Contato', campo: 'contato' },
      { titulo: 'Telefone', campo: 'telefone' },
    ],
    linhas: d.contratos,
    aoClicar: (f) => ir(`#/fornecedores/${f.id}`),
    vazio: 'Nenhum contrato perto do fim.',
  });
  blocoTabela($('#pendEq', el), {
    titulo: `Equipamentos a devolver (${d.equipamentos.length})`,
    colunas: [
      { titulo: 'Funcionário', campo: 'funcionario' },
      { titulo: 'Matrícula', campo: 'matricula' },
      { titulo: 'Desligado em', texto: (p) => fmtData(p.data_desligamento) },
      { titulo: 'Dias', classe: 'num', texto: (p) => Math.max(0, Math.floor((Date.now() - new Date(p.data_desligamento + 'T12:00:00')) / 86400000)) },
      COL.patrimonio,
      { titulo: 'Equipamento', campo: 'equipamento' },
      COL.categoria,
      { titulo: 'Filial', campo: 'filial' },
      ...(pode() ? [{ titulo: '', semExportar: true, html: () => '<button class="btn btn-sm" type="button" data-acao="devolver">Registrar devolução</button>' }] : []),
    ],
    linhas: d.equipamentos,
    aoClicar: (p) => ir(`#/funcionarios/${p.funcionario_id}`),
    acoes: { devolver: async (p) => { if (await acaoDevolver({ id: p.equipamento_id, patrimonio: p.patrimonio, conservacao: p.conservacao, funcionario: p.funcionario })) navegar(); } },
    vazio: 'Nenhum equipamento pendente. Todos os desligados devolveram o que estava com eles.',
  });
  blocoTabela($('#pendLi', el), {
    titulo: `Linhas em nome de desligados (${d.linhas.length})`,
    colunas: [
      { titulo: 'Número', campo: 'numero' }, { titulo: 'Operadora', campo: 'operadora' },
      { titulo: 'Funcionário', campo: 'funcionario' }, { titulo: 'Aparelho', campo: 'aparelho_patrimonio' },
      ...(pode() ? [{ titulo: '', semExportar: true, html: () => '<button class="btn btn-sm" type="button" data-acao="liberar">Liberar linha</button>' }] : []),
    ],
    linhas: d.linhas,
    aoClicar: (l) => ir(`#/linhas/${l.id}`),
    acoes: {
      liberar: async (l) => {
        await api('PUT', `/linhas/${l.id}`, { status: 'disponivel', funcionario_id: '', aparelho_id: '' });
        toast(`Linha ${l.numero} liberada.`);
        atualizarContador();
        navegar();
      },
    },
    vazio: 'Nenhuma linha pendente.',
  });
}

// ---------------------------------------------------------------------
// PÁGINA: Relatórios
// ---------------------------------------------------------------------
async function paginaRelatorios(el) {
  const funcs = await api('GET', '/funcionarios');
  const optFil = { nome: 'filial_id', rotulo: 'Filial', todos: 'Todas', opcoes: opcFiliais(false) };
  const optCat = { nome: 'categoria_id', rotulo: 'Categoria', todos: 'Todas', opcoes: opcCategorias(false) };
  const busca = { nome: 'busca', tipo: 'busca', rotulo: 'Patrimônio ou equipamento', placeholder: 'Ex.: NB-0012' };
  const porNome = (campo) => (lista) => [...lista].sort((a, b) => String(a[campo] || '').localeCompare(String(b[campo] || ''), 'pt-BR'));
  const RELATORIOS = {
    por_funcionario: {
      titulo: 'Equipamentos por funcionário',
      filtros: [{ nome: 'funcionario_id', rotulo: 'Funcionário', todos: 'Todos com equipamento', opcoes: opcFuncionarios(funcs) }, optFil, optCat],
      carregar: async (v) => (await api('GET', '/equipamentos' + qs(v))).filter((e) => e.funcionario_id),
      ordenar: porNome('funcionario'),
      colunas: [{ titulo: 'Funcionário', campo: 'funcionario' }, { titulo: 'Matrícula', campo: 'funcionario_matricula' }, COL.patrimonio, COL.categoria, COL.descricao, COL.filial, { titulo: 'Desde', texto: (e) => fmtData(e.data_entrega) }, COL.status],
    },
    por_filial: {
      titulo: 'Equipamentos por filial',
      filtros: [optFil, optCat, { nome: 'status', rotulo: 'Situação', todos: 'Todas (menos baixados)', opcoes: opcMapa(STATUS) }],
      carregar: (v) => api('GET', '/equipamentos' + qs(v)),
      ordenar: porNome('filial'),
      colunas: [COL.filial, COL.patrimonio, COL.categoria, COL.descricao, COL.responsavel, COL.status, COL.conservacao],
    },
    disponiveis: {
      titulo: 'Equipamentos disponíveis em estoque',
      filtros: [optFil, optCat],
      carregar: (v) => api('GET', '/equipamentos' + qs({ ...v, status: 'disponivel' })),
      colunas: [COL.patrimonio, COL.categoria, COL.descricao, COL.fabricante, COL.serie, COL.filial, COL.conservacao],
    },
    manutencao: {
      titulo: 'Equipamentos em manutenção',
      filtros: [optFil, optCat],
      carregar: (v) => api('GET', '/equipamentos' + qs({ ...v, status: 'manutencao' })),
      colunas: [COL.patrimonio, COL.categoria, COL.descricao, COL.filial, COL.responsavel, COL.conservacao],
    },
    sem_responsavel: {
      titulo: 'Equipamentos sem responsável',
      filtros: [optFil, optCat],
      carregar: (v) => api('GET', '/equipamentos' + qs({ ...v, sem_responsavel: '1' })),
      colunas: [COL.patrimonio, COL.categoria, COL.descricao, COL.filial, COL.status, COL.conservacao],
    },
    historico: {
      titulo: 'Histórico de movimentações',
      filtros: [busca, { nome: 'tipo', rotulo: 'Tipo', opcoes: TIPOS_MOV.map((t) => ({ valor: t, texto: t })) },
        { nome: 'funcionario_id', rotulo: 'Funcionário', opcoes: opcFuncionarios(funcs) }, optFil, optCat,
        { nome: 'de', tipo: 'date', rotulo: 'De' }, { nome: 'ate', tipo: 'date', rotulo: 'Até' }],
      carregar: (v) => api('GET', '/movimentacoes' + qs(v)),
      colunas: COLS_MOV,
    },
    pendentes: {
      titulo: 'Funcionários desligados com equipamentos pendentes',
      filtros: [],
      carregar: async () => (await api('GET', '/pendencias')).equipamentos,
      colunas: [{ titulo: 'Funcionário', campo: 'funcionario' }, { titulo: 'Matrícula', campo: 'matricula' }, { titulo: 'Desligado em', texto: (p) => fmtData(p.data_desligamento) }, COL.patrimonio, { titulo: 'Equipamento', campo: 'equipamento' }, COL.categoria, { titulo: 'Filial', campo: 'filial' }],
    },
    linhas: {
      titulo: 'Relação de chips e linhas telefônicas',
      filtros: [{ nome: 'status', rotulo: 'Situação', todos: 'Todas', opcoes: opcMapa(STATUS_LINHA) }, optFil],
      carregar: (v) => api('GET', '/linhas' + qs(v)),
      colunas: COLS_LINHA,
    },
    inventario: {
      titulo: 'Inventário geral (inclui baixados)',
      filtros: [busca, optFil, optCat, { nome: 'status', rotulo: 'Situação', opcoes: opcMapa(STATUS) }],
      carregar: (v) => api('GET', '/equipamentos' + qs({ ...v, incluir_baixados: '1' })),
      colunas: [COL.patrimonio, COL.categoria, COL.descricao, COL.fabricante, COL.serie, { titulo: 'IMEI', campo: 'imei' }, { titulo: 'Telefone', campo: 'numero_telefone' }, { titulo: 'E-mail / login', campo: 'login_usuario' }, COL.filial, COL.responsavel, COL.status, COL.conservacao,
        { titulo: 'Aquisição', texto: (e) => fmtData(e.data_aquisicao) }, { titulo: 'Nota fiscal', campo: 'nota_fiscal' }, { titulo: 'Valor', texto: (e) => (e.valor_aquisicao == null ? '' : fmtMoeda(e.valor_aquisicao)) }],
    },
  };
  el.innerHTML = `
    <div class="topo-pagina"><div><h1>Relatórios</h1><p class="sub">Escolha o relatório, filtre e exporte para Excel ou PDF.</p></div></div>
    <div class="seletor-relatorio"><label for="rel">Relatório<select id="rel">${Object.entries(RELATORIOS).map(([k, r]) => `<option value="${k}">${esc(r.titulo)}</option>`).join('')}</select></label></div>
    <div id="relLista"></div>`;
  const abrir = (k) => {
    const r = RELATORIOS[k];
    return montarLista($('#relLista', el), {
      filtros: r.filtros, carregar: r.carregar, ordenar: r.ordenar, colunas: r.colunas, tituloExport: r.titulo,
      vazio: 'Nenhum registro para este relatório com esses filtros.',
      aoClicar: (l) => (l.equipamento_id ? ir(`#/equipamentos/${l.equipamento_id}`) : l.patrimonio ? ir(`#/equipamentos/${l.id}`) : ir(`#/linhas/${l.id}`)),
    });
  };
  $('#rel', el).onchange = (e) => abrir(e.target.value);
  await abrir('por_funcionario');
}

// ---------------------------------------------------------------------
// PÁGINA: Configurações (categorias, usuários, auditoria)
// ---------------------------------------------------------------------
async function paginaConfiguracoes(el) {
  el.innerHTML = `<div class="topo-pagina"><div><h1>Configurações</h1><p class="sub">Categorias de equipamentos${ehAdmin() ? ', usuários do sistema' : ''} e registro de auditoria.</p></div></div><section class="bloco" id="abasConfig"></section>`;
  const lista = [
    {
      titulo: 'Categorias',
      render: async (c) => {
        const cats = await api('GET', '/categorias');
        blocoTabela(c, {
          titulo: 'Categorias de equipamentos',
          extra: '<button class="btn btn-sm btn-primario" type="button" data-btn2="novaCat">Nova categoria</button>',
          colunas: [
            { titulo: 'Categoria', campo: 'nome' },
            { titulo: 'Tem IMEI', texto: (x) => (x.usa_imei ? 'Sim' : 'Não') },
            { titulo: 'Aceita linha', texto: (x) => (x.usa_linha ? 'Sim' : 'Não') },
            { titulo: 'Usa VPN', texto: (x) => (x.usa_vpn ? 'Sim' : 'Não') },
            { titulo: 'Equipamentos', campo: 'total', classe: 'num' },
            { titulo: 'Situação', texto: (x) => (x.ativa ? 'Ativa' : 'Inativa') },
          ],
          linhas: cats,
          aoClicar: async (x) => { if (await formCategoria(x)) mostrarDeNovo(0); },
        });
        $('[data-btn2="novaCat"]', c).onclick = async () => { if (await formCategoria()) mostrarDeNovo(0); };
      },
    },
  ];
  if (ehAdmin()) {
    lista.push({
      titulo: 'Usuários',
      render: async (c) => {
        const us = await api('GET', '/usuarios');
        blocoTabela(c, {
          titulo: 'Usuários do sistema',
          extra: '<button class="btn btn-sm btn-primario" type="button" data-btn2="novoUser">Novo usuário</button>',
          colunas: [
            { titulo: 'Nome', campo: 'nome' }, { titulo: 'E-mail', campo: 'email' },
            { titulo: 'Perfil', texto: (u) => PERFIS[u.perfil] },
            { titulo: 'Situação', texto: (u) => (u.ativo ? 'Ativo' : 'Bloqueado') },
            { titulo: 'Criado em', texto: (u) => fmtData(u.criado_em) },
          ],
          linhas: us, exportavel: false,
          aoClicar: async (u) => { if (await formUsuario(u)) mostrarDeNovo(1); },
        });
        $('[data-btn2="novoUser"]', c).onclick = async () => { if (await formUsuario()) mostrarDeNovo(1); };
      },
    });
  }
  lista.push({
    titulo: 'Auditoria',
    render: (c) => montarLista(c, {
      filtros: [
        { nome: 'tabela', rotulo: 'Cadastro', todos: 'Todos', opcoes: ['equipamentos', 'vinculos', 'transferencias', 'manutencoes', 'funcionarios', 'filiais', 'categorias', 'linhas', 'usuarios'].map((t) => ({ valor: t, texto: t })) },
        { nome: 'de', tipo: 'date', rotulo: 'De' }, { nome: 'ate', tipo: 'date', rotulo: 'Até' },
      ],
      carregar: (v) => api('GET', '/auditoria' + qs(v)),
      colunas: [
        { titulo: 'Data', texto: (a) => fmtDataHora(a.ocorrido_em) },
        { titulo: 'Usuário', campo: 'usuario_nome' },
        { titulo: 'Cadastro', campo: 'tabela' },
        { titulo: 'Operação', texto: (a) => ({ INSERT: 'Inclusão', UPDATE: 'Alteração', DELETE: 'Exclusão' }[a.operacao] || a.operacao) },
        { titulo: 'Antes', html: (a) => `<div class="json-mini">${esc(resumoJson(a.dados_anteriores))}</div>`, texto: (a) => resumoJson(a.dados_anteriores) },
        { titulo: 'Depois', html: (a) => `<div class="json-mini">${esc(resumoJson(a.dados_novos))}</div>`, texto: (a) => resumoJson(a.dados_novos) },
      ],
      tituloExport: 'Auditoria',
      vazio: 'Nenhum registro de auditoria nesse período.',
    }),
  });
  const container = $('#abasConfig', el);
  abas(container, lista);
  function mostrarDeNovo(i) { container.querySelector(`[data-aba="${i}"]`)?.click(); }
}

function resumoJson(s) {
  if (!s) return '';
  try {
    const o = JSON.parse(s);
    return Object.entries(o).filter(([k]) => !['id', 'criado_em', 'atualizado_em'].includes(k)).slice(0, 8)
      .map(([k, v]) => `${k}: ${v === null ? '(vazio)' : String(v).slice(0, 40)}`).join('\n');
  } catch { return s; }
}

function formCategoria(cat = null) {
  return formulario({
    titulo: cat ? `Editar ${cat.nome}` : 'Nova categoria',
    campos: [
      { nome: 'nome', rotulo: 'Nome da categoria', obrigatorio: true, largo: true },
      { nome: 'usa_imei', rotulo: 'Tem IMEI (celulares)', tipo: 'checkbox', largo: true },
      { nome: 'usa_linha', rotulo: 'Pode receber linha telefônica', tipo: 'checkbox', largo: true },
      { nome: 'usa_vpn', rotulo: 'Usa VPN (pergunta no cadastro se a VPN já está instalada)', tipo: 'checkbox', largo: true },
      { nome: 'ativa', rotulo: 'Categoria ativa', tipo: 'checkbox', padrao: true, largo: true },
    ],
    valores: cat || {},
    textoBotao: cat ? 'Salvar' : 'Criar categoria',
    enviar: async (d) => {
      const r = await api(cat ? 'PUT' : 'POST', cat ? `/categorias/${cat.id}` : '/categorias', d);
      await carregarBase();
      toast(cat ? 'Categoria atualizada.' : 'Categoria criada.');
      return r;
    },
  });
}

function formUsuario(u = null) {
  const campos = [
    { nome: 'nome', rotulo: 'Nome', obrigatorio: true, largo: true },
    ...(u ? [] : [{ nome: 'email', rotulo: 'E-mail', tipo: 'email', obrigatorio: true, largo: true }]),
    { nome: 'perfil', rotulo: 'Perfil', tipo: 'select', vazio: false, opcoes: opcMapa(PERFIS), padrao: 'consulta', ajuda: 'Consulta só visualiza. TI cadastra e movimenta (sem acesso às Configurações). Administrador faz tudo.' },
    { nome: 'senha', rotulo: u ? 'Nova senha (opcional)' : 'Senha inicial', tipo: 'password', obrigatorio: !u, attrs: 'autocomplete="new-password" minlength="8"', ajuda: 'Mínimo de 8 caracteres.' },
    ...(u ? [{ nome: 'ativo', rotulo: 'Usuário ativo (pode entrar no sistema)', tipo: 'checkbox', largo: true }] : []),
  ];
  return formulario({
    titulo: u ? `Editar ${u.nome}` : 'Novo usuário',
    intro: u ? `<p class="modal-intro">${esc(u.email)}</p>` : '',
    campos, valores: u || {},
    textoBotao: u ? 'Salvar' : 'Criar usuário',
    enviar: async (d) => {
      if (u && !d.senha) delete d.senha;
      const r = await api(u ? 'PUT' : 'POST', u ? `/usuarios/${u.id}` : '/usuarios', d);
      toast(u ? 'Usuário atualizado.' : 'Usuário criado. Passe o e-mail e a senha inicial para a pessoa.');
      return r;
    },
  });
}

// ---------------------------------------------------------------------
// Navegação
// ---------------------------------------------------------------------
const PAGINAS = [
  ['/painel', paginaPainel],
  ['/equipamentos', paginaEquipamentos],
  ['/equipamentos/:id', paginaEquipamento],
  ['/funcionarios', paginaFuncionarios],
  ['/funcionarios/:id', paginaFuncionario],
  ['/filiais', paginaFiliais],
  ['/filiais/:id', paginaFilial],
  ['/movimentacoes', paginaMovimentacoes],
  ['/linhas', paginaLinhas],
  ['/linhas/:id', paginaLinha],
  ['/acessos', paginaAcessos],
  ['/acessos/cameras/:id', paginaCamera],
  ['/acessos/:id', paginaAcesso],
  ['/fornecedores', paginaFornecedores],
  ['/fornecedores/:id', paginaFornecedor],
  ['/pendencias', paginaPendencias],
  ['/relatorios', paginaRelatorios],
  ['/configuracoes', paginaConfiguracoes],
];

const MENU = [
  ['/painel', 'Painel'],
  ['/equipamentos', 'Equipamentos'],
  ['/funcionarios', 'Funcionários'],
  ['/filiais', 'Filiais'],
  ['/movimentacoes', 'Movimentações'],
  ['/linhas', 'Linhas e chips'],
  ['/acessos', 'Acessos'],
  ['/fornecedores', 'Fornecedores'],
  ['/pendencias', 'Pendências'],
  ['/relatorios', 'Relatórios'],
];

async function navegar() {
  if (!estado.usuario) return;
  estado.graficos.forEach((g) => g.destroy());
  estado.graficos = [];
  const [caminho, busca] = (location.hash.slice(1) || '/painel').split('?');
  const partes = caminho.split('/').filter(Boolean);
  const params = Object.fromEntries(new URLSearchParams(busca || ''));
  for (const [padrao, fn] of PAGINAS) {
    const pp = padrao.split('/').filter(Boolean);
    if (pp.length !== partes.length || pp.some((p, i) => !p.startsWith(':') && p !== partes[i])) continue;
    const args = partes.filter((_, i) => pp[i].startsWith(':')).map(decodeURIComponent);
    document.querySelectorAll('.menu a').forEach((a) => a.classList.toggle('ativo', a.getAttribute('href') === `#/${partes[0]}`));
    $('.app')?.classList.remove('menu-aberto');
    // Cada navegação desenha num contêiner novo: se a pessoa trocar de tela
    // antes de uma página lenta terminar, a página antiga não sobrescreve a nova.
    const conteudo = $('#conteudo');
    const el = document.createElement('div');
    conteudo.replaceChildren(el);
    el.innerHTML = '<div class="carregando">Carregando…</div>';
    try {
      if (padrao === '/configuracoes' && !ehAdmin()) throw new Error('Seu perfil não tem acesso às configurações.');
      await fn(el, args, params);
    } catch (e) {
      el.innerHTML = `<div class="vazio">${esc(e.message)}</div>`;
    }
    if (el.isConnected) { conteudo.focus({ preventScroll: true }); window.scrollTo(0, 0); }
    return;
  }
  location.hash = '#/painel';
}

// ---------------------------------------------------------------------
// Entrada, login e estrutura
// ---------------------------------------------------------------------
function telaAcesso({ titulo, texto, campos, botao, enviar, mensagem }) {
  $('#raiz').innerHTML = `
    <div class="login"><div class="login-cartao">
      <div class="marca-icone" aria-hidden="true"></div>
      <h1>${esc(titulo)}</h1><p>${esc(texto)}</p>
      <form novalidate>
        ${campos.map((c) => `<div class="campo"><label for="a_${c.nome}">${esc(c.rotulo)}</label><input id="a_${c.nome}" name="${c.nome}" type="${c.tipo || 'text'}" autocomplete="${c.auto || 'off'}" required></div>`).join('')}
        <p class="erro-form" ${mensagem ? '' : 'hidden'}>${esc(mensagem || '')}</p>
        <button class="btn btn-primario" type="submit">${esc(botao)}</button>
      </form>
    </div></div>`;
  const form = $('#raiz form');
  const erroEl = $('.erro-form', form);
  form.onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    const btn = $('button', form);
    btn.disabled = true;
    try {
      await enviar(d);
      await iniciar();
    } catch (err) {
      erroEl.textContent = err.message;
      erroEl.hidden = false;
      btn.disabled = false;
    }
  };
  $('input', form).focus();
}

function telaLogin(mensagem) {
  estado.usuario = null;
  telaAcesso({
    titulo: 'Controle de Ativos de TI', texto: 'Entre com seu e-mail e senha.', botao: 'Entrar', mensagem,
    campos: [{ nome: 'email', rotulo: 'E-mail', tipo: 'email', auto: 'username' }, { nome: 'senha', rotulo: 'Senha', tipo: 'password', auto: 'current-password' }],
    enviar: (d) => api('POST', '/auth/login', d),
  });
}

function telaPrimeiroAcesso() {
  telaAcesso({
    titulo: 'Primeiro acesso',
    texto: 'Crie o usuário administrador. Depois você cadastra os demais usuários em Configurações.',
    botao: 'Criar administrador e entrar',
    campos: [
      { nome: 'nome', rotulo: 'Seu nome', auto: 'name' },
      { nome: 'email', rotulo: 'E-mail', tipo: 'email', auto: 'username' },
      { nome: 'senha', rotulo: 'Senha (mínimo 8 caracteres)', tipo: 'password', auto: 'new-password' },
      { nome: 'confirmacao', rotulo: 'Repita a senha', tipo: 'password', auto: 'new-password' },
    ],
    enviar: (d) => {
      if (d.senha !== d.confirmacao) throw new Error('As senhas não conferem.');
      return api('POST', '/auth/setup', d);
    },
  });
}

async function montarApp() {
  const u = estado.usuario;
  $('#raiz').innerHTML = `
    <div class="app">
      <div class="barra-movel"><button type="button" id="abrirMenu" aria-label="Abrir menu">Menu</button><strong>Ativos de TI</strong></div>
      <aside class="lateral">
        <div class="marca"><div class="marca-icone" aria-hidden="true"></div><div><strong>Ativos de TI</strong><span>Controle de equipamentos</span></div></div>
        <nav class="menu" aria-label="Menu principal">
          ${MENU.map(([h, t]) => `<a href="#${h}">${esc(t)}${h === '/pendencias' ? ' <span class="contador" id="contadorPendencias" hidden></span>' : ''}</a>`).join('')}
          ${ehAdmin() ? '<div class="menu-sep"></div><a href="#/configuracoes">Configurações</a>' : ''}
        </nav>
        <div class="conta"><strong>${esc(u.nome)}</strong>${esc(PERFIS[u.perfil])}
          <div class="acoes-conta"><button type="button" id="trocarSenha">Trocar senha</button><button type="button" id="sair">Sair</button></div>
        </div>
      </aside>
      <main id="conteudo" tabindex="-1"></main>
    </div>`;
  $('#abrirMenu').onclick = () => $('.app').classList.toggle('menu-aberto');
  $('.app').addEventListener('click', (e) => { if (e.target.classList.contains('app')) e.target.classList.remove('menu-aberto'); });
  $('#sair').onclick = async () => { try { await api('POST', '/auth/logout'); } catch { /* ignora */ } telaLogin(); };
  $('#trocarSenha').onclick = () => formulario({
    titulo: 'Trocar minha senha',
    campos: [
      { nome: 'senha_atual', rotulo: 'Senha atual', tipo: 'password', obrigatorio: true, largo: true, attrs: 'autocomplete="current-password"' },
      { nome: 'nova_senha', rotulo: 'Nova senha (mínimo 8 caracteres)', tipo: 'password', obrigatorio: true, largo: true, attrs: 'autocomplete="new-password"' },
    ],
    textoBotao: 'Trocar senha',
    enviar: async (d) => { await api('POST', '/auth/senha', d); toast('Senha alterada.'); return true; },
  });
  await carregarBase();
  window.onhashchange = navegar;
  atualizarContador();
  await navegar();
}

async function iniciar() {
  if (window.Chart) {
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    Chart.defaults.color = '#5e6a75';
  }
  try {
    const s = await api('GET', '/auth/status');
    if (s.precisa_configurar) return telaPrimeiroAcesso();
  } catch (e) {
    $('#raiz').innerHTML = `<div class="vazio tela-cheia">Não foi possível conectar à API: ${esc(e.message)}</div>`;
    return;
  }
  try {
    estado.usuario = await api('GET', '/auth/me');
  } catch {
    return telaLogin();
  }
  await montarApp();
}

iniciar();
