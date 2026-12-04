# API do WhatsApp (servidor local do PlacaCheco)

Contrato entre o servidor (`app/server.mjs`) e as telas (`app/public`). Mudanças depois da primeira versão
ficam registradas em "Mudanças", no fim.

## Regras gerais
- Mesmas proteções de hoje: cookie de sessão (401 sem senha), `Origin` obrigatório em POST.
- Erros: status 4xx/5xx com `{ "erro": "texto em português para mostrar" }`.
- 409 = WhatsApp não conectado. 502 = o WhatsApp recusou ou não respondeu; nada mudou.
- `jid` de conversa: pessoa (`...@s.whatsapp.net` ou `...@lid`) ou grupo (`...@g.us`).
- `ts` de mensagem e chat em **segundos**; `fixada_ts`, `silenciada_ate` e `visto_ts` como indicado.
- As rotas antigas continuam iguais; só ganharam campos novos.
- Pedidos (`/api/pedidos`) não mudaram.

## Formato da conversa (`GET /api/chats` devolve uma lista)
Ordem: fixadas primeiro, depois as mais recentes.
```json
{
  "jid": "...", "nome": "", "telefone": "+55...", "ultima_ts": 0, "ultima_txt": "", "ultima_cliente_ts": 0,
  "nao_lidas": 0, "arquivada": false,
  "grupo": false,
  "fixada": false, "fixada_ts": 0,
  "silenciada": false, "silenciada_ate": 0,
  "marcada_nao_lida": false,
  "ultima": { "id": "", "de_mim": 0, "status": null, "midia_tipo": null, "autor_nome": "" },
  "link_whatsapp": "whatsapp://send?phone=55..."
}
```
`silenciada_ate`: milissegundos; `-1` = sempre; `0` = não silenciada. `ultima` pode ser `null`.
`link_whatsapp` é `""` para grupos e para quem não tem telefone conhecido.

## Formato da mensagem (`GET /api/mensagens?jid=` devolve uma lista, da mais antiga à mais nova)
```json
{
  "id": "", "de_mim": 0, "ts": 0, "texto": "[Foto] legenda", "midia_tipo": "imagem",
  "autor": "", "autor_nome": "",
  "status": 3,
  "editada": false, "apagada": false, "encaminhada": false,
  "citada": { "id": "", "de_mim": 0, "autor_nome": "", "texto": "", "midia_tipo": null },
  "reacoes": [ { "emoji": "👍", "de_mim": false, "autor": "", "nome": "" } ],
  "arquivo": { "mime": "", "nome": "", "tamanho": 0, "segundos": 0, "largura": 0, "altura": 0, "voz": false, "onda": [0], "miniatura": "base64 jpeg" },
  "local": { "latitude": 0, "longitude": 0, "nome": "", "endereco": "", "ao_vivo": false },
  "contatos": [ { "nome": "", "telefones": ["+55..."] } ],
  "enquete": { "pergunta": "", "opcoes": [""], "multipla": false },
  "pendente": true
}
```
- `texto` mantém os prefixos: `[Foto]`, `[Vídeo]`, `[Documento]`, `[Áudio]`, `[Figurinha]`, `[Contato]`, `[Localização]`, `[Enquete]`. A tela tira o prefixo.
- `midia_tipo`: `imagem` | `video` | `audio` | `figurinha` | `documento` | `null`.
- `autor`/`autor_nome`: só em grupos, nas mensagens dos outros.
- `status` (só em `de_mim`): `0` falhou, `1` enviando (relógio), `2` enviada (✓), `3` entregue (✓✓), `4` lida (✓✓ azul), `5` áudio ouvido; `null` = desconhecido. Em grupos, 3/4 = ao menos uma pessoa.
- `apagada`: apagada para todos; `texto` vira `[Mensagem apagada]`, sem mídia. Apagadas "para mim" não vêm na lista.
- `editada`: mostrar "editada" (mensagens antigas podem ainda trazer ` (editada)` no texto).
- Campos `citada`, `arquivo`, `local`, `contatos`, `enquete` são `null` quando não se aplicam. `reacoes` é sempre lista.
- `arquivo.onda`: até 64 números de 0 a 100 (pode ser `[]`). `miniatura` pode ser `""`.
- `pendente`: ainda sendo gravada; traz só `id, de_mim, ts, texto, midia_tipo`.
- Enquete: só a pergunta e as opções. **Votos não são mostrados.**

## Mídia
`GET /api/midia?jid=&id=[&baixar=1]`: o arquivo; aceita `Range` (206). 404 sem arquivo ou apagada; 502 se não deu para baixar.

## Enviar
Todas POST. Resposta `{ "ok": true, "id": "..." }`.

| Rota | Corpo |
|---|---|
| `/api/enviar` | `{ jid, texto, citar? }` (`citar` = id da mensagem respondida) |
| `/api/enviar-midia?jid=&nome=&legenda=&citar=&voz=1&comoDocumento=1&segundos=&largura=&altura=&onda=&miniatura=` | corpo = bytes do arquivo; `Content-Type` = tipo do arquivo. Até 50 MB, legenda até 1024 |
| `/api/enviar-localizacao` | `{ jid, latitude, longitude, nome?, endereco? }` |
| `/api/enviar-contato` | `{ jid, nome, telefone }` |
| `/api/enviar-enquete` | `{ jid, pergunta, opcoes: [2 a 12], multipla? }` |

