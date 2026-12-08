# Manny Obras — Évora Urbanismo

Versão 1.4 para gestão de obras por trecho, com planta humanizada interativa, execução, recursos e custos.

## Funcionalidades

- Planta SVG humanizada de demonstração, seleção de trechos e lotes, zoom, arraste e visualização técnica.
- Desenho e ajuste manual; geração automática de trechos a partir de vias importadas em LandXML/DXF.
- Recebimento de fontes Autodesk em DWG/RVT, preservação do original, hash e revisão de recebimento. Leitura nativa ainda não conectada.
- Cadastro de trechos, responsáveis, prazos e impedimentos.
- Diário com execução informada, aprovação/rejeição e histórico.
- Materiais, mão de obra, equipamentos, serviços, custos indiretos e reservas por trecho.
- Recursos planejados, utilizados e estoque reservado; saldo a comprar.
- Despesas incorridas, pagamentos e saldo a pagar sem duplicação de custo.
- Orçamento atual, custo incorrido, estimativa para concluir e previsão final.
- Filtros por rua e trecho; relatório CSV e cópia/restauração JSON.
- Login por e-mail/senha, projetos privados em Supabase e arquivos privados de até 10 MB.
- Layout responsivo e manifesto para adição à tela inicial.

## Dados e estimativas

A demonstração `Jardins de Évora` contém dados e planta fictícios e fica apenas no navegador. Projetos reais começam vazios, vinculados à conta autenticada. Nenhum arquivo real de obra foi importado.

Orçamento atual = soma de quantidade planejada × preço unitário.
Custo para concluir = soma de max(0, quantidade planejada − utilizada) × preço unitário.
Previsão final = despesas incorridas + custo para concluir.
O estoque não reduz o custo de execução restante; ele reduz a necessidade de compra. Atualizar consumo e despesas é necessário para uma previsão coerente. Não há previsão de fluxo de caixa nesta versão. Preços são informados pelo usuário; não há pesquisa automática de mercado.

O avanço global é ponderado pelo orçamento atual; unidades físicas de serviços diferentes nunca são somadas. Só medições aprovadas alteram o avanço. Registros acima da quantidade prevista são rejeitados.

## Importação de projetos (v1.3)

**LandXML (.xml / .landxml)** é a base técnica principal; **DXF ASCII (.dxf)** é alternativa para eixos em linhas e complemento gráfico. O DWG/RVT pode ser guardado como original, sem leitura direta nesta versão. Não é necessário conectar a conta Autodesk para importar LandXML/DXF.

Na tela **Projetos e arquivos → Importar LandXML ou DXF**, escolha o arquivo e confira a prévia:

- LandXML: selecione alinhamentos e parcelas/lotes. Leitura de linhas, arcos circulares e espirais clotóides consistentes; referências COGO resolvidas; Norte/Este convertidos para X/Y; unidades convertidas para metros. Equações de estaqueamento são preservadas como metadados, mas os intervalos usam distância desde o início do eixo.
- DXF: confirme a unidade e classifique cada camada como eixo viário, lote fechado, desenho de referência ou ignorada. Todas começam como referência. Suporta LINE, LWPOLYLINE e POLYLINE simples com bulges, ARC, CIRCLE e blocos internos com escala uniforme, rotação e translação. Polilinhas 3D são projetadas em XY com aviso.
- Confira os avisos e a escala antes de importar. Os exemplos em **Como exportar do Civil 3D** são sintéticos, disponíveis para testar a prévia sem conta. A gravação exige um projeto real autenticado.
- Após importar vias, abre-se a prévia de geração dos trechos. Pode selecionar candidatos, definir comprimento máximo e depois ajustar os traçados manualmente.

O original importado é salvo em armazenamento privado (até **10 MB**) com SHA-256 e referência de origem nos elementos e trechos. Importações adicionais usam o mesmo referencial: é preciso confirmar a mesma origem/projeção, sem reprojeção automática. Geometrias exatamente repetidas são ignoradas. Outra revisão de um arquivo com o mesmo nome é bloqueada no mesmo projeto; use um novo projeto até ser implementada a conciliação de revisões.

### Limites explícitos

- Curvas são discretizadas para a tela e para localizar cruzamentos. Tolerância de corda de 1 cm antes de transformações de blocos; clotóides exigem fechamento a até 2 cm. Distâncias acumuladas retêm comprimento de linha/arco ou comprimento parametrizado da clotóide; encontros interpolados na geometria de tela são aproximações.
- Cruzamentos são avaliados em planta (XY), sem deduzir encontros em nível. Confira viadutos/passagens e ajustes necessários. Não há conexão automática de lacunas.
- Não há extração de superfícies, volumes, redes, perfis ou preços nesta versão. Esses elementos do LandXML são informados nos avisos. Espirais de outros tipos, alinhamentos descontínuos/inconsistentes e parcelas abertas são excluídos inteiros com aviso.
- Textos, hachuras, splines, malhas, proxies, Xrefs ausentes, matrizes de blocos e blocos com escala não uniforme/espelhamento não são representados no DXF; avisos mostram o que foi omitido. DXF binário é rejeitado.
- Limites: 50.000 vértices por leitura, 5.000 por geometria, 3.000 vias/lotes, 5.000 referências; a geração admite até 100.000 segmentos na rede e 1.000 trechos. A leitura usa um worker com limite de 15 segundos.
- Quantidades de serviço e composições de custo devem ser conferidas separadamente. Comprimento do eixo não é volume, área de pavimento ou medição executada.

DWG/RVT recebem apenas validação preliminar de cabeçalho, com estado `awaiting-integration`. Leitura direta nativa não implementada. A cópia JSON administrativa não inclui os binários dos arquivos. Dados legados continuam preservados; o parser GeoJSON não possui entrada na interface.

