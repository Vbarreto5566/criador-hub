# Claude Dynamic Island (desktop)

Uma pílula preta, estilo Dynamic Island, flutuando no topo da tela, fora do Claude. Ela mostra o que as
suas sessões **locais** do Claude Code estão fazendo:

| Estado | O que aparece |
| --- | --- |
| Trabalhando | spinner azul, nome da ferramenta atual (`Bash`, `create_branch +1`), tempo do turno, equalizador |
| Aguardando você | fundo âmbar pulsando + halo, "Aguardando você · 12s" (acalma após 20 s) |
| Aprovação necessária | vermelho pulsando, até você responder ao pedido de permissão |
| Pronto | check verde; encolhe para só o ícone depois de 6 s |

Passe o mouse para expandir: pasta, branch (e arquivos alterados), medidor de contexto, agentes rodando e
outras sessões. Quando uma espera começa, sai também uma notificação do sistema.

## Como funciona

```
Claude Code ──hook──> node relay.js ──> 127.0.0.1:47821 ──> app Electron ──> pílula
```

O Claude Code chama um hook a cada evento (`PreToolUse`, `Stop`, `Notification`...). O hook é um pequeno
script Node (`scripts/relay.js`) que entrega o JSON do evento ao app, que só escuta em `127.0.0.1`. É Node, e
não `curl` com redirecionamento, de propósito: o mesmo comando roda em cmd, PowerShell e Git Bash. Nada sai
da sua máquina.

**O que o app lê:** o JSON dos hooks, `git status` na pasta da sessão e o final do arquivo de transcript
(só o campo `usage`, para o contexto). **O que ele não faz:** rede, escrita de arquivos, ler o conteúdo
das conversas.

## Instalar no Windows

Pré-requisitos: [Node.js](https://nodejs.org) 20 ou mais novo (precisa estar no `PATH`, porque os hooks
chamam `node`) e o Git (para branch e arquivos alterados). No PowerShell, dentro da pasta do projeto:

```powershell
cd dynamic-island-desktop
npm install
npm test
npm run hooks:install
npm start
```

`hooks:install` edita `%USERPROFILE%\.claude\settings.json` (ou `%CLAUDE_CONFIG_DIR%\settings.json`): faz um
backup `settings.json.island-backup-<hora>`, acrescenta os hooks sem tocar nos seus, troca as entradas da
primeira versão (`curl`) se existirem e se recusa a mexer num arquivo com JSON inválido. **Abra sessões novas
do Claude Code** depois de instalar: as já abertas não recarregam os hooks.

```powershell
npm run hooks:status      # confere se está instalado
npm run hooks:uninstall   # remove só as entradas da ilha
```

A ilha fica no centro do topo do monitor principal. Para sair, clique com o botão direito no ícone claro da
bandeja do sistema (perto do relógio; pode estar em "mostrar ícones ocultos"). Lá também dá para ligar
"Abrir ao iniciar o computador".

macOS e Linux: os mesmos comandos servem (`npm start` abre a ilha no topo). Veja as limitações.

## Configuração (variáveis de ambiente)

| Variável | Padrão | Para quê |
| --- | --- | --- |
| `CLAUDE_ISLAND_PORT` | `47821` | porta local (rode `hooks:install` de novo se mudar) |
| `CLAUDE_ISLAND_TOP` | `6` | distância do topo em px; `0` encosta no topo/notch |
| `CLAUDE_ISLAND_CONTEXT_WINDOW` | `200000` | tamanho da janela de contexto usado na barra |

## Limitações conhecidas

- Só vê sessões do Claude Code rodando **neste computador**; sessões na nuvem não disparam os hooks locais.
- A barra de contexto é uma estimativa: o tamanho da janela vem da variável acima, não do modelo.
- Uma ferramenta que falha pode continuar aparecendo até a próxima ferramenta ou o fim do turno.
- Desenvolvido e testado em Linux (Electron sob display virtual) e com testes unitários. O que é específico
  do Windows ainda **não foi rodado no Windows**: janela transparente sem moldura sempre no topo, cliques
  atravessando a área vazia, ícone da bandeja, notificações (usam o AppUserModelId
  `com.claude.dynamic-island`) e "abrir ao iniciar". Se algo falhar, mande a descrição ou um print.
- Janelas sempre no topo não aparecem sobre jogos e vídeos em **tela cheia exclusiva**; sobre tela cheia
  normal (borderless) aparecem.
- Se o Claude Code no Windows não tiver `node` no `PATH` do hook, nenhum evento chega e a ilha fica parada.
  Teste com `node -v` no mesmo terminal em que abre o Claude Code.
- Qualquer processo local pode enviar eventos falsos à porta. O pior efeito é a pílula mostrar um estado errado.
