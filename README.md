# Manny Obras — Évora Urbanismo

Versão 2.2 para gestão por trecho. O painel apresenta avanço, produção semanal, custos, bloqueios e medições pendentes. A demonstração usa dados fictícios. Obras salvas na conta são privadas e o uso de Autodesk Platform Services (APS) exige ativação separada.

## Trechos e metas de execução

- Na **Planta da obra**, toque no traçado ou procure o trecho pelo código, via ou nome. Os códigos T01, T02 e seguintes acompanham a ordem do cadastro em cada obra. As cores indicam a situação. Os marcadores mantêm o tamanho durante a aproximação. Use **Localizar** para enquadrar apenas a seleção ou **Ver trechos** para enquadrar todos os traçados da disciplina. Em um cruzamento, escolha o serviço desejado.
- A via sugerida vem de um contorno viário nomeado que abrange pelo menos 70% do traçado sem concorrência relevante com outro contorno. Valide em **Renomear trecho** antes de adotar o nome da via. O aplicativo preserva os nomes cadastrados e os dados do desenho. Na geração, candidatos com extensão inferior a 1 m começam desmarcados para revisão. A prévia usa a ordem dos candidatos. Os códigos definitivos seguem a ordem dos trechos gravados.
- Em **Definir meta de execução**, informe quantidade e unidade ou use a extensão métrica conferida do traçado. Programe a execução e acompanhe os valores aprovados, em conferência e ainda por informar. Renomear mantém o mesmo identificador interno, medições, custos, recursos e compromissos.
- Em **Quantitativos**, o lápis permite dar um nome de obra a cada objeto, preservando o identificador CAD. Marque os objetos de uma camada e escolha **Usar como meta de execução**. Informe o nome e a disciplina para criar um trecho, ou escolha um existente. Confira o total da seleção, a unidade e as eventuais conversões. A gravação exige confirmação. Em um novo trecho de área, os polígonos aparecem separados na planta, sem criar linhas entre eles.
- Use **Conferir meta no projeto** para voltar à camada e **Revisar objetos da meta** para recuperar a seleção e as dimensões. A meta de um levantamento permanece vinculada à memória de cálculo. O Manny protege metas com execução pendente ou aprovada e verifica compromissos, reservas e sobreposição antes de gravar. A área é a projeção horizontal bruta dos contornos inteiros. Confira recortes e ilhas internas.

## Empreendimentos e projetos

1. Entre com a mesma conta em cada aparelho. A tela **Empreendimentos** permite pesquisar por nome, cidade ou código. Confira o horário de gravação e o código antes de abrir ou excluir obras com nomes iguais. Uma nova inclusão com nome repetido pede confirmação.
2. A última obra ativa aberta fica selecionada neste navegador e endereço por usuário. Em outro endereço ou aparelho, o Manny abre a obra ativa gravada mais recentemente. Selecione **Jardins de Évora · Demo** para voltar aos dados ilustrativos.
3. Em **Projetos e arquivos**, use **Editar cadastro** para nome e localização. A importação só é gravada depois da conferência e da confirmação. Uma prévia iniciada na demonstração permite entrar na conta e criar uma obra com os desenhos selecionados. A obra começa sem os trechos e medições fictícios.
4. As operações confirmadas são gravadas na nuvem. **Salvar** e **Salvar projetos** solicitam uma nova gravação da obra aberta. Aguarde a confirmação antes de fechar. Se a conexão cair, atualize a lista antes de repetir uma inclusão. Se outra sessão gravar primeiro, reabra a versão salva e confira os dados antes de refazer sua alteração.
5. Para excluir uma obra inteira, abra **Empreendimentos**. Para recuperar, use **Lixeira → Restaurar**. Para retirar apenas um desenho e suas revisões, abra **Projetos e arquivos** e use **Excluir** no desenho atual. A opção **Lixeira de projetos → Restaurar** recupera o conjunto. Trechos permanecem com seus registros. Os vínculos voltam se os traçados continuarem compatíveis. Desenhos usados em quantitativos adotados ficam protegidos.

Ambas as lixeiras são reversíveis e preservam os originais privados. Não há limpeza física de arquivos. O envio de originais e a gravação do cadastro são operações separadas. Uma falha entre as duas pode deixar arquivos privados sem vínculo. Tente novamente na mesma janela para aproveitar partes já enviadas. A versão 2.1 reutiliza a tabela e as permissões existentes, sem migração dos registros anteriores. Evite editar em versões anteriores, que não reconhecem as lixeiras.

