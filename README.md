# IBSystems · SDAI

[![CI](https://github.com/caiquemiranda/sdai-analytics/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/caiquemiranda/sdai-analytics/actions/workflows/ci.yml)

Sistema de relatórios e monitoramento de detecção de incêndio a partir do
histórico dos painéis TSW (Simplex), por cliente.

O sistema importa o **Entire Historical Log Report** (.txt) exportado do TSW,
guarda tudo num banco local por **cliente → site (painel) → eventos** e mostra
alarmes, falhas e supervisão num painel web.

**Sumário:**
[Início rápido](#início-rápido) ·
[Comandos](#comandos-do-dia-a-dia) ·
[Configuração](#configuração) ·
[Backup](#backup-e-restauração) ·
[Problemas comuns](#problemas-comuns) ·
[Funcionalidades](#funcionalidades) ·
[Como funciona](#como-funciona) ·
[Referência](#referência) ·
[Desenvolvimento](#desenvolvimento)

---

## Início rápido

### 1. Pré-requisitos

| Ferramenta | Versão | Como conferir |
|---|---|---|
| [Node.js](https://nodejs.org) | **22.13 ou mais novo** (usa o SQLite embutido no Node, sem dependência nativa) | `node -v` |
| Git | qualquer recente | `git --version` |

### 2. Baixar o projeto

```bash
git clone https://github.com/caiquemiranda/sdai-analytics.git
cd sdai-analytics
```

### 3. Rodar: um comando só

```bash
npm run app
```

O comando:
1. instala as dependências na primeira vez;
2. sobe o **backend** (API e banco) em `http://127.0.0.1:3001`;
3. sobe o **dashboard** em `http://localhost:5173` (ou na próxima porta livre);
4. abre o navegador.

No Windows também dá para dar **dois cliques em `iniciar.cmd`**.
Para encerrar: **Ctrl+C** (ou feche a janela). Isso derruba backend e dashboard juntos.

> **Windows/PowerShell:** se aparecer *"a execução de scripts foi desabilitada neste sistema"*,
> use `npm.cmd` no lugar de `npm` (ex.: `npm.cmd run app`) ou os arquivos `iniciar.cmd` / `iniciar-demo.cmd`.
> Veja [Problemas comuns](#problemas-comuns).

### 4. Ver com dados de exemplo (demonstração)

O repositório não traz dados de clientes. Para explorar o sistema sem tocar no banco real:

```bash
npm run demo
```

ou **dois cliques em `iniciar-demo.cmd`**. O modo demonstração:
- usa um **banco separado** (`db/demo.sqlite`), carregado com o **log de exemplo**
  (instalação fictícia "Planta Demo", 12 semanas, ~5 mil eventos com detector intermitente,
  cascata no laço, falha de placa e de terra);
- mostra só os clientes de exemplo (`config/clients.example.json`);
- roda o backend na porta **3002**, então pode ficar aberto ao mesmo tempo que o app real;
- abre direto em `/analytics/demo`.

Rodar de novo não duplica nada. Para começar do zero, apague `db/demo.sqlite`.

> Com o app real aberto, cadastre os clientes ([Configuração](#clientes)) e envie os logs em
> **Banco de dados → cliente → Subir novo log**.
> (Também dá para carregar o exemplo no banco real com `npm run db:demo`, mas o modo demonstração é mais limpo.)

**Próximo passo:** o [guia de análise](docs/como-analisar.md) explica, passo a passo, como investigar os dados.

---

## Comandos do dia a dia

| Comando | O que faz |
|---|---|
| `npm run app` | desenvolvimento: backend (porta 3001) + dashboard Vite (5173, ou a próxima livre); recarrega ao salvar |
| `npm run app:prod` | compila o dashboard e serve tudo pelo backend em http://127.0.0.1:3001 (um processo só) |
| `npm run app -- --no-open` | não abre o navegador |
| `npm run app -- --check` | sobe tudo, confere que dashboard e API respondem, e encerra |
| `npm run demo` | modo demonstração: banco separado com o log de exemplo, porta 3002 ([detalhes](#4-ver-com-dados-de-exemplo-demonstração)) |
| `npm run db:demo` | cria o cliente "Planta Demo" e importa o log de exemplo **no banco atual** |
| `npm run db:stats` | clientes, sites e totais do banco |
| `npm run db:backup` | gera um backup do banco em `backups/` ([detalhes](#backup-e-restauração)) |

Se o backend já estiver rodando, o `npm run app` reaproveita o que está no ar.
Rodar as partes separadas continua possível: `npm run server` (API) e `npm run dev` (dashboard).

### Banco pela linha de comando

```bash
npm run db:import -- --client demo samples/exemplo-tsw.txt   # importa só o que é novo (aceita vários arquivos)
npm run db:check -- --client demo                            # integridade: buracos na sequência do TSW
npm run db:stats                                             # clientes, sites e totais
```

Opções do import: `--site <id>` para um arquivo sem cabeçalho num cliente com vários sites, e
`--novo-site` para confirmar o cadastro de um painel novo do cliente.

---

## Configuração

### Variáveis de ambiente

| Variável | Padrão | Para quê |
|---|---|---|
| `PORT` | `3001` | porta do backend |
| `HOST` | `127.0.0.1` | interface de rede. Use `0.0.0.0` para expor na rede local (**não há login**: só em rede confiável) |
| `SDAI_DB` | `db/sdai.sqlite` | caminho do banco. Útil para testes com um banco temporário |
| `SDAI_CLIENTS` | `config/clients.json` | arquivo com a lista de clientes (o modo demonstração usa `config/clients.example.json`) |

Exemplo (PowerShell): `$env:SDAI_DB = "C:\temp\teste.sqlite"; npm run app`

### Clientes

O jeito mais simples é o **painel de clientes**: menu lateral → **Clientes** (`/admin/clientes`).
Ali dá para cadastrar um cliente novo e editar nome, **logo** (PNG, JPG, WEBP ou SVG, até 1 MB)
e **contato** (nome, e-mail e telefone). A logo aparece nos cards, no topo das telas do cliente
e nos relatórios. Tudo fica no banco e vai junto no [backup](#backup-e-restauração).

> Ainda não há login: qualquer pessoa com acesso ao sistema pode editar o cadastro.

Também dá para cadastrar os clientes por arquivo. A lista inicial vem de `config/clients.json`, um arquivo local que **não vai para o git**.
Sem ele, o sistema usa `config/clients.example.json` (clientes de demonstração).
Para cadastrar os clientes reais, copie o exemplo e edite:

```json
[
  { "slug": "planta-x", "name": "Planta X" },
  { "slug": "planta-y", "name": "Planta Y" }
]
```

O `slug` aparece nos endereços (`/analytics/planta-x`). Clientes novos entram no
banco na próxima vez que o servidor subir; os já existentes não são alterados (o que foi
editado no painel de clientes continua valendo).

### Dados locais (fora do git)

| Caminho | Conteúdo |
|---|---|
| `db/` | banco SQLite com o histórico importado (`sdai.sqlite`) e o da demonstração (`demo.sqlite`) |
| `config/clients.json` | clientes reais |
| `data/` | logs exportados do TSW e CSVs (só `data/etl.py` é versionado) |

| `backups/` | arquivos de backup gerados pela linha de comando |

> O repositório é público: esses caminhos (e qualquer `*.json.gz`) estão no `.gitignore` e **nunca** devem ser versionados.

---

## Backup e restauração

O backup é um arquivo **`.json.gz`** (JSON compactado) com os dados do **banco inteiro**
ou de **um cliente**. Ele serve para guardar uma cópia de segurança e para levar os
dados de um computador para outro.

### Pela tela

| Onde | Botão | Abrange |
|---|---|---|
| **Banco de dados** (cards de clientes) | **Backup do banco** | todos os clientes |
| **Banco de dados → cliente** | **Backup** | só aquele cliente |

No diálogo, escolha a direção e o que entra:

- **Baixar**: gera o arquivo a partir do que está no sistema e salva na pasta de downloads.
- **Restaurar**: envia um arquivo de backup para o sistema.
- Opções (caixas de seleção, pelo menos uma):
  - **Logs**: sites (painéis), histórico de importações e todos os eventos;
  - **Dispositivos** (*em breve*): cadastro de dispositivos. A seção já existe no arquivo, mas vai vazia e é ignorada na restauração até o cadastro existir.

### Como a restauração funciona

- **Nunca apaga nem sobrescreve.** O backup é **juntado** ao banco com a mesma regra de
  deduplicação dos logs: o que já existe é ignorado, o que falta é gravado, e eventos
  que estavam cortados no banco são completados.
- **Restaurar de novo não duplica nada.**
- **Tudo ou nada:** se algo der errado no meio, nada é gravado.
- **Clientes não se misturam:**
  - na tela de um cliente, o arquivo precisa conter dados **daquele** cliente (pode ser um backup do banco inteiro: só a parte dele é usada);
  - um painel que já pertence a outro cliente no banco bloqueia a restauração.
- Na restauração do banco inteiro, clientes que não existem no banco são cadastrados.

### Pela linha de comando

```bash
npm run db:backup                                             # banco inteiro → backups/sdai-banco-AAAA-MM-DD.json.gz
npm run db:backup -- --client demo                            # só um cliente → backups/sdai-demo-AAAA-MM-DD.json.gz
npm run db:backup -- --client demo D:/copias/demo.json.gz     # escolhendo o arquivo
npm run db:restore -- backups/sdai-banco-2026-11-28.json.gz   # restaura (junta) no banco
npm run db:restore -- --client demo arquivo.json.gz           # restaura só aquele cliente
```

Opções: `--sem-logs` e `--sem-dispositivos` desmarcam as seções.

> **Rotina sugerida:** gere um backup do banco inteiro depois de cada rodada de
> importação de logs e guarde-o fora do computador (nuvem da empresa ou disco externo).
> O arquivo contém dados de clientes: trate-o como confidencial.

---

## Problemas comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| *"npm.ps1 não pode ser carregado porque a execução de scripts foi desabilitada"* | política de execução do PowerShell bloqueia o `npm.ps1` | Use `npm.cmd run app` (ou `iniciar.cmd`). Para liberar de vez só no seu usuário: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` (decisão sua ou da TI da empresa) |
| A "Planta Demo" não aparece | o banco real não tem o exemplo, e o `config/clients.json` lista só os clientes reais | Use `npm run demo` |
| `Node X é antigo` ao rodar `npm run app` | Node anterior ao 22.13 | Instale o Node 22 LTS mais recente em https://nodejs.org |
| "Servidor do SDAI indisponível" no navegador | backend parado | Rode `npm run app` (ou `npm run server`) e recarregue a página |
| Dashboard abre em outra porta (5174, 5175…) | a 5173 está ocupada por outro Vite | Normal: use o endereço mostrado no terminal |
| `EADDRINUSE` na porta 3001 | outro backend já está rodando | Use o que está no ar, ou encerre-o. No Windows: `netstat -ano \| findstr :3001` e `taskkill /PID <pid> /T /F` |
| Banco "travado" (`database is locked`) | processo `node` órfão segurando o arquivo | Encerre os processos `node` antigos (Gerenciador de Tarefas) e suba de novo com `npm run app`, que encerra tudo junto ao sair |
| Nenhum cliente aparece | falta `config/clients.json` e o exemplo foi apagado | Crie `config/clients.json` (seção [Clientes](#clientes)) |
| Cliente sem dados | nenhum log importado | **Banco de dados → cliente → Subir novo log**, ou `npm run db:demo` para o exemplo |

---

## Funcionalidades

- **SDAI Analytics**: painel de cada cliente com alarmes, falhas de dispositivo, supervisão e falhas de sistema, filtros na URL, drill-down e comparação com o período anterior.
  - **Linha do tempo de semana até 1 minuto.** Clique numa barra para aproximar ou arraste para selecionar um trecho. "Afastar" volta um nível. O período aceita hora (ex.: 26/03 das 01:00 às 05:00).
  - **Filtro de dispositivo.** Com um dispositivo, o painel de análise mostra:
    - o calendário de todo o histórico (clique no dia para ver minuto a minuto);
    - o tempo entre ocorrências, que indica comportamento intermitente;
    - a maior rajada em 1 h;
    - quem "falha junto".
    Com vários dispositivos, eles aparecem lado a lado numa linha do tempo.
    O botão **Relatório do dispositivo** gera o relatório individual em A4 (resumo e diagnóstico, calendário, linha do tempo, estados, intervalos, quem falha junto, últimas ocorrências e observações), com os blocos que você escolher.
  - **Filtro por tipo de dispositivo** (DF detector de fumaça, AM acionador manual, DT detector térmico…), a partir do tipo informado pelo TSW, e o quadro **Tipos de dispositivo mais problemáticos** (ocorrências por dispositivo instalado de cada tipo).
  - **Baixar gráfico como imagem:** o botão **Imagem** de cada gráfico e quadro gera um PNG (tema claro, alta resolução) com título e legenda (cliente, período, filtros e data), pronto para colar no relatório.
  - **Excluir dispositivos da análise:** tira do recorte dispositivos ruidosos ou intermitentes e mostra todos os outros (filtro **Excluir**, ou "Excluir da análise" no painel do dispositivo e no ranking).
  - **Investigação de falhas** (aba).
    - Detecta episódios: cascata no laço (3+ dispositivos sem resposta em até 2 min), falha de placa, falha de terra e nó fora da rede.
    - Mostra quem deu sinal **antes** de cada episódio no mesmo nó (janela de 1 h a 72 h), com a linha do tempo do episódio.
    - Ranqueia os suspeitos que aparecem antes de mais episódios.
- **Relatórios**: resumo mês a mês de cada cliente (base do relatório gerencial).
  - **Resumo do mês** (clique no mês): dashboard simples com os 4 indicadores contra o mês anterior, eventos por dia, pontos que mais apareceram, nós e tipos de dispositivo; cada número abre o Analytics no recorte.
  - **Relatório personalizado em A4** (botão **Gerar relatório**, no Analytics e em Relatórios): você marca o que entra (cabeçalho com logo e contato do cliente, 4 indicadores, eventos ao longo do tempo, eventos por nó, quando ocorrem, top 10 de reincidência de alarme, de falha de dispositivo, de falha de sistema e de supervisão, tipos de dispositivo, resumo mensal e observações). O sistema diagrama os blocos em folhas A4 sem cortar nenhum e sem vãos, e a impressão / PDF sai sem o cabeçalho e o rodapé do navegador. Usa o mesmo recorte do Analytics (período, tipo, dispositivos excluídos…).
- **Banco de dados**: histórico armazenado por cliente → site (painel). Mostra integridade, prévia, todos os registros e o envio de log novo, que grava só o que é novo.
  - **Backup**: baixar e restaurar o banco inteiro ou de um cliente, escolhendo Logs e Dispositivos ([detalhes](#backup-e-restauração)).

**Guias:**
- [Como analisar os dados](docs/como-analisar.md): passo a passo para técnicos e analistas.
- [Guia de UX e data viz](docs/guia-ux.md): decisões de interface e visualização do projeto.

---

## Como funciona

### Clientes, sites e painéis

O cabeçalho do log identifica o painel (`PLANTA DEMO · TSWDEMO01`), e cada painel
pertence a um único cliente:

- **1º log de um cliente**: o site é cadastrado automaticamente a partir do cabeçalho.
- **Painel novo num cliente que já tem site** (ex.: uma segunda planta do mesmo cliente): o sistema pede confirmação antes de cadastrar.
- **Log de um painel de outro cliente**: bloqueado, nada é importado. Isso evita misturar o histórico de clientes.
- **Arquivo sem cabeçalho** (cortado à mão): vai direto para o site, se o cliente tiver um só; se tiver vários, o sistema pergunta qual.

### Deduplicação

Todo registro do log vai para o banco (inclusive os operacionais). A análise do
que aparece no dashboard é feita na leitura (`src/lib/classify.js`).

- **Identidade de um evento** = nº de sequência do TSW + data/hora + nó + descrição.
  - O nº sozinho não serve: o TSW recomeça a numeração a cada volume do histórico.
  - O conteúdo sozinho também não: há eventos legítimos idênticos no mesmo segundo
    (vários `TROUBLE GLOBAL ACKNOWLEDGE`), diferenciados só pelo nº.
- **Reimportar** o mesmo log ou um log que se sobrepõe ao anterior: os existentes são ignorados.
- **Evento cortado** no fim de um arquivo (sem a linha de tipo/estado) é completado quando o próximo log chegar; nunca é "rebaixado".
- **Renumeração** do TSW (mesmos eventos com outro nº) é detectada pelo conteúdo, e o arquivo é realinhado antes de comparar.
- **Integridade**: dentro de um volume o TSW numera em sequência, então todo buraco
  na sequência é um registro que nunca chegou. A importação e `db:check` mostram isso.

Tabelas:
- `clients`;
- `sites` (um por painel);
- `events` (um registro por evento, único por site, com o bloco original em `raw` para reprocessar no futuro);
- `imports` (histórico: arquivo, lidos, novos, existentes, avisos).

### Categorias

| Categoria | Critério |
|---|---|
| Alarme de incêndio | estado `FIRE ALARM` |
| Falha de dispositivo | `NO ANSWER`, `BAD ANSWER`, `HEAD MISSING`, `WRONG DEVICE` |
| Supervisão anormal | tipo `SUPERVISORY MONITOR` com estado `ABNORMAL` |
| Falha de sistema | demais estados de trouble (rede, terra, energia, circuito aberto, desabilitação, sujeira…) e CRASH/SHUTDOWN do TSW |
| Operacional | ON/OFF, acknowledge, reset, silenciar, pontos de utilidade e o pseudo-ponto agregado `SYSTEM PSEUDO STATUS` (oculto por padrão) |

### Formato do log

Cada evento é um bloco de 2–5 linhas (descrição, data + nó, tipo + estado). O
parser trata descrições quebradas em várias linhas, data sem nó, `NODE 0` sem
parênteses, detalhes livres (operador/licença/áudio), a linha de crash do SO e
cabeçalhos/`VOLUME:` repetidos no meio do arquivo. Data/hora são "relógio de
parede" (o log não tem fuso), então não há conversão.

---

## Referência

### Rotas

| Tela | Endereço |
|---|---|
| Cards de clientes de cada área | `/analytics`, `/relatorios`, `/banco` |
| Painel do cliente (filtros na URL: `?de=&hde=&ate=&hate=&dev=&excl=&tipo=&cat=&no=&site=&estado=&q=&op=1&escala=`) | `/analytics/demo` |
| Só detectores de fumaça e acionadores, sem um dispositivo ruidoso | `/analytics/demo?tipo=DF,AM&excl=4:M1-12-0` |
| Análise de um dispositivo num dia | `/analytics/demo?de=2026-03-26&ate=2026-03-26&dev=4:M1-12-0` |
| Investigação de falhas (`?de=&ate=&tipo=&ant=24h&no=&ep=`) | `/analytics/demo/investigacao` |
| Resumo mensal | `/relatorios/demo` |
| Relatório personalizado (filtros do Analytics + `?blocos=cab,kpi,tempo,…`) | `/relatorios/demo/gerar?de=2026-03-01&ate=2026-03-31` |
| Relatório de um dispositivo (`?dev=&de=&ate=&blocos=`) | `/relatorios/demo/dispositivo?dev=4:M1-12-0` |
| Resumo de um mês | `/relatorios/demo/mes/2026-02` |
| Banco do cliente (`?upload=1` abre o envio de log; `?backup=baixar` ou `?backup=restaurar` abre o backup) | `/banco/demo` |
| Backup do banco inteiro | `/banco?backup=baixar` |
| Todos os registros (paginado no servidor) | `/banco/demo/eventos` |
| Cadastro de clientes (`?editar=<cliente>` ou `?editar=novo` abre o formulário) | `/admin/clientes` |

### API

| Rota | O que faz |
|---|---|
| `GET /api/clients` | clientes com sites, totais, período e última importação |
| `GET /api/clients/:cliente` | idem + resumo de integridade |
| `GET /api/clients/:cliente/events?from=&to=` | todos os eventos (colunar), para o Analytics |
| `GET /api/clients/:cliente/events/page?page=&size=&q=&site=&order=` | página de registros com busca |
| `POST /api/clients` | cadastra cliente: `{ slug, name, contact: { name, email, phone } }` |
| `PUT /api/clients/:cliente` | edita nome e contato |
| `GET / PUT / DELETE /api/clients/:cliente/logo` | logo do cliente (PUT: corpo = imagem, `Content-Type` PNG/JPG/WEBP/SVG, até 1 MB) |
| `GET /api/clients/:cliente/imports` | histórico de importações |
| `POST /api/clients/:cliente/imports` | corpo = texto do log. Cabeçalhos: `X-File-Name`, `X-Site-Id`, `X-Create-Site: 1`. Conflitos respondem 409 com `code` (`other-client`, `unknown-panel`, `site-required`) |
| `GET /api/clients/:cliente/integrity` | volumes, buracos na sequência e conflitos por site |
| `GET /api/backup?logs=1&devices=1` | baixa o backup do banco inteiro (`.json.gz`) |
| `POST /api/backup?logs=1&devices=1` | corpo = arquivo de backup; junta ao banco. Erros com `code` (`invalid-backup`, `unsupported-version`, `other-client`, `no-section`) |
| `GET /api/clients/:cliente/backup?logs=1&devices=1` | backup de um cliente |
| `POST /api/clients/:cliente/backup?logs=1&devices=1` | restaura no cliente (o arquivo precisa ter dados dele) |

### Estrutura do código

```
server/
  app.js           API HTTP (node:http, sem framework) + arquivos de dist/
  index.js         sobe o servidor
  db.js            schema SQLite (clientes → sites → eventos), migrações, consultas, integridade
  clients.js       cadastro de clientes (nome, contato, logo)
  ingest.js        importação incremental (dedup, completar, renumeração, volumes, site pelo cabeçalho)
  backup.js        backup e restauração (banco inteiro ou cliente; seções logs e dispositivos)
  cli.js           db:import / db:check / db:stats / db:demo / db:backup / db:restore
src/
  App.jsx          layout (sidebar + topo) e rotas
  pages/           ClientsGrid, AnalyticsPage, InvestigationPage, ReportsPage, MonthSummaryPage, ReportBuilderPage,
                   DeviceReportPage, DatabasePage, DbEventsPage, AdminClientsPage
  components/      layout/ (Sidebar, Topbar), Dashboard e seus blocos, UploadDialog, ui/*
  components/report/ folhas A4 (ReportPaper: mede e pagina) e blocos do relatório impresso
  lib/
    parser.js      .txt do TSW -> eventos  ← usado pelo front e pelo backend
    classify.js    regra de negócio: estado/tipo -> categoria   ← edite aqui para mudar a classificação
    aggregate.js   filtros (com hora), KPIs, série temporal em escalas (semana → 1 min), mapa de calor, reincidência
    device.js      perfil de um dispositivo: calendário, intervalos, rajadas, quem falha junto
    deviceType.js  tipo do TSW → sigla (DF, AM, DT…) e comparação entre tipos
    filterText.js  recorte dos filtros por extenso (legendas e relatórios)
    exportImage.js card → PNG com título e legenda
    reportLayout.js diagramação do relatório em páginas A4
    monthly.js     resumo mês a mês
    investigate.js episódios (cascata/placa/terra/nó) e precursores/suspeitos
    router.js      roteador mínimo (History API); filterParams.js filtros ⇄ URL
    api.js         cliente da API (com cache por cliente)
  assets/brand/    logo IBSystems em SVG (vetorizada da imagem original) e ícone "iB"
config/            clients.example.json (versionado) e clients.json (local, clientes reais)
samples/           exemplo-tsw.txt: log fictício para testes, demonstração e documentação
scripts/           start.mjs (npm run app / npm run demo), gerar-exemplo.mjs, test-incremental.mjs, validate-log.mjs
docs/              como-analisar.md (guia de análise) e guia-ux.md (UX/data viz)
data/etl.py        mesma gramática em Python/pandas (uso offline / análise)
```

**Stack:** React 19, Vite, Tailwind 4, Recharts (carregado sob demanda) e lucide-react no
dashboard; Node puro (`node:http` + `node:sqlite`) no backend, sem dependências; Vitest nos testes.

---

## Desenvolvimento

### Testes

```bash
npm test                 # parser, classificação, agregações, ingestão no banco e API
npm run test:incremental # corta o log de exemplo em 10 partes (data/partes/) e alimenta um banco novo
npm run validate         # confere o parser contra um log (padrão: o de exemplo) e, se existir, o CSV do etl.py
npm run lint             # ESLint
npm run build            # compila o dashboard em dist/
```

Cenários de ingestão testados com o log de exemplo (5.361 eventos); `test:incremental` também aceita um log real (`-- data/log.txt`):
- 10 partes em ordem;
- fora de ordem e repetidas;
- downloads acumulados;
- janelas sobrepostas;
- cortes no meio de eventos;
- log renumerado;
- novo volume.

`samples/exemplo-tsw.txt` é gerado por `npm run sample:gen` (determinístico: sempre o mesmo arquivo).

### Contribuindo

O fluxo de branches (`main`, `develop`, `feat/*`…), o padrão de commits e o
checklist de pull request estão em **[CONTRIBUTING.md](CONTRIBUTING.md)**. Em resumo:

```bash
git switch develop && git pull
git switch -c feat/minha-funcionalidade
# ... commits no formato "feat(escopo): descrição"
npm run lint && npm test && npm run build
git push -u origin feat/minha-funcionalidade   # e abra o PR para a develop
```

## Licença

[MIT](LICENSE)