Como o arquivo sai:
- `image/jpeg|png|webp` = foto; `video/mp4` = vídeo; `audio/ogg|mpeg|mp4|aac|amr|webm` = áudio (webm é convertido); o resto = documento. `comoDocumento=1` força documento.
- **Nota de voz** (`voz=1`): grave com `MediaRecorder` em `audio/webm;codecs=opus` (ou `audio/ogg`) e mande os bytes com esse `Content-Type`. O servidor converte para OGG/Opus (sem recodificar) e calcula duração e onda. Outro formato com `voz=1` = 400. Legenda não vale para áudio.
- Vídeo: a tela pode mandar `largura`, `altura`, `segundos` e `miniatura` (JPEG pequeno em base64 URL-encoded, até 8000 caracteres), tirados de um `<video>` + `<canvas>`; o servidor não gera miniatura de vídeo.
- `onda`: opcional, números 0 a 100 separados por vírgula (até 64). **A tela deve mandar** (`AudioContext.decodeAudioData` da gravação): a estimativa do servidor pode sair reta.

## Ações numa mensagem (POST)
| Rota | Corpo | Observação |
|---|---|---|
| `/api/mensagem/reagir` | `{ jid, id, emoji }` | `emoji: ""` tira a reação |
| `/api/mensagem/encaminhar` | `{ jid, id, para: [jid] }` | de 1 a 5 destinos. Resposta `{ ok, enviadas: [jid], falhas: [jid] }` |
| `/api/mensagem/editar` | `{ jid, id, texto }` | só texto meu, até 15 minutos depois |
| `/api/mensagem/apagar` | `{ jid, id, para: "todos" \| "mim" }` | `todos` só nas minhas; `mim` funciona sem conexão. Resposta `{ ok, sincronizado }` |

## Conversa
| Rota | Corpo / resposta |
|---|---|
| `POST /api/lida` | `{ jid }`: zera não lidas e envia a confirmação de leitura (respeita a privacidade da conta) |
| `POST /api/arquivar` | `{ jids, arquivada }` (como hoje; com até 20 conversas também arquiva no celular) |
| `POST /api/chat/fixar` | `{ jid, fixada }` → `{ ok, sincronizado }` (máximo 3 fixadas) |
| `POST /api/chat/silenciar` | `{ jid, horas }`: `8`, `168`, `-1` (sempre) ou `0` (voltar o som) → `{ ok, sincronizado }` |
| `POST /api/chat/nao-lida` | `{ jid, naoLida }` → `{ ok, sincronizado }` |
| `POST /api/conversa/iniciar` | `{ telefone }` → `{ jid, chat }` (chat pode ainda não estar na lista); 404 com `erro` |
| `GET /api/whatsapp/resolver?telefone=` | como hoje |
| `POST /api/historico` | como hoje |
| `GET /api/grupo?jid=` | `{ jid, nome, descricao, participantes: [{ jid, nome, telefone, admin }] }` |
| `GET /api/foto?jid=` | imagem da foto de perfil (cache neste PC); 404 = sem foto (mostrar iniciais) |
| `GET /api/busca?q=&jid=&antes=` | `[{ jid, nome, id, de_mim, ts, texto }]`, mais novas primeiro, até 100. `q` com 2+ letras; ignora acentos e maiúsculas; `antes` = `ts` para paginar |

`sincronizado: false` = vale neste computador, mas não consegui mudar no celular.

## Digitando / online
- `POST /api/presenca` `{ online: true|false }`: avisar quando a janela de conversa ganha/perde o foco. `online` vale 60 s; repetir enquanto estiver em foco. Enquanto online, o celular pode deixar de notificar.
- `POST /api/presenca/assinar` `{ jid }`: pedir ao abrir a conversa (só chega presença de quem foi assinado, e com `online: true`).
- `POST /api/presenca/digitando` `{ jid, estado: "digitando" | "gravando" | "parou" }`.

## Chamadas
Não há chamada de voz/vídeo aqui.
- `POST /api/chamada/recusar` `{ id }` (id do evento `chamada`).
- Para ligar: usar `chat.link_whatsapp` num `<a href="..." target="_blank">`. O programa abre o WhatsApp oficial do PC (só aceita exatamente `whatsapp://send?phone=DIGITOS`).

## Eventos (SSE, `GET /api/eventos`)
Os atuais continuam (`sessao`, `whatsapp`, `dados`, `mensagens {jids}`, `placas`, `placa-auto`, `pedidos`). `jids` vazio = recarregar tudo. Novos:

| Evento | Dados |
|---|---|
| `status` | `{ jid, id, status }` (vem junto de um `mensagens`) |
| `nova` | `{ jid, id, nome, autor_nome, texto, silenciada }`: mensagem recebida agora, para som/aviso |
| `presenca` | `{ jid, autor, nome, estado: "digitando"\|"gravando"\|"online"\|"offline", visto_ts }` (`visto_ts` em segundos, 0 = não informado) |
| `chamada` | `{ id, jid, nome, telefone, video, grupo, estado: "tocando"\|"atendida"\|"recusada"\|"perdida"\|"encerrada" }` |
| `foto` | `{ jid }`: a foto mudou; recarregar a imagem |

Reações, edições e apagamentos chegam como `mensagens`.

## Gravação de áudio na tela
A CSP libera `media-src 'self' blob:` para ouvir a gravação antes de enviar.

## Atividades
Ações novas no registro: `mensagem_editada`, `mensagem_apagada` (categoria `conversas`).

## Mudanças
1. Retirada a frase que proibia ligar pedido a grupo (a validação de pedidos não mudou).
2. Esclarecido quais tipos de áudio saem como áudio; WAV, FLAC etc. saem como documento.
3. Pedido que a tela mande `onda` na nota de voz.