## Rotina de campo

1. Em **Projetos e arquivos**, importe a base e revise os avisos de cada desenho. No celular ou tablet, **Mais** abre o menu completo.
2. Na **Planta da obra**, escolha os eixos e gere os trechos. Em **Quantitativos**, filtre por desenho e camada. Selecione objetos inteiros e confira as dimensões antes de adotar a meta. A memória preserva a revisão do original e a seleção. O CSV é para conferência.
3. Em **Planejamento**, cadastre datas, meta, responsável e capacidade por dia. Informe o pré-requisito ou o motivo de um impedimento. O calendário considera dias corridos. Uma reprogramação preserva a meta encerrada e o motivo da transferência do saldo.
4. Em **Ordem do dia**, escolha a data e a equipe. Confira conflitos de agenda, materiais e equipamentos. Imprima em A4 ou salve em PDF pelo navegador. O saldo reservado é por trecho e reflete a posição atual.
5. Registre a execução e aprove ou rejeite as medições no **Diário de obra**. O PPC é o percentual de compromissos cumpridos entre os que terminaram na semana antes de hoje. Atribuição pela data de execução, com quantidade aprovada. As pendências consomem saldo sem gerar avanço aprovado.
6. Use **Recursos** para manter o consumo e o estoque. O planejamento estima a demanda proporcional à meta por executar, considerando primeiro os compromissos anteriores em aberto. Em **Custos e despesas**, acompanhe o incorrido e a previsão final.

Projetos sem programação continuam válidos. A agenda e as memórias ficam no documento da obra, com a mesma verificação de revisão. A demonstração de quantitativos é isolada da obra e descartada ao sair. Os dados de projetos reais não são migrados nem reclassificados automaticamente.

## Origem e limites do levantamento

A leitura local de DWG aceita contornos REGION simples e horizontais de uma face, sem furos, com retas ou arcos compatíveis. Usa os textos para sugerir identificações e a contenção em planta para sugerir quadras. As áreas públicas e os elementos sem identificação exigem conferência. A geometria dos objetos proprietários do Civil 3D pode estar ausente.

Linhas paralelas de tubos com pareamento compatível geram um eixo horizontal **estimado**. A proximidade de um trecho não recorta as geometrias. O cálculo considera o objeto todo. Conversões para área ou volume dependem da largura, espessura e fator informados pelo usuário. Há proteção contra adoção duplicada, substituição de elementos vinculados e troca da meta CAD de trechos já medidos.

**Autodesk APS** verifica a configuração do servidor e testa a autenticação sem enviar desenhos. O envio de DWG ou ZIP é uma ação separada por arquivo. A consulta retorna vistas e propriedades, com correspondência por identificador quando disponível. Não há garantia de reconstrução dos objetos de autoria do Civil 3D. Veja [configuração, limites e testes](docs/aps.md).

## Funcionalidades

- Planta SVG humanizada de demonstração, seleção de trechos e lotes, zoom, arraste e visualização técnica.
- Desenho, ajuste manual e geração automática de trechos a partir de vias importadas em DWG, LandXML e DXF.
- Leitura local de geometria 2D em DWG, histórico de revisões, originais privados e consulta opcional de propriedades pela Autodesk.
- Cadastro de trechos, responsáveis, prazos e impedimentos.
- Diário com execução informada, aprovação/rejeição e histórico.
- Materiais, mão de obra, equipamentos, serviços, custos indiretos e reservas por trecho.
- Recursos planejados, utilizados, estoque reservado e saldo a comprar.
- Seleção automática e explicável de elementos CAD, com ajustes manuais e classificações reutilizáveis por projeto.
- Próximos passos do planejamento: quantitativos pendentes, trechos sem recursos e cadastros incompletos.
- Despesas incorridas, pagamentos e saldo a pagar sem duplicação de custo.
- Orçamento atual, custo incorrido, estimativa para concluir e previsão final.
- Filtros por rua e trecho; relatório CSV e cópia/restauração JSON.
- Login por e-mail/senha, projetos privados em Supabase e originais DWG de até 50 MB e outros arquivos de até 10 MB.
- Layout responsivo e manifesto para adição à tela inicial.

## Dados e estimativas

