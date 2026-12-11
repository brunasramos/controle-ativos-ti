# Controle de Ativos de TI

Sistema web para controlar os equipamentos de TI da empresa: onde cada equipamento está, com quem, em qual filial e todo o histórico de entregas, devoluções, transferências, manutenções e linhas telefônicas.

**Tecnologia:** Cloudflare Pages (site + API) e Cloudflare D1 (banco de dados). Tudo dentro do plano gratuito da Cloudflare, sem pausa por inatividade.

---

## Passo a passo

### 1. Instale as ferramentas (uma vez só)

- **Node.js** (versão LTS): https://nodejs.org
- **Git**: https://git-scm.com
- **VS Code**: https://code.visualstudio.com

Você também precisa de uma conta no **GitHub** e outra na **Cloudflare**.

### 2. Abra o projeto no VS Code

1. Extraia o arquivo `.zip` numa pasta, por exemplo `Documentos/controle-ativos-ti`.
2. No VS Code: **Arquivo → Abrir Pasta…** e escolha essa pasta.
3. Abra o terminal: **Terminal → Novo Terminal** (ou `Ctrl + '`).

> **Windows:** se aparecer o erro *"a execução de scripts foi desabilitada neste sistema"*, rode uma vez:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` e confirme com `S`.

### 3. Instale as dependências

```bash
npm install
```

### 4. Conecte com a sua conta Cloudflare

```bash
npx wrangler login
```

O navegador vai abrir. Clique em **Allow** para autorizar.

### 5. Crie o banco de dados

```bash
npx wrangler d1 create controle-ativos-ti
```

O terminal mostra um trecho com `database_id = "..."`. Copie esse código e cole no arquivo **`wrangler.toml`**, no lugar de `COLE_AQUI_O_DATABASE_ID`. Salve o arquivo.

### 6. Crie as tabelas

```bash
npm run db:local
npm run db:remoto
```

O primeiro comando cria o banco de teste no seu computador. O segundo cria o banco de verdade na Cloudflare. Rode cada um **uma vez só**: se rodar de novo, aparece o erro "already exists" (as tabelas já existem).

### 7. Teste no seu computador

```bash
npm run dev
```

Abra **http://localhost:8788** no navegador. Na primeira vez, o sistema pede para criar o usuário administrador. Esse teste usa o banco local: nada do que você cadastrar aqui vai para a nuvem.

Para parar, aperte `Ctrl + C` no terminal.

### 8. Suba o código para o GitHub

1. No site do GitHub, clique em **New repository**. Dê o nome `controle-ativos-ti`, marque **Private** e **não** marque nenhuma opção de README ou .gitignore. Clique em **Create repository**.
2. No terminal do VS Code (troque `SEU-USUARIO` pelo seu usuário do GitHub):

```bash
git init
git add .
git commit -m "Primeira versão do controle de ativos de TI"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/controle-ativos-ti.git
git push -u origin main
```

Se for a primeira vez usando o Git neste computador, ele pode pedir seu nome e e-mail:

```bash
git config --global user.name "Seu Nome"
git config --global user.email "seu@email.com"
```

### 9. Publique na Cloudflare

1. No painel da Cloudflare: **Workers & Pages → Create → aba Pages → Connect to Git**.
2. Escolha o repositório `controle-ativos-ti`.
3. Em **Build settings**:
   - Framework preset: **None**
   - Build command: *(deixe vazio)*
   - Build output directory: **`public`**
4. Clique em **Save and Deploy**.

A Cloudflare lê o `wrangler.toml` e já liga o banco ao site. Para conferir: abra o projeto → **Settings → Bindings**. Deve aparecer **DB → controle-ativos-ti**. Se não aparecer, clique em **Add → D1 database**, use o nome de variável **`DB`**, escolha `controle-ativos-ti` e faça um novo deploy (**Deployments → ⋯ → Retry deployment**).

### 10. Crie o administrador (faça logo após publicar)

Abra o endereço `https://controle-ativos-ti.pages.dev` (ou o nome que a Cloudflare mostrar). A tela de **Primeiro acesso** aparece: crie o seu usuário. **Faça isso logo após publicar**, porque a primeira pessoa que abrir o site vira administradora. Depois disso a tela some e só entra quem tem usuário.

Os demais usuários você cria em **Configurações → Usuários**.

### 11. Domínio próprio (opcional)

