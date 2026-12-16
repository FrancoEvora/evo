# Consulta Autodesk no Manny

O Manny separa a importação local da consulta às propriedades publicadas no Autodesk Platform Services (APS). A integração usa OAuth de servidor, Object Storage Service (OSS) e Model Derivative em SVF2. A consulta serve para conferir elementos, camadas e valores de um DWG ou de um ZIP com referências. Preserva a planta, os quantitativos, os trechos, as medições e os custos. Arquivos RVT ficam somente como anexos.

## Configuração na Vercel

1. Crie um aplicativo de servidor no [portal da Autodesk](https://aps.autodesk.com/myapps/). Habilite o acesso a OSS e Model Derivative. Confira [plano, cotas e cobrança](https://aps.autodesk.com/pricing) antes de autorizar traduções.
2. Defina as variáveis abaixo no ambiente desejado e faça nova implantação. Mantenha as variáveis `APS_*` exclusivamente no servidor, sem prefixo `VITE_`. Mantenha os segredos fora do código, da interface e das mensagens.
3. Confira se o redirecionamento para `index.html` preserva `/api/aps`. Use uma implantação na Vercel ou `vercel dev`. O servidor Vite isolado não executa funções em `api/`.
4. Na área Autodesk, confira o estado da configuração e execute o teste de autenticação. Um teste positivo comprova que a Autodesk emitiu o token. O teste não cria armazenamento, não verifica permissões de gravação ou saldo, não acessa desenhos e não inicia tradução.
5. Para desativar a integração, remova a lista de operadores e faça nova implantação. Tarefas já iniciadas podem prosseguir.

| Variável | Valor esperado |
| --- | --- |
| `APS_CLIENT_ID` | Identificador do aplicativo Autodesk |
| `APS_CLIENT_SECRET` | Segredo do aplicativo Autodesk |
| `APS_ALLOWED_USER_IDS` | UUIDs dos operadores em Supabase Authentication, separados por vírgula |
| `VITE_SUPABASE_URL` | URL HTTPS do projeto Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Chave pública do Supabase com as políticas de acesso do usuário |

## Uso e privacidade

- Selecione um original salvo em uma obra privada. A função valida a sessão no Supabase, a autorização do operador, a propriedade da obra e a entrada de arquivo em `data.files`. Não usa chave de serviço. O navegador não informa caminhos de armazenamento, URNs ou destinos de envio. Uma cópia de gestão restaurada sem o original exige novo envio ao projeto de destino.
- Use DWG de até 50 MiB ou ZIP de até 10 MiB. O Manny armazena DWGs acima de 10 MiB em até nove partes de 6 MiB, a última possivelmente menor. O servidor valida a conta, a obra, o identificador do arquivo, o índice e o intervalo de cada parte, recompõe o original e confere seu tamanho, cabeçalho e SHA-256 antes de transferi-lo. Partes ausentes, trocadas ou alteradas bloqueiam o envio.
- Para ZIP, preserve as pastas relativas, use nomes em UTF-8 e selecione o DWG principal. O Manny verifica o diretório central, sem extrair arquivos. Aceita ZIP simples, sem senha, armazenado ou Deflate, até 2.000 entradas e 256 MiB declarados descompactados. A listagem não certifica o conteúdo nem a presença de todas as referências.
- Consultar a situação ou as propriedades não transmite o desenho. Consultas à Autodesk podem consumir cotas da conta. **Somente o início confirmado** baixa o original do Supabase e envia uma cópia à Autodesk. A função usa URL assinada do S3 e finaliza a transferência no OSS. Os originais ficam nos EUA, com política `transient` de 24 horas. Os derivados podem permanecer por mais tempo. O Manny não solicita sua exclusão.
- Antes de iniciar, a função verifica o manifesto da mesma origem, conta, obra, assinatura e desenho principal. Reutiliza o processamento existente, usa `x-ads-force: false` e agrupa cliques simultâneos na mesma instância. Não existe bloqueio distribuído. Se a conexão for interrompida, consulte a situação antes de reenviar. Uma nova revisão ou um novo DWG principal cria outra chave de processamento e pode gerar cobrança.

## Conferência das propriedades

1. Após o processamento, clique em **Ver propriedades**. O Manny prioriza a vista Model, depois uma vista 3D ou a primeira disponível. É possível filtrar as vistas por nome e alternar a seleção. Os totais incluem agrupamentos.
2. Pesquise pelo nome do objeto, camada, nome ou valor de uma propriedade, ou informe `#42` para o ID exato 42. Nas vistas de até 20 MiB de propriedades, o servidor percorre todos os registros da vista a cada consulta. A busca de texto ignora acentos e maiúsculas. O navegador recebe 25 registros por página, com até 48 propriedades escalares de até 200 caracteres por objeto. Há aviso quando campos são omitidos ou abreviados.
3. Se a vista exceder esse limite, a função usa a árvore de objetos para solicitar apenas os IDs da página. Nessa modalidade, a Autodesk recebe o início do nome pesquisado ou o ID exato. Se a árvore também for grande demais, a pesquisa direcionada continua disponível. O Manny não força downloads sem limite.
4. Abra uma linha para conferir propriedades. Uma correspondência com eixo, lote ou referência exige o mesmo arquivo e SHA-256, na revisão ativa, vista do modelo e um handle hexadecimal explícito e único nos dois lados. A camada, se fornecida, deve coincidir. A comparação é informativa e não grava vínculos. É desativada para ZIP, vistas grandes sem verificação global de unicidade, referências externas identificadas, IDs de blocos aninhados e casos ambíguos. O ID numérico da tradução, o identificador externo, o nome e a posição nunca substituem o handle.
5. Se houver ressalvas no manifesto, confira as referências, a revisão e o desenho original. A tradução pode omitir objetos do Civil 3D e não comprova a exatidão dos quantitativos.

## Contrato HTTP

Use `POST /api/aps`, `Authorization: Bearer <token de sessão Supabase>` e `Content-Type: application/json`. As respostas não são armazenadas em cache.

### Configuração e teste

Envie somente `{"action":"status"}` para conferir configuração e autorização, sem contato com a Autodesk, ou `{"action":"test"}` para solicitar um token OAuth de leitura. Cada ação valida a sessão do Supabase.

| Estado | Retorno |
| --- | --- |
| Variáveis APS ausentes | `status: disabled`, `configured: false`, `missing` com os nomes ausentes |
| Configuração presente e conta autorizada | `status: ready`, `configured: true` |
| Teste OAuth bem-sucedido | `status: connected`, `configured: true` |
| Falha | HTTP 401 para sessão inválida, 403 para conta sem autorização, 502 para falha de conexão ou credenciais APS |

### Consulta do arquivo

Inclua `projectId` e `fileId` em cada ação do arquivo. A interface também envia `sourceHash` para detectar troca de revisão. No ZIP, use `rootFilename` ou o nome já registrado em `nativeSource.rootFilename`. Omita esse campo em DWG avulso.

```json
{
  "action": "start",
  "projectId": "<UUID do projeto>",
  "fileId": "<UUID do arquivo>",
  "rootFilename": "Projeto/Base.dwg",
  "confirmed": true
}
```

- `status` verifica o estado de processamento desse arquivo.
- `start` exige `confirmed: true`.
- `properties` aceita `viewId` da lista da tradução, `search` de até 100 caracteres, `page` a partir de 1 e `targeted` para continuar uma consulta direcionada. A função consulta os metadados do arquivo a cada pedido e valida a vista antes de montar a URL.

As respostas incluem `status` entre `disabled`, `not-started`, `pending`, `success` e `failed`. Podem incluir `progress` e `message`. Ao consultar propriedades com sucesso, são devolvidos `sourceHash`, `views`, `viewId`, `view`, `total`, `page`, `search`, `objects` e, quando aplicável, `targeted` ou `needsSearch`. Se houver indexação pendente, repita a consulta da mesma vista, página e filtro. Erros HTTP retornam `error` sem credenciais, URLs assinadas ou diagnósticos brutos dos serviços.

## Verificação

Execute `node --test tests/aps.test.js`. Os testes usam respostas simuladas, incluindo autorização, teste OAuth, integridade do DWG em partes até 50 MiB, upload simulado, ZIP, paginação, busca, vistas grandes, duplicidades e avisos. Para homologar a tradução em ambiente real, use um projeto de teste autorizado, um desenho sem dados confidenciais e confira previamente a cobrança da conta. Compare os resultados com os valores e referências esperados no CAD.

### Documentação oficial

- [Funções da Vercel com Vite](https://vercel.com/docs/frameworks/frontend/vite)
- [Verificação de sessão do Supabase](https://supabase.com/docs/guides/auth/jwts) e [acesso a arquivos privados](https://supabase.com/docs/guides/storage/serving/downloads)
- [Autenticação da Autodesk](https://aps.autodesk.com/en/docs/oauth/v2/reference/http/gettoken-POST), [retenção dos originais](https://aps.autodesk.com/en/docs/data/v2/reference/http/buckets-POST/) e [envio com URL assinada](https://aps.autodesk.com/en/docs/data/v2/reference/http/buckets-%3AbucketKey-objects-%3AobjectKey-signeds3upload-GET/)
- [Criação da tradução](https://aps.autodesk.com/en/docs/model-derivative/v2/reference/http/job-POST/), [manifesto](https://aps.autodesk.com/en/docs/model-derivative/v2/reference/http/urn-manifest-GET/) e [vistas](https://aps.autodesk.com/en/docs/model-derivative/v2/reference/http/urn-metadata-GET/)
- [Propriedades](https://aps.autodesk.com/en/docs/model-derivative/v2/reference/http/metadata/urn-metadata-guid-properties-GET), [árvore de objetos](https://aps.autodesk.com/en/docs/model-derivative/v2/reference/http/urn-metadata-guid-GET/) e [consultas paginadas](https://aps.autodesk.com/en/docs/model-derivative/v2/reference/http/urn-metadata-guid-properties-query-POST/)
