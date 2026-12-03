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
Claude Code ──hook──> curl ──> 127.0.0.1:47821 ──> app Electron ──> pílula
```

O Claude Code chama um hook a cada evento (`PreToolUse`, `Stop`, `Notification`...). O hook é um `curl` que
entrega o JSON do evento ao app, que só escuta em `127.0.0.1`. Nada sai da sua máquina.

**O que o app lê:** o JSON dos hooks, `git status` na pasta da sessão e o final do arquivo de transcript
(só o campo `usage`, para o contexto). **O que ele não faz:** rede, escrita de arquivos, ler o conteúdo
das conversas.

## Instalar

```bash
cd dynamic-island-desktop
npm install
npm test            # 12 testes: estado, instalador dos hooks, leitura de contexto
npm run hooks:install
npm start
```

`hooks:install` edita `~/.claude/settings.json` (ou `$CLAUDE_CONFIG_DIR/settings.json`): faz um backup
`settings.json.island-backup-<hora>`, acrescenta os hooks sem tocar nos seus, e se recusa a mexer num
arquivo com JSON inválido. Reinicie as sessões do Claude Code já abertas para elas carregarem os hooks.

```bash
npm run hooks:status      # confere se está instalado
npm run hooks:uninstall   # remove só as entradas da ilha
```

Para sair, use o ícone na bandeja (barra de menus). Lá também dá para ligar "abrir ao iniciar o computador".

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
- Testado em Linux (Electron sob display virtual). Posição sobre o notch do macOS, bandeja, notificações e
  abrir no login precisam de confirmação em um Mac. O hook usa `curl` e `|| true` (shell POSIX); no
  Windows só funciona se o Claude Code rodar hooks via Git Bash.
- Qualquer processo local pode enviar eventos falsos à porta. O pior efeito é a pílula mostrar um estado errado.