No projeto do Pages: **Custom domains → Set up a custom domain**, digite o endereço (por exemplo `ativos.suaempresa.com.br`) e siga as instruções. Se o DNS do domínio estiver fora da Cloudflare (na HostGator, por exemplo), a Cloudflare mostra o registro **CNAME** que precisa ser criado lá.

---

## Antes de usar de verdade

- **Nome da empresa no termo:** abra `public/app.js` e troque, logo no começo do arquivo, `const NOME_EMPRESA = 'Nome da sua empresa';`.
- **Texto do termo de responsabilidade:** as cláusulas estão em `public/app.js`, na função `gerarTermo`. Vale pedir para o RH ou o jurídico revisar o texto.
- **Ordem recomendada de cadastro:** filiais → funcionários → equipamentos → entregas → linhas.

## Como atualizar o sistema depois

Altere o código no VS Code e rode:

```bash
git add .
git commit -m "Descreva o que mudou"
git push
```

A Cloudflare publica a nova versão sozinha em cerca de 1 minuto.

## Atualizações do banco

Quando uma atualização trouxer um arquivo novo na pasta `migracoes/`, rode o comando dela **uma vez só** (se o seu banco já existia antes da atualização):

| Atualização | O que muda | Comandos |
|---|---|---|
| 002 | E-mail/login e senha no cadastro do equipamento; telefone e e-mail no termo | `npm run migrar:local` e `npm run migrar:remoto` |
| 006 | Página "Acessos": câmeras das lojas (login, senha, série, QR code), sistemas e e-mails | `npm run migrar6:local` e `npm run migrar6:remoto` |
| 007 | Fornecedores: CNPJ, contato, valor, vencimento da mensalidade e contrato, com avisos de vencimento | `npm run migrar7:local` e `npm run migrar7:remoto` |
| 008 | O mesmo fornecedor (mesmo CNPJ) pode ser cadastrado em filiais diferentes | `npm run migrar8:local` e `npm run migrar8:remoto` |

Quem instalar do zero não precisa rodar: o `schema.sql` já vem atualizado.

## Backup

```bash
npm run backup
```

Gera o arquivo `backup.sql` com todos os dados. Guarde num lugar seguro (ele não vai para o GitHub). Recomendado: uma vez por semana.

---

## Perfis de acesso

| Perfil | O que pode fazer |
|---|---|
| Administrador | Tudo, inclusive usuários, baixa patrimonial e exclusões |
| TI | Cadastrar, entregar, devolver, transferir, manutenção, linhas |
| Consulta | Apenas visualizar e exportar relatórios |

## Regras garantidas pelo sistema

1. Um equipamento nunca fica com dois funcionários ao mesmo tempo (trava no banco).
2. Equipamento em uso, em manutenção ou em transferência não pode ser entregue.
3. Toda movimentação fica no histórico, e o histórico não pode ser apagado (trava no banco).
4. Desligar um funcionário mantém o histórico e coloca os equipamentos dele na lista de **Pendências** até a devolução.
5. Equipamento com histórico não pode ser excluído: usa-se a **baixa patrimonial**.
6. A transferência só muda a filial do equipamento quando o destino confirma o recebimento.
7. A devolução encerra o vínculo com o funcionário.
8. A ficha do equipamento mostra todos os responsáveis anteriores.
9. A ficha do funcionário mostra todos os equipamentos que já ficaram com ele.
10. O painel e o menu alertam sobre equipamentos e linhas pendentes de devolução.

Toda inclusão e alteração fica registrada em **Configurações → Auditoria** (quem fez, quando, como era e como ficou).

## Estrutura do projeto

```
controle-ativos-ti/
├── public/                 → telas (o que aparece no navegador)
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── functions/api/[[path]].js  → entrada da API (todas as rotas /api/*)
├── src/                    → regras de negócio da API
│   ├── auth.js             → login, sessões e usuários
│   ├── cadastros.js        → filiais, categorias, funcionários, equipamentos, linhas
│   ├── movimentos.js       → entrega, devolução, repasse, transferência, manutenção, baixa, desligamento
│   ├── consultas.js        → painel, fichas, históricos, pendências, auditoria
│   └── util.js             → funções de apoio
├── schema.sql              → estrutura do banco (tabelas, travas e consultas)
├── wrangler.toml           → configuração da Cloudflare
└── package.json
```