A demonstração `Jardins de Évora` contém dados e planta fictícios e fica apenas no navegador. Projetos reais começam vazios, vinculados à conta autenticada. Os arquivos de produção não acompanham este repositório.

Orçamento atual = soma de quantidade planejada × preço unitário.
Custo para concluir = soma de max(0, quantidade planejada − utilizada) × preço unitário.
Previsão final = despesas incorridas + custo para concluir.
O estoque não reduz o custo de execução restante; ele reduz a necessidade de compra. Atualizar consumo e despesas é necessário para uma previsão coerente. Não há previsão de fluxo de caixa nesta versão. Preços são informados pelo usuário; não há pesquisa automática de mercado.

O avanço global é ponderado pelo orçamento atual dos trechos com quantidade conferida e peso positivo. O painel informa a cobertura quando parcial. Unidades físicas diferentes são mantidas separadas. Só medições aprovadas alteram o avanço. Registros acima da quantidade prevista são rejeitados.

## Importar e revisar projetos

1. Abra uma obra em **Projetos e arquivos → Importar projetos**. Selecione um ou mais desenhos da mesma obra. A demonstração permite conferência local sem gravar dados.
2. Revise a ordem e a disciplina sugeridas pelo nome do arquivo e pelas camadas. A fila prioriza o urbanístico e depois o sistema viário. A primeira seleção aceita fixa o referencial métrico. A leitura local acontece em um arquivo por vez, em segundo plano.
3. Confira a unidade, as dimensões, os avisos e a posição da geometria. Examine a lista por camada e ajuste os objetos individuais. As referências são visíveis na planta. Apenas os eixos podem gerar trechos.
4. Use **Próximo arquivo** para sobrepor outra disciplina. A prévia usa a transformação da base. Desenhos com referência declarada incompatível ou sem interseção entre as extensões são bloqueados. Não há rotação, translação corretiva ou reprojeção automática. O sistema não certifica o alinhamento. Se o arquivo não declarar projeção, confirme-a na fonte.
5. Use **Revisar conjunto → Salvar na obra**. Somente essa confirmação grava os originais privados e depois atualiza o projeto em uma transação de revisão otimista. O upload dos arquivos é separado da gravação do projeto. Em caso de falha, arquivos privados podem permanecer sem vínculo. Na mesma janela, o reenvio pula as partes já confirmadas.
6. Se houver mais de uma fonte de eixos, escolha uma antes de gerar trechos. A sugestão considera primeiro os eixos vinculados, depois os alinhamentos ou projetos viários e a extensão. Combine arquivos apenas ao confirmar que os eixos são complementares. Sobreposições colineares parciais exigem revisão.
7. Em **Planta da obra → Camadas**, filtre por arquivo, categoria ou camada. Toque numa geometria para ver sua origem e propriedades. Em **Infraestrutura próxima**, ajuste o raio de busca em planta e confira conflitos entre trechos. Os vínculos sugeridos não alteram quantidades, custos ou medições.

### Formatos e limites

- **DWG** de até 50 MB. O leitor local usa o espaço de modelo, linhas, arcos, círculos, polilinhas compatíveis e blocos suportados. Textos internos sugerem nomes de lotes e áreas. Símbolos de drenagem podem aparecer como pontos de inserção. Objetos especiais do Civil 3D, regiões ACIS, sólidos, Xrefs e outras entidades podem ficar ausentes. Confira o relatório de omissões e complemente com LandXML. A leitura não executa comandos no AutoCAD ou Civil 3D.
- **LandXML** de até 10 MB. Lê alinhamentos, parcelas, PlanFeatures com CoordGeom, redes com tubos e estruturas compatíveis, linhas, arcos e clotóides. Os pontos Norte/Este são convertidos para X/Y. Dados dimensionais sem unidade ficam sinalizados. Cotas, estacas e propriedades são preservadas quando disponíveis. Superfícies, perfis, cálculos hidráulicos e volumes ficam fora desta versão.
- **DXF ASCII** de até 10 MB. Confirme as unidades e o uso de cada camada. A leitura cobre entidades básicas e blocos internos com escala uniforme e rotação. Textos, malhas, blocos incompatíveis e objetos proxy podem ficar de fora.
- **RVT e ZIP** de até 10 MB entram por **Guardar originais**. RVT fica como documento. Para ZIP, selecione o desenho principal. A tradução do pacote e a consulta de propriedades usam a [integração opcional APS](docs/aps.md). Requer configuração no servidor e confirmação de envio. Não é necessária para a importação local de DWG.
- **Capacidade** de 100.000 vértices por DWG, 50.000 por DXF ou LandXML, 5.000 por geometria e até 3.000 eixos, 3.000 lotes e 12.000 referências por projeto. Tempo máximo de leitura de 60 segundos no DWG e 15 segundos no DXF ou LandXML. O limite de tamanho não garante memória suficiente no dispositivo.
- **Medições** em planta XY. Áreas estimadas a partir de contornos discretizados exigem conferência. A tolerância de corda para representação de curvas é de 1 cm antes de eventuais transformações de blocos. Confira cruzamentos, desníveis e lacunas na fonte antes de registrar a execução.