## Desenvolvimento

Node.js 24. `npm ci`, configure `.env.local` a partir de `.env.example`, `npm run dev`.

- `npm test`: testes de cálculo, medição, importação e exportação.
- `npm run build`: produção Vite em `dist/`.

`VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` são valores públicos de cliente. Não usar chaves secretas ou service_role no frontend.

## Banco de dados e publicação

Supabase: tabela isolada `public.manny_projects`, RLS por proprietário, controle de revisão otimista; bucket privado `manny-files`. Aplicar `db/schema.sql` e, em seguida, `db/storage-guards.sql` para isolar também os anexos quando houver políticas de armazenamento de outros aplicativos. Banco de gestão Évora reaproveitado, sem alterações às tabelas preexistentes.

Vercel: projeto `manny-obras`, build `npm run build`, saída `dist`. Configure as duas variáveis públicas para cada ambiente. Proteção de implantação da conta preservada.

Endereço da primeira versão: https://manny-obras.vercel.app. Repositório: https://github.com/FrancoEvora/evo. O conteúdo anterior do EVO foi preservado na branch `backup/evo-antes-manny-2026-12-07`, antes da substituição autorizada pelo Manny Obras. O histórico anterior também é mantido como ancestral do novo código.

## Verificações

66 testes automatizados de regras, cálculo, topologia viária, edição e importação. Verificação em navegador: prévias LandXML/DXF, seleção de alinhamentos e camadas, bloqueio de lotes com contorno aberto; registro acima do saldo bloqueado, registro pendente, aprovação, persistência após recarga e atualização do saldo de recursos. Teste transacional no banco confirma gravação do proprietário, isolamento entre usuários, bloqueio de revisão obsoleta e negação de acesso anônimo; transação revertida sem dados de teste permanentes.


## Trechos e ajuste manual

Na Planta da obra ou em Trechos e execução, use **Gerar trechos pelas vias** para dividir o sistema viário. A demonstração usa uma rede ilustrativa; projetos reais usam as vias importadas. Escolha a disciplina, confira a prévia e selecione os trechos. A geração divide nos encontros geométricos e extremidades; o limite opcional em metros exige escala confirmada. Vias de níveis diferentes não são conectadas. São preservados os vértices intermediários das polilinhas; isso não é leitura de curvas nativas Autodesk.

Trechos automáticos recebem **1 un, quantidade a conferir** como marcador pendente. A execução fica bloqueada até a confirmação da quantidade/unidade do serviço. Comprimento do eixo não equivale ao quantitativo; não há inferência de área, volume ou custo a partir da via.

**Desenhar manualmente** cria um traçado por cliques. **Ajustar traçado** move, insere e remove vértices; setas e Shift+setas também movem pontos. Salvar mantém identificador, medições, recursos, quantidades previstas e custos; cancelar descarta as alterações. O ajuste não recalcula a quantidade do serviço nem altera o DWG/RVT original.

Repetir a geração evita duplicatas geométricas exatas na mesma disciplina e respeita intervalos já gerados, inclusive após ajuste manual. Trechos manuais parcialmente sobrepostos precisam ser conferidos. Até 100.000 segmentos de linha na rede e 1.000 trechos no projeto.

A geração usa uma árvore espacial e executa em worker cancelável, preservando os vértices e comprimentos de origem. Há limites de 30 segundos e 2 milhões de pares espacialmente próximos para bases excessivamente concentradas; nesses casos confira as camadas de eixos ou divida a obra por setor.

## Recursos sugeridos por etapa (v1.4)

Em **Recursos → Adicionar recurso**, a disciplina do trecho abre uma lista de materiais, mão de obra, equipamentos, serviços e indiretos. Escolha a solução de execução, filtre por etapa/categoria ou pesquise. Há listas para rede pluvial enterrada, drenagem superficial, terraplenagem, pavimento asfáltico, intertravado, energia subterrânea/iluminação e paisagismo.

O botão **Usar** preenche nome, categoria, unidade e etapa. Quantidade, preço e fornecedor ficam em branco para conferência; consumo e estoque iniciam em zero. Selecionar outra sugestão limpa esses valores para não transportar orçamento de um insumo para outro. Mudar o trecho de um novo cadastro sugerido também limpa esses dados. Recursos já cadastrados são sinalizados, sem impedir especificações distintas. A edição de um recurso existente mantém seus registros e não oferece substituição automática pelo catálogo.

O catálogo é uma referência inicial de planejamento, não uma lista definitiva extraída do CAD, composição SINAPI/SICRO ou dimensionamento de engenharia. Não calcula diâmetros, volumes, espessuras, produtividade ou preços. Alternativas e itens condicionais estão indicados nas notas. Confira o escopo de fornecimento e locação para evitar duplicar material, frete, água e operadores. Unidades adicionais de recursos: kg, t, L e viagem. A etapa e a referência da sugestão ficam no registro e na cópia de gestão.

Referências técnicas de apoio consultadas para drenagem e asfalto (sem presumir aplicação integral de normas rodoviárias a obras urbanas):
- DNIT 023/2024–ES, bueiros tubulares de concreto: https://www.gov.br/dnit/pt-br/assuntos/planejamento-e-pesquisa/ipr/coletanea-de-normas/coletanea-de-normas/especificacao-de-servico-es/dnit_023_2024_es.pdf
- DNIT 031/2024–ES, concreto asfáltico, com errata: https://www.gov.br/dnit/pt-br/assuntos/planejamento-e-pesquisa/ipr/coletanea-de-normas/coletanea-de-normas/especificacao-de-servico-es/dnit_031_2024_es_com_incorporacao_da_errata-1.pdf
