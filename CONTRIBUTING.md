# Como contribuir

Este guia descreve o fluxo de trabalho do repositório: branches, commits,
pull requests e as verificações que todo PR precisa passar.

## Branches

```
main ─────●───────────────────────●────────────  versões publicadas (estável)
           \                     /
develop ────●───●───●───●───●───●──────────────  integração: o próximo release
             \     /     \     /
feature/...   ●───●       ●───●                  uma funcionalidade por branch
```

| Branch | Para quê | Sai de | Volta para |
|---|---|---|---|
| `main` | Código estável, pronto para uso. Cada merge é uma versão. | — | — |
| `develop` | Integração do que vai entrar no próximo release. | `main` | `main` (via release) |
| `feat/<assunto>` | Funcionalidade nova. | `develop` | `develop` |
| `fix/<assunto>` | Correção de algo que ainda não foi publicado. | `develop` | `develop` |
| `docs/<assunto>`, `chore/<assunto>`, `test/<assunto>` | Documentação, ferramentas, testes. | `develop` | `develop` |
| `release/<versão>` | Preparar uma versão (número, notas, ajustes finais). | `develop` | `main` **e** `develop` |
| `hotfix/<assunto>` | Correção urgente do que já está na `main`. | `main` | `main` **e** `develop` |

Regras:
- **Ninguém faz commit direto em `main` ou `develop`.** Tudo entra por pull request.
- Nomes de branch em minúsculas, com hífens e em português: `feat/backup-do-banco`, `fix/filtro-de-hora`.
- Uma branch por assunto. PRs pequenos são revisados mais rápido e com mais cuidado.
- Mantenha a branch atualizada com a `develop` antes de pedir revisão (`git pull --rebase origin develop` enquanto ninguém mais usa a branch).
- Depois do merge, apague a branch.

### Começando uma tarefa

```bash
git switch develop
git pull
git switch -c feat/minha-funcionalidade
```

### Publicando uma versão

1. `git switch -c release/0.2.0 develop`
2. Atualize `version` no `package.json` e as notas da versão.
3. PR `release/0.2.0` → `main`, com **merge commit**.
4. Crie a tag `v0.2.0` no commit de merge da `main`.
5. Traga a `main` de volta para a `develop` (PR `main` → `develop`).

## Commits

Use [Commits Convencionais](https://www.conventionalcommits.org/pt-br/), em português:

```
<tipo>(<escopo opcional>): <resumo no imperativo, minúsculo, sem ponto final>
```

| Tipo | Quando |
|---|---|
| `feat` | funcionalidade nova |
| `fix` | correção de bug |
| `docs` | só documentação |
| `test` | testes novos ou ajustes em testes |
| `refactor` | mudança de código sem mudar comportamento |
| `perf` | desempenho |
| `chore` | ferramentas, configuração, dependências |
| `ci` | integração contínua |

Exemplos: `feat(banco): adiciona backup e restauração por cliente`,
`fix(parser): aceita NODE 0 sem parênteses`, `docs: explica o fluxo de branches`.

- Um commit = uma mudança coerente, que passa nos testes sozinha.
- O corpo do commit (opcional) explica o **porquê**, não o quê.

## Pull requests

- **Destino:** `develop` (exceto `release/*` e `hotfix/*`, que vão para a `main`).
- **Título:** no mesmo formato dos commits.
- **Descrição:** preencha o modelo (o GitHub carrega `.github/pull_request_template.md` automaticamente).
- **Merge:** use **"Create a merge commit"**, para preservar o histórico de commits da branch.
- A integração contínua (`.github/workflows/ci.yml`) roda lint, testes e build em todo PR. PR com verificação falhando não entra.

### Antes de abrir o PR

```bash
npm run lint
npm test
npm run build
```

## Dados de clientes

O repositório é público. **Dados de clientes nunca entram no git**:

- `db/` (banco SQLite), `data/` (logs e CSVs), `config/clients.json` e `backups/` estão no `.gitignore`;
- testes, exemplos e documentação usam o log fictício `samples/exemplo-tsw.txt` (cliente "Planta Demo");
- testes que gravam em banco usam banco em memória (`:memory:`) ou um arquivo temporário via `SDAI_DB`, nunca `db/sdai.sqlite`.

Na dúvida, rode `git status` e confira cada arquivo antes do commit.

## Produto

- Funcionalidades existentes não são removidas: as telas já estão em uso.
- Visualizações seguem o [guia de UX](docs/guia-ux.md) (cores por categoria, acessibilidade, mobile).