### Revisões e histórico

No campo **Tratamento do arquivo**, selecione a revisão anterior para comparar. Geometrias ausentes na nova seleção deixam de aparecer na planta após confirmação. O original anterior permanece arquivado. Se um eixo que sustenta um trecho desaparecer ou mudar de traçado, sentido ou estaqueamento, a revisão é bloqueada. As fichas de execução e seus vínculos financeiros não são recriados. Ao reabrir o mesmo DWG pelo botão **Ler outras camadas**, só se acrescentam elementos à seleção existente.

Os objetos privados maiores que 10 MB são guardados em partes de até 6 MiB. O download recompõe os bytes e confere a assinatura SHA-256 do arquivo original. Não há migração de banco nessa atualização. A cópia JSON preserva a gestão, mas não transporta os arquivos originais.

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

Execute `npm test` para verificar leitura binária DWG, LandXML, DXF, classificação, compatibilidade espacial, revisões, partes do original, geração de trechos, consulta de infraestrutura, gestão da obra e contrato APS com serviços simulados. Os testes do repositório usam dados sintéticos. Os exemplos de LandXML e DXF ficam no guia de importação.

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

## Seleção automática e planejamento

A prévia DWG, LandXML e DXF abre com seleção automática habilitada. O classificador local usa o tipo exportado, nome do elemento/camada e fechamento geométrico. Toda classificação é local.

- Eixos explicitamente identificados e alinhamentos LandXML entram como candidatos viários. Alinhamentos com nome genérico exigem conferência; nomes de redes ou bordas prevalecem sobre a palavra “eixo”. Contornos fechados em camadas de eixos são excluídos para revisão, salvo indicação de rotatória.
- Parcelas e camadas de lotes entram como lotes somente com contorno fechado. Áreas verdes, APP, lazer, perímetros, bordas, quadras e redes reconhecidas entram como referências. Referências não geram trechos.
- Geometrias identificadas como cotas, carimbo, anotações, curvas de nível e outros elementos de apresentação ficam fora da seleção. Elementos sem função reconhecida também ficam fora, com motivo e aviso de revisão; continuam disponíveis para seleção manual. Entidades não suportadas pelo parser continuam apenas no original, acompanhadas dos avisos de leitura.
- O mapa é enquadrado pelos elementos selecionados; detalhes distantes excluídos não deformam a escala da base. A prévia mostra contagens e motivos, permite busca por camada/elemento, mudança manual de finalidade, desmarcar tudo ou desativar a seleção automática.
- Escolhas manuais de camadas DWG e DXF podem ser guardadas **no mesmo projeto**, com opção de não guardar ou de não reutilizar classificações anteriores. Regras reutilizadas são sinalizadas para revisão. Não existe treinamento global nem compartilhamento entre projetos.
- Arquivo original integral, hash e metadados de origem são preservados. O resumo da seleção acompanha a importação; cada geometria traz sua finalidade e o motivo. Ao sobrepor uma disciplina, o projeto mantém a base anterior. Substituições de uma revisão exigem confirmação explícita.

Em **Visão geral** e **Recursos**, o painel **Próximos passos do planejamento** detecta quantitativos de serviços a conferir, trechos sem recursos, recursos com quantidade/preço zero e falta de fonte/data de preço. Cada indicação abre o formulário correspondente; o cadastro de um recurso novo traz as sugestões da disciplina do trecho. Na página Recursos, as indicações respeitam o filtro de trecho/rua. Esses diagnósticos não comprovam que um orçamento está completo nem criam quantidades ou preços.
