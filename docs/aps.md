# Consulta opcional à Autodesk pelo Manny

A rota `POST /api/aps` usa o Model Derivative para solicitar uma tradução SVF2 e revisar uma amostra de propriedades de um DWG ou de um ZIP com referências externas. A importação local de geometria funciona separadamente. A consulta não escreve em trechos, medições, custos nem na planta. A tradução pode omitir objetos específicos do Civil 3D e referências ausentes.

## Configuração na Vercel

1. Configure um aplicativo de servidor no [portal da Autodesk](https://aps.autodesk.com/myapps/). Habilite o acesso do aplicativo aos serviços de armazenamento OSS e Model Derivative. Confira o [plano e a cobrança](https://aps.autodesk.com/pricing) antes de iniciar uma tradução.
2. Defina as variáveis abaixo no ambiente do projeto Manny e publique uma nova implantação. Mantenha as variáveis `APS_*` exclusivamente no servidor, sem prefixo `VITE_`. Não salve credenciais no repositório nem na interface.
3. Confira se a rota da função está excluída do redirecionamento da aplicação para `index.html`. Use o runtime de funções da Vercel em uma prévia ou com `vercel dev`. O servidor Vite isolado não executa funções em `api/`.

| Variável | Conteúdo |
| --- | --- |
| `APS_CLIENT_ID` | Identificador do aplicativo Autodesk |
| `APS_CLIENT_SECRET` | Segredo do aplicativo Autodesk |
| `APS_ALLOWED_USER_IDS` | UUIDs dos operadores autorizados em Supabase Authentication, separados por vírgula. A lista evita consumo de créditos por qualquer conta recém-criada |
| `VITE_SUPABASE_URL` | URL HTTPS do projeto existente |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Chave pública do Supabase, com as políticas de acesso do usuário |

Se faltar alguma das três variáveis APS, a função devolve `disabled`, sem acessar a Autodesk. Para suspender novas consultas, remova a lista de operadores e faça uma nova implantação. Isso não cancela tarefas já iniciadas.

## Operação e privacidade

- O arquivo deve estar em um projeto real e privado. A função valida o token da sessão com o Supabase, a conta autorizada, a propriedade do projeto e a entrada em `data.files`. Somente um caminho do próprio usuário e projeto no bucket privado `manny-files` é elegível. Uma cópia de gestão restaurada sem o original exige novo envio do arquivo ao projeto de destino.
- Use DWG ou ZIP de até 10 MB. Para combinar referências no ZIP, preserve as pastas relativas, use nomes em UTF-8 e selecione o DWG principal. O Manny lê o diretório central, sem extrair arquivos. Aceita ZIP simples, sem senha, armazenado ou Deflate, até 2.000 entradas e 256 MB declarados descompactados. A validação da listagem não certifica o conteúdo nem a presença de todas as referências.
- Consultar a situação ou as propriedades não envia o arquivo. As consultas podem consumir a cota da conta. Somente o início confirmado da tradução baixa o original do Supabase, compara o tamanho e o SHA-256 e envia uma cópia para a Autodesk. O envio usa o OSS na região dos EUA com política `transient` de 24 horas para o original. Essa política não garante a eliminação dos derivados. O Manny não solicita a exclusão desses derivados.
- Antes de iniciar, a função verifica o manifesto da mesma origem, conta, projeto, assinatura e desenho principal. A função reutiliza o processamento existente, usa `x-ads-force: false` e agrupa cliques simultâneos dentro da mesma instância. Não existe bloqueio distribuído. Em caso de conexão interrompida, consulte o andamento antes de reenviar. Uma nova revisão ou outro DWG principal cria nova chave de processamento e pode gerar cobrança.
- A visualização das propriedades prioriza a vista Model, depois uma vista 3D ou a primeira disponível. O total representa os registros dessa vista, inclusive agrupamentos. A amostra inclui até 20 objetos, com até oito propriedades escalares por objeto. O identificador de objeto é específico da tradução. A consulta à vista limita a resposta a 20 MB. O resultado requer conferência técnica e não constitui levantamento de quantitativos.

## Contrato HTTP

Envie `Authorization: Bearer <token de sessão Supabase>` e `Content-Type: application/json`. Use as chaves indicadas no exemplo. Para consulta, altere `action` para `status` ou `properties` e omita `confirmed`. Em DWG avulso, omita `rootFilename`. No ZIP, a função usa o caminho fornecido ou o valor salvo em `nativeSource.rootFilename`.

```json
{
  "action": "start",
  "projectId": "<UUID do projeto>",
  "fileId": "<UUID do arquivo>",
  "rootFilename": "Projeto/Base.dwg",
  "confirmed": true
}
```

A resposta contém `status` entre `disabled`, `not-started`, `pending`, `success` e `failed`. Pode incluir `progress` e `message`. Ao consultar propriedades com sucesso, também traz `view`, `total`, `sample` e `truncated`. Erros HTTP retornam `error` sem credenciais ou mensagens brutas dos serviços.

## Verificação

Execute `node --test tests/aps.test.js` para testar as respostas simuladas, incluindo isolamento entre contas, integridade do arquivo, criação do bucket, upload, pacote com referências, reenvio e amostragem de propriedades. O teste não utiliza cotas Autodesk. Para homologação com credenciais, use um projeto de teste, um desenho sem dados confidenciais e confira a cobrança da conta, a vista selecionada, os valores e as referências esperadas.

### Documentação oficial

- [Funções da Vercel com Vite](https://vercel.com/docs/frameworks/frontend/vite)
- [Verificação de sessão do Supabase](https://supabase.com/docs/guides/auth/jwts) e [acesso a arquivos privados](https://supabase.com/docs/guides/storage/serving/downloads)
- [Autenticação da Autodesk](https://aps.autodesk.com/en/docs/oauth/v2/reference/http/gettoken-POST), [retenção dos originais](https://aps.autodesk.com/en/docs/data/v2/developers_guide/basics) e [envio com URL assinada](https://aps.autodesk.com/en/docs/data/v2/reference/http/buckets-%3AbucketKey-objects-%3AobjectKey-signeds3upload-GET/)
- [Criação da tradução](https://aps.autodesk.com/en/docs/model-derivative/v2/reference/http/job-POST/), [manifesto](https://aps.autodesk.com/en/docs/model-derivative/v2/reference/http/urn-manifest-GET/), [vistas](https://aps.autodesk.com/en/docs/model-derivative/v2/reference/http/urn-metadata-GET/) e [propriedades](https://aps.autodesk.com/en/docs/model-derivative/v2/reference/http/metadata/urn-metadata-guid-properties-GET)
