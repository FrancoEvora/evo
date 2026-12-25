# Manny Obras — Évora Urbanismo

Versão 5.8.0 para acompanhamento de campo, planejamento e orçamento pelo quantitativo da obra. A demonstração usa dados fictícios. Obras e anexos salvos na conta são privados. A ativação do Autodesk Platform Services (APS) continua separada.

## Fluxo e declividade das redes

1. Na **Planta** ou no **Manny Vision**, abra **Redes** e isole Água, Esgoto ou Drenagem. Amplie o desenho para separar indicações próximas. A seta sobre a tubulação representa o fluxo. A seta laranja junto ao percentual aponta para a extremidade mais baixa. Elas podem apontar em sentidos opostos. Inverter o percurso do guia mantém essas indicações.
2. Toque na tubulação para conferir a fonte. Os coletores de drenagem usam os dispositivos e o perfil longitudinal correspondente. Divergências de destino suspendem as setas. Com dois percentuais positivos divergentes e sentido confirmado, o valor fica pendente. A declividade típica de uma boca de lobo não é atribuída ao ramal. No LandXML, o fluxo usa as indicações de entrada ou saída e a queda média usa a diferença das cotas de fundo dividida pela extensão horizontal. A ausência de seta não significa fluxo zero.
3. Para uma linha sem dados, toque em **Informar sentidos** na planta. Confira A e B, preencha os sentidos conhecidos e informe a declividade em porcentagem, se houver. Deixe o campo vazio quando o valor for desconhecido. Zero significa trecho plano. Use **Editar sentidos** para corrigir ou remover. A anotação fica no empreendimento, associada à revisão e geometria da linha. Não altera o desenho nem gera trechos para o planejamento.
4. No teste de rua os valores são fictícios. A água tem fluxo oposto à queda de 0,50%, o esgoto desce 1,00%, a galeria 0,80% e os ramais 2,00%. A projeção é uma referência visual. As setas não medem vazão, profundidade ou inclinação em campo.

## Alinhamento e deslocamento no Manny Vision

1. No teste de rua, toque em **Ajustar à rua** e confira o sentido da via. Use **Inverter sentido** se necessário. Numa obra real, escolha **O que mostrar → Guia** e selecione um eixo viário aberto. É preciso ter um sensor de orientação e uma posição próxima do eixo.
2. Em um trecho reto, aponte para a frente, toque em **Usar meio-fio** e permaneça no mesmo lugar. Na imagem congelada, marque dois pontos da mesma guia, primeiro o próximo e depois o distante. Confira a altura da lente sobre o chão e escolha o lado da guia no sentido indicado. Na obra, informe a largura medida entre as guias. O teste usa uma largura fictícia de 7 m.
3. O ajuste corrige o rumo e o afastamento lateral. A posição ao longo do eixo continua dependente do GPS. A câmera usa o giro do tablet e, em posição fixa, compara pequenos detalhes da imagem quando há textura suficiente. Os pontos visuais ficam na memória local durante a sessão. Com pouca luz, falta de contraste ou giro grande, o ajuste depende dos sensores.
4. Após alinhar pelo meio-fio ou pela mira, **Acompanhar GPS** usa os deslocamentos filtrados a partir do ponto de ajuste. **Fixar posição** interrompe o avanço no ponto atual. A suavização reduz oscilações e pode atrasar o início de um deslocamento curto. Leituras antigas, sinal perdido ou baixa precisão interrompem o acompanhamento. Confira o alinhamento ao retomar. O modo simulado sem GPS e a calibração por marcos ficam em posição fixa.
5. As redes com diâmetro circular conhecido ganham perspectiva na câmera e na simulação. A largura tem limites para leitura. Traços sem medida confiável permanecem ilustrativos. A representação usa um plano horizontal e não informa profundidade, desnível nem ordem de passagem. Não use a projeção para locar ou escavar.

## Redes na planta e na câmera

Em **Obra → Planta**, mantenha **Todos os projetos** para comparar arquivos da mesma obra. Toque em **Redes** e marque as redes que quer ver. Use **Isolar** para deixar uma única rede e marque uma segunda para comparar os traçados. **Ocultar todas** mantém a base viária e um eventual destino de navegação. **Mostrar todas** reativa as redes disponíveis.

O mesmo botão aparece no **Guia AR**. A escolha por rede é local e vale para a obra neste aparelho. Se houver um projeto em foco, use **Ver todos os projetos** no painel para sair do filtro de arquivo. As subcamadas CAD e as opções de exibição do guia continuam específicas de cada vista.

No empreendimento fictício, abra **Hoje → Simular redes**. Arraste **Posição na via** para percorrer o cenário sem pedir câmera ou GPS. Toque nos tubos e nos dispositivos. Para ver a estimativa de manilhas, escolha uma ligação azul de drenagem entre dois poços. Use **Ver planta** ou **Usar câmera** para comparar a mesma seleção. As redes de água, esgoto, energia e telecom dessa simulação são geradas na visualização. Não entram nos dados, nas medições nem nos quantitativos da obra.

Em empreendimentos reais, a seleção depende dos desenhos e trechos identificados. Confira o alinhamento, a classificação e a revisão de cada arquivo. O efeito tubular diferencia os traçados em projeção horizontal. Largura, profundidade, altura e ordem de passagem nos cruzamentos não são medidas pelo visor. Não use a projeção para locar, escavar ou confirmar interferências.

## Teste de realidade aumentada na rua

Em **Hoje** ou **Empreendimentos**, toque em **Testar na rua** no projeto fictício. A planta apresenta o traçado de referência e os dispositivos simulados. No tablet, autorize localização precisa e câmera. Fique parado na calçada e aponte ao longo da via. A cena é aproximada, em plano horizontal. O teste não serve para locação, escavação ou orientação de tráfego.

O teste abre a câmera com uma posição recente (até 10 segundos), precisão reportada de até 15 m e distância de até 35 m do eixo. Sem rumo confiável, mire o centro da pista à distância sugerida e toque em **Alinhar aqui**. Use **Inverter sentido** se a direção estiver trocada. O alinhamento começa com a posição fixa. Sem sensor de giro, mantenha a câmera parada. **Restaurar GPS** descarta o ajuste manual.

**Simular sem GPS** exige escolha explícita e usa uma posição virtual no meio do eixo. Ao perder o GPS, a projeção de campo é interrompida. A câmera de teste não grava a posição, imagens nem medições. **Ver planta** encerra a sessão.

O gerador em `scripts/streetTrialProject.js` recebe coordenadas geográficas (longitude, latitude), fonte, referência UTM e nomes do projeto privado. A versão do teste fica em `visionTrial.version`. Os elementos fictícios ficam separados dos serviços de execução. A seleção de trechos continua manual em Quantitativos. O endereço e as coordenadas de cada teste permanecem nos dados do projeto.

## Drenagem

Em **Obra → Planta**, selecione a rede de drenagem em **Projeto em foco** ou ative **Drenagem** na vista com todos os projetos. Abra **Buscar** para localizar uma caixa (CP), um poço (PV), uma boca de lobo (BL) ou o diâmetro de uma manilha. Toque em uma ligação na ficha para ir até a próxima estrutura. As etiquetas ficam mais detalhadas ao aproximar.

A consulta exige anotações vinculadas aos objetos do desenho. A numeração BL local pertence à obra. Um detalhe típico de BLD serve para consulta e fica fora dos diâmetros individuais no filtro e na exportação. A extensão de projeto e a distância medida no desenho aparecem separadamente em **Quantitativos**. O vínculo com trechos permanece manual.

### Coordenadas e destino no campo

Na ficha de drenagem, escolha o ponto antes de tocar em **Navegar até aqui**, **Ver na câmera**, **Maps** ou **Exportar ponto**. O selo na planta indica o ponto selecionado. A ação **Dados e ligações** leva às cotas, à identificação da rede e às conexões do elemento. As opções dependem da referência e da geometria disponíveis.

- **Boca de lobo** abre na inserção do bloco. O centro gráfico só aparece quando a geometria foi conferida para aquele objeto e arquivo. A diferença entre os pontos é exibida em metros.
- **Caixa** usa o centro do contorno. **Poço** e **bolsão** usam a inserção. **Manilha** usa as extremidades do eixo gráfico entre as bordas e **ramal** usa as pontas da linha. Para acessar o ponto da caixa ligada à linha, abra a própria caixa.
- **Navegar até aqui** pede GPS em primeiro plano. A seta indica a direção em linha reta. Verifique a referência da seta na faixa do guia. O aplicativo suspende a direção com leitura antiga, precisão pior que 15 m ou destino dentro da margem do GPS. Encerre o guia ao terminar. O Vision mantém o destino ao alternar entre a obra e a simulação. A projeção depende da câmera, do GPS e da orientação. **Maps** envia a coordenada escolhida ao Google Maps quando acionado.
- Em **Buscar**, selecione o tipo ou o diâmetro e use **Exportar pontos** para incluir todo o filtro. Escolha inserção, centro ou ambos quando disponíveis. O CSV inclui identificação, referência e coordenadas. O TXT para coletor usa quatro campos sem cabeçalho, separados por vírgula, com ponto decimal. Escolha ponto, Este, Norte, descrição ou ponto, Norte, Este, descrição. Confira a numeração inicial e a ordem de campos no equipamento.

O guia não calcula uma passagem transitável. A referência UTM é a da planta. A época do datum pode ser desconhecida. Nem a precisão numérica do desenho nem a posição do tablet garantem precisão de locação. Valide revisão, marcos e ponto executivo com a topografia antes de locar ou escavar. Os arquivos não incluem altitude.

## Uso em campo

- **Hoje** reúne as ordens publicadas para o dia, filtráveis por equipe. Escolha uma ordem para abrir a prancha, ver a planta, seguir o traçado ou registrar a execução. Use **Execução avulsa** para uma atividade sem trecho. Em Jardins de Évora, toque em **Testar guia AR → Simular percurso**. O teste usa dados e posições fictícios, mesmo quando se abre a câmera.
- **Obra** reúne **Prancha PDF**, **Planta**, **3D** e **Guia AR**. O seletor de trecho e serviço permite mudar a disciplina sem voltar ao início. Em **Ferramentas**, cadastre os projetos por disciplina, defina os trechos em Quantitativos ou confira interferências.
- **Planejamento** distingue uma previsão de uma ordem. Informe a data, toque em **Programar** e confirme serviço, meta e equipe. Em **Hoje**, confira a ordem no dia escolhido. A equivalência entre quantidade e percentual usa o total do serviço. Para um cenário VDC, revise o que será aplicado ao planejamento e confirme as ordens separadamente da linha de base.
- **Diário** recebe medições, avulsas, ocorrências, fotos e ARTs. Abra PDFs no leitor interno. **Gestão** concentra indicadores, orçamento, despesas, recursos e Manny VDC.

### Abrir e levar uma prancha

Em **Prancha PDF → Abrir PDF**, informe a revisão e a disciplina. Selecione um serviço, abra a folha desejada e use **Vincular pág.**. A folha pode receber anotações com posição, autor e data. Use a lupa para buscar texto, os links internos do projeto ou o número da página. A busca exige texto presente no PDF.

Uma prancha salva na conta aceita até 10 MB. Para consultar em campo, toque em **Guardar offline** antes de sair. Com a sessão mantida no tablet, acesse **Empreendimentos → Pranchas offline da conta** para consultar uma cópia sem rede. Confirme a revisão antes de usar. Abra a obra com internet para atualizar a cópia e editar dados da conta. Uma prancha local aceita até 80 MB e fica apenas no aparelho. Limpar os dados do aplicativo remove as cópias locais. O backup de gestão não inclui as pranchas.

A calibração de cada folha usa pontos correspondentes na planta ou coordenadas de controle. Distribua os pontos, confira a sobreposição em outro ponto conhecido e revise a referência antes de usar o GPS. Uma prancha avulsa não gera trajetos automaticamente.

### Manilhas por ligação e por trecho

Em **Planta → Drenagem → Buscar**, selecione uma ligação para conferir a quantidade. Em **Ajustar comprimento útil**, informe a medida de cada peça após o encaixe, ajuste por diâmetro se necessário e toque em **Salvar na obra**. Até essa confirmação, o aplicativo mostra uma simulação com 1,00 m útil por peça. O ajuste preserva os serviços, os orçamentos e as metas de execução.

O cálculo prioriza a extensão de projeto. Quando falta essa extensão e há geometria métrica elegível, aparece a indicação **Planta (XY)**. O Manny divide a extensão pelo comprimento útil e arredonda para cima em cada ligação antes de somar por diâmetro. Duas bordas do mesmo tubo formam uma única ligação. Ramais sem especificação individual e tubulações identificadas como material incompatível ficam fora da estimativa. Confira descontos de caixas, encaixes, recortes e perdas antes da compra.

Em **Quantitativos**, marque as ligações para ver a soma e o detalhamento. A estimativa aparece nos trechos salvos e no CSV de conferência. Em uma ligação representada por duas bordas retas compatíveis, **Ver ligação na câmera** mostra o eixo estimado e a quantidade da ligação. **Ver na câmera** permite escolher um ponto, como uma boca de lobo ou a extremidade do tubo.

### Seguir a via ou simular à distância

1. Na planta, toque em uma BL e depois em **Ver na câmera**. Também é possível abrir **Guia AR** para ver o desenho ao redor ou partir de uma ordem de serviço. Autorize a localização precisa e a câmera traseira durante o uso.
2. Com GPS válido na área da obra, a câmera abre automaticamente. Para seguir uma via ou um trecho, entre em **O que mostrar → Guia** e selecione o traçado. Use a seta e o minimapa para se orientar. O círculo amarelo destaca o ponto selecionado.
3. Quando o GPS estiver ausente, toque em **Abrir câmera sem GPS**. Se a bússola falhar ou o desenho estiver deslocado, toque em **Alinhar pela planta**. Marque sua posição e um ponto identificável no chão a uma distância de 1 a 180 m. Em **Abrir a mira**, centralize o ponto real na cruz e toque em **Alinhar aqui**. Se o sensor estiver disponível, gire o tablet sem sair do lugar. Sem sensor, a vista permanece fixa. Com GPS válido perto do ponto marcado, use **Acompanhar GPS** para atualizar a posição ou **Fixar posição** para parar. Sem o acompanhamento, use **Reposicionar** ao mudar de lugar.
4. Fora da obra, o Vision abre uma simulação identificada. Para simular por escolha própria, use **Ferramentas → Simular à distância**. Defina o trajeto em **Posição na planta**, escolha **Simular percurso** ou arraste o marcador. A opção **Usar câmera** mantém a posição simulada e não permite registrar a imagem como ocorrência de campo.
5. Uma posição com mais de 10 segundos ou incerteza superior a 15 m pausa a projeção automática. A margem de proximidade de até 250 m em torno do desenho serve apenas para distinguir a obra da simulação. Quando a incerteza do GPS cobre o destino, confira o local pela planta. Câmera e sensores param ao sair do Vision ou passar para segundo plano.
6. Para uma imagem com marcos conhecidos, use **Ferramentas → Ajustes avançados → Calibrar por marcos**. O alinhamento pela planta serve para orientação visual e dispensa cadastrar marcos.

A faixa é uma referência visual projetada em plano horizontal. Não avalia relevo, tráfego ou obstáculos. Não use para condução de veículos, locação topográfica, liberação de serviço ou escavação.

## Manny VDC

Em **Gestão → Manny VDC** no tablet ou na web, selecione a obra e o cenário. Para testar sem alterar dados de campo, selecione **Jardins de Évora · Demo** e compare o plano vigente, a sequência das redes antes da pavimentação e o reforço de equipes. Os dados da demo ficam no dispositivo. Em obras reais, use a mesma conta nas duas versões. Salve a edição e atualize a obra antes de alternar de aparelho.

1. Em **Projetos e arquivos**, confira o desenho e a referência espacial de cada disciplina. Em **Quantitativos**, selecione as geometrias, nomeie e ordene os trechos, vincule serviços e confira as unidades. Defina compromissos, custos e recursos. O VDC usa esses vínculos e mantém a execução avulsa separada.
2. Em **Modelo 3D**, filtre arquivos e disciplinas, gire, aproxime e toque em um elemento. Confira o perfil e ajuste dimensões e cotas de estudo. Para um terreno, use uma superfície triangulada LandXML no mesmo sistema métrico e confirme a sobreposição. Confira a procedência das cotas. A edição vale para o modelo e preserva as análises de interferências e o desenho original. A simulação 4D usa as datas do cenário ou da linha de base sobre a geometria da revisão atual.
3. Em **Cenários e caminho crítico**, crie ou duplique uma alternativa. Teste datas de liberação, dependências término-início, ritmo, duração, equipes, diárias e mobilização. O cálculo usa dias corridos, saldo após medições aprovadas e produtividade linear por equipe. Confira os prazos provisórios e os bloqueios. Uma atividade sem folga é crítica. A equipe de planejamento decide como resolver os conflitos de alocação.
4. Em **Produção**, confira o pico de equipes, as esperas, a demanda de equipamento e os materiais previstos. Em **Histórico**, use os dias com medição aprovada de um serviço de mesma disciplina e unidade para simular outro ritmo. Os apontamentos são a fonte do consumo informado.
5. Em **Fluxo de caixa**, informe a data e o saldo de abertura, as entradas e o prazo de pagamento. Confira despesas, avulsas e medições já provisionadas. O cálculo considera as datas registradas e distribui o custo ainda previsto pelo período de execução. Faça a conciliação das avulsas já pagas ou cobertas por despesas. Confira o menor saldo diário mesmo no agrupamento mensal. A comparação aplica as condições de caixa atuais aos dois planos.
6. Em **Visão geral**, estabeleça metas de prazo, orçamento e equipes. **Aprovar linha de base** registra uma referência com autor, data e justificativa. Em **Linhas de base**, compare prazo e custo com a aprovação atual ou com uma anterior. Uma aprovação preserva o cronograma de campo. Para emitir compromissos de execução, atualize **Planejamento**.
7. Em **Decisões e qualidade**, acompanhe decisões ICE, inspeções e ensaios, responsáveis, prazos e evidências. Em **As built**, registre pontos executados e compare coordenadas e cotas com o projeto. Use levantamento conferido para aceitação. A atualização do modelo depende de dados inseridos pela equipe.

## Como testar em Jardins de Évora

Escolha **Jardins de Évora · Demo** no seletor de obra. Os traçados, valores e cotas do exemplo são fictícios e ficam separados das obras da conta. As edições do diário e do planejamento na demonstração são locais.

- **Testar realidade aumentada** abre uma via virtual com um trecho já projetado. Use **Usar câmera** para ver o mesmo traçado sobre o vídeo do tablet em uma posição simulada. Escolha outro trecho, toque na linha verde, gire pelas setas e use **Recentralizar**. Se houver orientação disponível, **Acompanhar giro** acompanha a rotação relativa. Com a câmera negada, o cenário virtual continua disponível. O teste não pede GPS nem cria medições.
- **Ver interferências** compara drenagem e água. Um dos dois cruzamentos contém os dados de exemplo para calcular uma folga vertical. O outro exige conferência. Selecione o ponto e use **Criar ocorrência** para registrar a verificação na planta e no diário.
- **Simular cronograma** abre a planta vinculada ao planejamento. Escolha uma data, use a reprodução ou arraste a linha do tempo. Filtre por projeto e disciplina. Na ficha do trecho, consulte as pendências e abra o cronograma ou o orçamento para editar os dados de origem.

## Coordenação dos projetos

Em **Interferências**, escolha dois desenhos revisados na mesma referência, ajuste as camadas e informe a tolerância horizontal em metros. Zero restringe a consulta a contatos, cruzamentos, sobreposições e relações de interior. Uma tolerância maior inclui aproximações. Não é uma distância normativa. Uma rede que passa dentro de uma via frequentemente faz parte do próprio projeto. O relatório considera objetos CAD, portanto duas bordas de tubo podem gerar indicações distintas. A contagem não equivale a uma quantidade de colisões ou de tubos.

A conferência é feita em planta. Para tubos circulares retos de redes LandXML com os dois extremos identificados, cotas de fundo, diâmetro interno e espessura de parede, o sistema interpola as cotas no cruzamento e estima a folga entre as faces externas. Uma folga negativa indica possível sobreposição. Confirme o referencial altimétrico, as dimensões e a convenção de cotas na origem. Mesmo uma folga positiva exige avaliação de projeto. O recurso não faz análise de sólidos 3D. Sem dados suficientes, o ponto permanece para conferência em planta. Se o limite de 500 achados ou o limite de processamento for atingido, restrinja os filtros de projeto e camada e repita a análise. O CSV respeita o filtro e informa a análise parcial.

Quando os dois objetos estiverem vinculados a serviços, revise o sentido da sequência. Escolha qual compromisso receberá o pré-requisito ou cadastre um novo. Use **Revisar no planejamento** e confira a meta e as datas. Se o compromisso já tiver outro pré-requisito, a escolha anterior fica preservada até a troca explícita. Somente **Salvar compromisso** persiste o vínculo. A conferência de interferências não gera trechos, serviços, medições ou despesas.

## Como ler a simulação

A simulação reproduz em planta o cronograma vigente e os lançamentos atuais. Não reconstrói versões anteriores. Um compromisso distribui sua meta proporcionalmente aos dias corridos do intervalo. Uma meta transferida só entra no novo período pela parcela reprogramada. Sem intervalos, a data do trecho ou o prazo do serviço funciona como um marco. O executado considera medições aprovadas pela data de execução. Medições pendentes aparecem à parte. A quantidade executada se refere ao serviço inteiro. A posição exata de um avanço parcial não pode ser inferida de uma porcentagem.

Compare as médias dos percentuais por serviço com os valores orçados proporcionais ao avanço. O painel de gestão pode usar ponderação diferente. O custo do executado é uma estimativa. As despesas efetivas continuam em **Custos e despesas**. Quando falta preço ou quando o filtro cobre apenas parte de um orçamento global com vários serviços, a cobertura de custos é parcial. Confira os compromissos de outras disciplinas indicados como pré-requisitos antes de liberar a frente.

## Projetos por disciplina

Em **Projetos e arquivos**, escolha a disciplina e use **Anexar projeto**. Cadastre o urbanístico como base e os projetos complementares como sobreposições. Confira unidade, projeção e coincidência dos marcos antes de confirmar. A falta de uma projeção declarada exige conferir o alinhamento em planta.

Use **Salvar e definir trecho**. Em **Quantitativos**, selecione a camada e os objetos, confira a medição e dê nome ao trecho. Para tubos desenhados com duas bordas, valide o eixo estimado antes de usar a extensão. A seleção identifica a disciplina, o arquivo e a revisão. A importação por si só não cria trechos. Na planta, escolha **Projeto em foco** e, se quiser, **Sobrepor ao urbanístico**. Consulte o mesmo trecho no planejamento, cronograma, diário e orçamento.

## Manny Vision

Abra um empreendimento com planta em metros e acesse **Obra → Guia AR** ou use o botão da **Planta da obra**. Em **O que mostrar**, escolha o modo e o projeto. **Planejamento** usa os trechos definidos em Quantitativos, seus serviços e as medições aprovadas. **Subterrâneo** exibe as redes identificadas em planta, sem indicar profundidade.

Selecione o arquivo da disciplina em **O que mostrar**. No modo **Projeto**, abra **Ferramentas → Camadas e opacidade → Camada CAD** para isolar uma camada. No modo **Guia**, use **Mostrar rede e vias próximas** para incluir ou ocultar o entorno do alvo.

Confira o raio de precisão e a orientação. O desenho usa uma estimativa da posição, da altura da câmera e do campo de visão. A bússola pode sofrer interferência de veículos, máquinas e ferragens.

### Calibrar a partir de uma posição fixa

1. Em **Ferramentas → Ajustes avançados → Marcos topográficos**, cadastre pontos do levantamento ou importe o CSV no formato `nome;leste;norte;cota`. Use o mesmo sistema de coordenadas da planta. Os marcos ficam vinculados à obra. A cota é opcional e informativa.
2. Escolha pelo menos quatro marcos visíveis, bem distribuídos ao redor do trecho e no mesmo plano do terreno. Mantenha o tablet parado e use **Ferramentas → Ajustes avançados → Calibrar por marcos**. Também é possível usar uma foto do terreno.
3. Selecione o nome de cada marco e toque na imagem sobre o ponto correspondente. Corrija a posição com as setas. Reserve um quinto ponto como **Verificação** para medir o erro fora do ajuste. Com apenas quatro pontos, mesmo um erro de ajuste próximo de zero não comprova precisão.
4. Confira o erro em metros e compare com outros pontos conhecidos. Use **Aplicar ao quadro** ou, com sensores disponíveis, **Ao vivo no mesmo ponto**. Nesse modo apenas gire o tablet, mantendo a câmera no mesmo lugar. Refaça a calibração ao mudar de estação, trocar a lente ou perceber desvio. A correspondência entre imagem e marcos vale apenas para aquela sessão.
5. Em **Inspeção**, toque no terreno para conferir a distância horizontal estimada ao traçado visível. **Salvar imagem** exporta uma cópia. Para anexar a imagem com a projeção à obra, use **Ocorrência com imagem**, revise e salve. Esse registro não altera a produção.

A projeção é plana e serve para orientação visual. Desníveis, pontos mal identificados, mudanças de posição e erros dos sensores deslocam o desenho. Para locação, controle de cotas e escavação, confirme a posição e a profundidade em campo com a equipe técnica.

## Localização e registros de campo

1. Em **Planta da obra**, confira a referência do desenho em metros. **Informar projeção** só aparece se a planta não declarar o sistema. Informe o código EPSG ou Civil 3D do levantamento, confira a origem e confirme. Isso identifica coordenadas já projetadas, sem deslocar, rotacionar ou reprojetar a geometria. Não atribua um fuso a desenhos com origem arbitrária.
2. Use **Ativar GPS** para consultar a posição, o horário e o raio de precisão. O ponto azul representa a leitura do dispositivo. **Centralizar** reenquadra a posição depois de mover a planta. O Manny sugere um trecho cadastrado se a precisão for de até 10 m, a correspondência for única e, em polígonos, o raio estiver dentro do contorno. Havendo dúvida, confira os candidatos. Os trechos continuam sendo definidos em **Quantitativos**.
3. Use **Marcar ponto** e toque no projeto para ver as coordenadas. Com o GPS ativo, compare a distância e os deslocamentos até o ponto ou até a borda de uma área. Distâncias dentro do raio de precisão são inconclusivas. Para guardar a comparação, selecione **GPS e comparação** e **Nova ocorrência**. Para anotar no local desenhado, selecione **Ponto marcado**.
4. Registre uma ocorrência com ou sem trecho. Consulte os marcadores, a lista da planta ou o diário para reabrir ou resolver. As ocorrências não movimentam o orçamento nem as medições. Para lançar produção, escolha **Registrar serviço** ou **Execução avulsa**. A localização é opcional no diário e cada foto pode receber um ponto por escolha do usuário. O ponto identifica a associação no diário e não comprova onde a câmera capturou a imagem. O original é preservado.
5. Em **Ortofoto**, escolha um mosaico ortorretificado no mesmo sistema da planta. Use JPG, PNG ou WebP com arquivo de posição ou limites UTM. O leitor também aceita GeoTIFF RGB de 8 bits compatível, sem máscara, sem NoData, com Deflate ou sem compressão. Limites de 10 MB, 12 megapixels e 8.192 pixels por lado. Confira visualmente o alinhamento, ajuste a opacidade e confirme o vínculo. O arquivo fica privado na conta do empreendimento. Desvincular preserva o arquivo original.

O sistema aceita referências UTM explícitas compatíveis com SIRGAS, SIRGAS 2000 e WGS 84. O código SA-SIR-23S é preservado sem atribuição de época. O cálculo horizontal aproxima WGS 84 e SIRGAS sem ajuste de época ou de altitude. Confira em um ponto de controle conhecido. Use o GPS para orientação, sem precisão de locação ou conferência topográfica.

O GPS é opcional e funciona em primeiro plano. Sair da tela interrompe o acompanhamento. Leituras com 30 segundos ou mais e posições a mais de 250 m dos limites retangulares da planta são recusadas. Somente os pontos associados a registros salvos entram no histórico compartilhado. A exportação JSON inclui posições registradas e exclui vínculos privados de anexos e ortofotos. Para sincronizar, use a mesma conta e o mesmo empreendimento com acesso à internet na web e no Android.

## Metas por quantidade ou percentual

Em **Planejamento → Novo compromisso**, selecione o serviço e o período. Em **Meta do compromisso**, preencha **Quantidade** ou **Percentual**. O outro campo acompanha a digitação. Para um serviço de 500 m, 20% equivalem a 100 m e 125 m equivalem a 25%. A vírgula e o ponto são aceitos como separadores decimais.

O quantitativo total do serviço representa 100%. Se já houver 125 m reservados em outro período, **Usar saldo** preenche os 375 m restantes, equivalentes a 75% do total. Uma reprogramação também respeita o limite do compromisso de origem. O aplicativo grava a quantidade física, preserva as medições e recalcula o percentual exibido sobre o total vigente. A equivalência acompanha a agenda, o detalhe do compromisso, a Ordem do dia e o CSV semanal. Alterações da meta e das datas ficam bloqueadas quando o período já tem produção informada.

## Diário, execução avulsa e anexos

1. Entre na conta e selecione o empreendimento. Em **Diário de obra → Nova execução avulsa**, preencha a atividade e a data. É possível começar mesmo sem desenhos, trechos ou serviços. Local, equipe, observações e a medição com unidade são opcionais. A execução avulsa mantém as metas físicas, a planta, o cronograma e o PPC dos trechos inalterados.
2. Para uma avulsa, lance o consumo de cada recurso com unidade e preço opcional. O **Gasto total** substitui a soma dos recursos na estimativa. Deixe em branco para usar essa soma. Um zero informado é um gasto declarado de zero. Para medir uma meta de serviço, escolha **Com trecho**.
3. Use **Tirar foto**, **Galeria** ou **Documento ou ART**. Selecione a classificação de cada arquivo. Também é possível usar **Adicionar anexos** no histórico, mesmo depois da conferência. Busque pelo nome do arquivo, tipo, atividade, equipe ou local. Oito arquivos por registro, até 10 MB cada. Formatos aceitos são JPG, PNG, WebP, PDF, DOCX, XLSX e PPTX. A classificação ART serve para arquivar o documento fornecido. Não emite ou valida uma ART.
4. Confira o registro e aprove ou rejeite. Só os aprovados entram em **Painel da obra → Consumo e custo da execução**. Uma limpeza de 4,5 horas a R$ 87,00 por hora entra com R$ 391,50. Se for informado um gasto total de R$ 500,00, o lançamento entra com R$ 500,00.

### Como interpretar o painel

O avanço aprovado de um serviço multiplica o respectivo orçamento e cada quantidade prevista de recurso. O preço do serviço tem prioridade sobre a soma dos insumos. Se o trecho tiver preço global e vários serviços, seu valor entra quando todos atingirem a meta. Para acompanhar o custo parcial desse trecho, detalhe os preços por serviço. O painel identifica subtotais incompletos e dados sem preço.

**Lançado** reúne quantidades de uso registradas nos serviços e recursos das avulsas aprovadas. **Despesas registradas** representa o valor incorrido informado separadamente em Custos e despesas. O painel mantém os três indicadores separados para evitar dupla contagem. Os preços atuais da obra servem de base às estimativas. Para conferir desembolsos, use os pagamentos registrados.

## Galaxy Tab S6 e versão web

Instale o APK assinado, abra o Manny e entre com a mesma conta da versão web 5.1. Selecione a mesma obra. A conexão com a internet é necessária. Hoje, Diário e o painel consultam a revisão ao retornar ao primeiro plano e a cada 45 segundos enquanto ativos, sem formulários em edição. O ícone **Atualizar obra** permite conferir imediatamente a versão salva. Se outra pessoa salvar durante o envio, o sistema tenta reaplicar apenas o acréscimo ao diário na revisão mais recente e reconfere metas e saldo. Diante de conflito incompatível, a versão mais recente é preservada.

O banco mantém as avulsas em `data.standaloneEntries` e as medições em `data.entries` na mesma revisão para preservar a leitura em versões antigas. O cliente 5.1 reúne as duas listas ao abrir. As versões antigas não exibem as avulsas. Os anexos ficam no bucket privado `manny-files`, em pastas da conta e da obra. O aplicativo verifica os bytes pelo SHA-256. O backup JSON traz os nomes dos anexos, sem copiar os arquivos privados. Um envio interrompido antes de salvar a revisão pode deixar um arquivo privado sem vínculo. A tentativa seguinte no mesmo formulário reutiliza o envio confirmado.

Veja [compilação e assinatura do Android](android/README.md) para gerar atualizações. O APK inclui a interface compilada e recebe os dados de gestão pela nuvem. Alterações de código exigem atualização do APK.

## Trechos e metas de execução

O **trecho** identifica o local da obra. Cada **serviço** nesse local tem sua própria meta, unidade, equipe, prazo, medições e custos. A importação de desenhos disponibiliza os objetos na planta. Só a equipe define e salva os trechos. Eixos, cruzamentos e nomes de camadas não criam trechos.

### Definir o trecho na planta

1. Abra **Quantitativos → Novo trecho**. O atalho **Trechos e execução → Definir trecho na planta** usa o mesmo cadastro. Se a obra estiver vazia, use **Importar projeto** e confira as camadas.
2. Em **Projeto de origem**, escolha o arquivo e confira a revisão. Busque a camada ou o tipo do objeto. Trabalhe com um arquivo, uma camada e um tipo por seleção.
3. Toque nos polígonos, linhas ou pontos disponíveis na planta ou marque os itens na lista. Use **Enquadrar seleção** para verificar os limites. O lápis renomeia o objeto só nesta obra e conserva o identificador CAD.
4. Em **Conferir trecho**, informe o **Nome do trecho** e, se quiser, a **Rua ou setor**. Confira a quantidade de objetos, a área em m², a extensão em m ou a contagem em unidades. O cálculo considera cada objeto inteiro. Contornos separados mantêm seus limites.
5. Para cadastrar apenas o local, deixe **Incluir o primeiro serviço** desmarcado. Para começar com uma meta, marque essa opção, escolha a disciplina e confira a quantidade e as conversões. Marque a caixa de confirmação e use **Salvar trecho**.

Por exemplo, marque dois polígonos da camada `POLIGONO-RUAS` e salve o conjunto como **Acesso principal**. A ficha registra os objetos, a camada, o arquivo, a revisão e a quantidade original. Objetos reservados por outro trecho ficam identificados na lista. O Manny verifica duplicidade, sobreposição de extensões e contornos sobrepostos ou aninhados antes de salvar.

### Ordenar e marcar as datas

O trecho salvo em **Quantitativos** aparece na planta, no orçamento e no cronograma mesmo antes de receber um serviço. Use as setas para subir ou descer uma posição. Toque no número entre as setas para ir diretamente a outra posição. O código identifica o trecho. Assim, T02 pode ser o primeiro a executar e continua sendo T02.

Em **Planejamento → Programar por trecho**, preencha somente a data prevista de cada linha e use **Salvar datas**. A sequência acompanha a ordem que a equipe escolheu. Ao mover um trecho, sua data continua vinculada a ele. Para retirar uma data, use o X da linha e salve as datas. A exportação CSV inclui a ordem, o código, o nome, a quantidade, a unidade, a camada e a data gravada.

O painel resume as datas previstas. Em **Hoje** aparecem os trechos marcados para a data em consulta. A programação semanal detalhada é opcional. Definir uma data mantém os compromissos e as medições independentes.

### Estimar o orçamento

Em **Quantitativos**, abra o trecho e clique em **Orçar trecho**, ou escolha **Orçamento** no menu. Há duas formas de estimar o custo.

- **Pelo quantitativo** multiplica a medida original do trecho pelo preço unitário informado, com a fonte da cotação opcional.
- **Por serviço** usa a meta e a unidade de cada serviço. Havendo um preço unitário, a estimativa usa esse preço. Sem tarifa, o sistema usa os recursos orçados do serviço, quando disponíveis.

Apenas o método escolhido entra no total de cada trecho. Os preços de outra unidade ficam fora da conta. Itens sem cotação ou com orçamento incompleto deixam a estimativa parcial. A exportação CSV considera o que está salvo. Nenhuma estimativa registra consumo, medição, pagamento ou despesa.

### Adicionar serviços e acompanhar o avanço

- Selecione o trecho e use **Adicionar serviço**. Escolha a disciplina e, quando houver mais de uma etapa na mesma disciplina, dê um nome diferente a cada uma. Informe o responsável e o prazo, se disponíveis.
- Para aproveitar a medida original, marque **Usar a quantidade da seleção**. Para uma meta distinta, informe a quantidade e a unidade. Confira a meta e escolha **Salvar serviço**. No mesmo trecho, a pavimentação pode usar a área selecionada em m² e a drenagem pode ter uma meta própria em metros.
- Use **Medir no projeto** para vincular um levantamento ao serviço. Em **Quantitativos**, confira o destino, os objetos e as dimensões. Em **Conferir meta → Revisar objetos da meta**, consulte a memória de cálculo. A substituição de uma meta vinculada fica bloqueada com execução aprovada ou em conferência e precisa respeitar os compromissos planejados.
- Em cada serviço, use **Planejar execução**, **Registrar execução**, **Diário**, **Recursos** e **Custos**. A ficha separa o avanço aprovado das quantidades em conferência. Com vários serviços, mostra também o orçamento e o custo incorrido do trecho inteiro.

### Encontrar, renomear e preservar trechos

Busque por código, nome, via ou serviço e filtre por disciplina. **Localizar na planta** enquadra o trecho. **Renomear trecho → Salvar nome** atualiza o nome e a rua ou setor de todos os serviços vinculados. A geometria, os identificadores, as metas, os compromissos, as medições e os custos permanecem registrados.

Ao abrir uma obra de versão anterior, os trechos existentes continuam disponíveis com seus lançamentos. Sugestões automáticas sem uso ficam preservadas em **Eixos antigos sem uso**. A seleção de Quantitativos tem prioridade sobre o eixo antigo na planta. Medir um serviço em outro desenho preserva os limites físicos já definidos. É possível renomeá-los e incluir novos serviços sem redesenhar o trecho. Quando aparecer um aviso de quantidade a conferir, use **Definir meta** e confirme quantidade e unidade antes de planejar ou registrar a execução.

### Desenho manual

Na **Planta da obra**, use **Desenhar outro trecho**, marque pelo menos dois pontos e escolha **Concluir**. Preencha os dados do trecho e salve. Para corrigir uma linha cadastrada, use **Ajustar traçado**. Arraste os vértices, insira pontos ou remova o ponto selecionado. As setas e Shift + setas também movem os pontos. Salvar atualiza o traçado de gestão e sua extensão quando há escala. O desenho original, a meta e os lançamentos são preservados. Confira se a nova extensão exige revisão da meta.

## Empreendimentos e projetos

1. Entre com a mesma conta em cada aparelho. A tela **Empreendimentos** permite pesquisar por nome, cidade ou código. Confira o horário de gravação e o código antes de abrir ou excluir obras com nomes iguais. Uma nova inclusão com nome repetido pede confirmação.
2. A última obra ativa aberta fica selecionada neste navegador e endereço por usuário. Em outro endereço ou aparelho, o Manny abre a obra ativa gravada mais recentemente. Selecione **Jardins de Évora · Demo** para voltar aos dados ilustrativos.
3. Em **Projetos e arquivos**, use **Editar cadastro** para nome e localização. A importação só é gravada depois da conferência e da confirmação. Uma prévia iniciada na demonstração permite entrar na conta e criar uma obra com os desenhos selecionados. A obra começa sem os trechos e medições fictícios.
4. As operações confirmadas são gravadas na nuvem. **Salvar** e **Salvar projetos** solicitam uma nova gravação da obra aberta. Aguarde a confirmação antes de fechar. Se a conexão cair, atualize a lista antes de repetir uma inclusão. Se outra sessão gravar primeiro, reabra a versão salva e confira os dados antes de refazer sua alteração.
5. Para retirar uma obra inteira da lista ativa, use **Excluir empreendimento**. Em **Empreendimentos → Lixeira → Restaurar**, recupere a obra com seus registros.

### Desenhos, vínculos e lixeira

Em **Projetos e arquivos**, **Excluir** envia o desenho e suas revisões para a **Lixeira de projetos**. Use **Restaurar** para recuperar o conjunto. As duas lixeiras preservam os originais privados. Nenhuma dessas ações apaga fisicamente os arquivos.

- O desenho que define um trecho por seleção fica protegido contra exclusão e substituição, mesmo sem serviços. Para comparar outra revisão, mantenha o original e importe o novo desenho com outro nome.
- Um desenho usado em um quantitativo adotado também fica protegido contra exclusão. A revisão é bloqueada se alterar ou remover objetos usados no levantamento.
- Quando o desenho tiver apenas vínculos antigos com eixos, confira a solicitação de desvinculação antes de excluir. Os traçados e registros permanecem na obra. Na restauração, os vínculos só retornam se os traçados continuarem compatíveis.

Evite editar a obra em versões antigas que desconheçam o cadastro compartilhado de trechos ou as lixeiras.

## Rotina de campo

1. Em **Projetos e arquivos**, importe a base e revise os avisos de cada desenho. No celular ou tablet, **Mais** abre o menu completo.
2. Em **Quantitativos**, confira os objetos, salve cada trecho e ordene a sequência de execução. Use o CSV de **Quantitativos** para conferência.
3. Em **Planejamento**, informe as datas previstas no cronograma. Se desejar detalhar os serviços, crie um compromisso semanal com meta, responsável e capacidade por dia. Informe o pré-requisito ou o motivo de um impedimento. O calendário considera dias corridos. Uma reprogramação preserva a meta encerrada e o motivo da transferência do saldo.
4. Em **Hoje**, escolha a data e a equipe. Confira conflitos de agenda, materiais e equipamentos. Imprima em A4 ou salve em PDF pelo navegador. Confira o saldo reservado de cada serviço do trecho.
5. Registre a execução e aprove ou rejeite as medições no **Diário de obra**. O PPC é o percentual de compromissos cumpridos entre os que terminaram na semana antes de hoje. O cálculo usa a data de execução e a quantidade aprovada. As pendências consomem saldo sem gerar avanço aprovado.
6. Use **Recursos** para manter o consumo e o estoque. O planejamento estima a demanda proporcional à meta por executar, considerando primeiro os compromissos anteriores em aberto. Em **Custos e despesas**, acompanhe o incorrido e a previsão final.

Projetos sem programação continuam válidos. A agenda e as memórias ficam no documento da obra, com a mesma verificação de revisão. A demonstração de quantitativos é isolada da obra e descartada ao sair. Os dados de projetos reais não são migrados nem reclassificados automaticamente.

## Origem e limites do levantamento

A leitura local de DWG aceita contornos REGION simples e horizontais de uma face, sem furos, com retas ou arcos compatíveis. Usa os textos para sugerir identificações e a contenção em planta para sugerir quadras. As áreas públicas e os elementos sem identificação exigem conferência. A geometria dos objetos proprietários do Civil 3D pode estar ausente.

A medida de tubos representados por duas linhas paralelas compatíveis usa um eixo horizontal **estimado**. A proximidade de um trecho não recorta as geometrias. O cálculo considera o objeto todo. Conversões para área ou volume dependem da largura, espessura e fator informados pelo usuário. A área é a projeção horizontal bruta dos contornos. Confira recortes e ilhas internas. Serviços do mesmo trecho podem compartilhar a seleção original.

**Autodesk APS** verifica a configuração do servidor e testa a autenticação sem enviar desenhos. O envio de DWG ou ZIP é uma ação separada por arquivo. A consulta retorna vistas e propriedades, com correspondência por identificador quando disponível. Não há garantia de reconstrução dos objetos de autoria do Civil 3D. Veja [configuração, limites e testes](docs/aps.md).

## Funcionalidades

- Planta SVG humanizada de demonstração, seleção de trechos e lotes, zoom, arraste e visualização técnica.
- Definição manual de trechos por objetos selecionados na planta, com identificação compartilhada entre serviços.
- Leitura local de geometria 2D em DWG, histórico de revisões, originais privados e consulta opcional de propriedades pela Autodesk.
- Desenho manual e ajuste de traçados, cadastro de serviços, responsáveis, prazos e impedimentos.
- Diário com execução informada, aprovação/rejeição e histórico.
- Materiais, mão de obra, equipamentos, serviços, custos indiretos e reservas por trecho.
- Recursos planejados, utilizados, estoque reservado e saldo a comprar.
- Classificação de objetos CAD na importação, com justificativas, ajustes manuais e escolhas reutilizáveis por projeto.
- Alertas de quantitativos pendentes, serviços sem recursos e cadastros incompletos.
- Despesas incorridas, pagamentos e saldo a pagar sem duplicação de custo.
- Orçamento estimado por trecho, recursos orçados, custo incorrido, estimativa para concluir e previsão final.
- Filtros por rua e trecho, relatório CSV e cópia de segurança em JSON.
- Login por e-mail/senha, projetos privados em Supabase e originais DWG de até 50 MB e outros arquivos de até 10 MB.
- Layout responsivo e manifesto para adição à tela inicial.

## Dados e estimativas

A demonstração `Jardins de Évora` contém dados e planta fictícios e fica apenas no navegador. Projetos reais começam vazios, vinculados à conta autenticada. Os arquivos de produção não acompanham este repositório.

Recursos orçados = soma de quantidade planejada × preço unitário de cada recurso.
Custo para concluir = soma de max(0, quantidade planejada − utilizada) × preço unitário.
Previsão final = despesas incorridas + custo para concluir.
O estoque reduz a necessidade de compra sem alterar o custo de execução restante. Atualizar consumo e despesas é necessário para uma previsão coerente. Não há previsão de fluxo de caixa nesta versão. Os preços são informados pelo usuário.

O avanço global é ponderado pelos recursos orçados dos serviços com quantidade conferida e peso positivo. O painel informa a cobertura quando parcial. Unidades físicas diferentes são mantidas separadas. Só medições aprovadas alteram o avanço. Registros acima da quantidade prevista são rejeitados.

## Importar e revisar projetos

1. Abra uma obra em **Projetos e arquivos → Importar projetos**. Selecione um ou mais desenhos da mesma obra. A demonstração permite conferência local sem gravar dados.
2. Revise a ordem e a disciplina sugeridas pelo nome do arquivo e pelas camadas. A fila prioriza o urbanístico e depois o sistema viário. A primeira seleção aceita fixa o referencial métrico. A leitura local acontece em um arquivo por vez, em segundo plano.
3. Confira a unidade, as dimensões, os avisos e a posição da geometria. Examine a lista por camada e ajuste os objetos individuais. Confira quais objetos serão exibidos como referências, lotes ou eixos.
4. Use **Próximo arquivo** para sobrepor outra disciplina. A prévia usa a transformação da base. Desenhos com referência declarada incompatível ou sem interseção entre as extensões são bloqueados. Não há rotação, translação corretiva ou reprojeção automática. O sistema não certifica o alinhamento. Se o arquivo não declarar projeção, confirme-a na fonte.
5. Use **Revisar conjunto → Salvar na obra**. Somente essa confirmação grava os originais privados e depois atualiza o projeto em uma transação de revisão otimista. O upload dos arquivos é separado da gravação do projeto. Em caso de falha, arquivos privados podem permanecer sem vínculo. Na mesma janela, o reenvio pula as partes já confirmadas.
6. Abra **Trechos e execução → Definir trecho na planta** e confira a origem dos objetos antes de marcar a seleção. Quando houver várias disciplinas sobrepostas, filtre pelo arquivo e pela camada.
7. Em **Planta da obra → Camadas**, filtre por arquivo, categoria ou camada. Toque numa geometria para ver sua origem e propriedades. Em **Infraestrutura próxima**, ajuste o raio de busca em planta e confira conflitos entre trechos. Os vínculos sugeridos não alteram quantidades, custos ou medições.

### Formatos e limites

- **DWG** de até 50 MB. O leitor local usa o espaço de modelo, linhas, arcos, círculos, polilinhas compatíveis e blocos suportados. Textos internos sugerem nomes de lotes e áreas. Símbolos de drenagem podem aparecer como pontos de inserção. Objetos especiais do Civil 3D, regiões ACIS, sólidos, Xrefs e outras entidades podem ficar ausentes. Confira o relatório de omissões e complemente com LandXML. A leitura não executa comandos no AutoCAD ou Civil 3D.
- **LandXML** de até 10 MB. Lê alinhamentos, parcelas, PlanFeatures com CoordGeom, redes com tubos e estruturas compatíveis, linhas, arcos e clotóides. Os pontos Norte/Este são convertidos para X/Y. Dados dimensionais sem unidade ficam sinalizados. Cotas, estacas e propriedades são preservadas quando disponíveis. Superfícies, perfis, cálculos hidráulicos e volumes ficam fora desta versão.
- **DXF ASCII** de até 10 MB. Confirme as unidades e o uso de cada camada. A leitura cobre entidades básicas e blocos internos com escala uniforme e rotação. Textos, malhas, blocos incompatíveis e objetos proxy podem ficar de fora.
- **RVT e ZIP** de até 10 MB entram por **Guardar originais**. RVT fica como documento. Para ZIP, selecione o desenho principal. A tradução do pacote e a consulta de propriedades usam a [integração opcional APS](docs/aps.md). Requer configuração no servidor e confirmação de envio. Não é necessária para a importação local de DWG.
- **Capacidade** de 100.000 vértices por DWG, 50.000 por DXF ou LandXML, 5.000 por geometria e até 3.000 eixos, 3.000 lotes e 12.000 referências por projeto. Tempo máximo de leitura de 60 segundos no DWG e 15 segundos no DXF ou LandXML. O limite de tamanho não garante memória suficiente no dispositivo.
- **Medições** em planta XY. Áreas estimadas a partir de contornos discretizados exigem conferência. A tolerância de corda para representação de curvas é de 1 cm antes de eventuais transformações de blocos. Confira cruzamentos, desníveis e lacunas na fonte antes de registrar a execução.

### Revisões e histórico

No campo **Tratamento do arquivo**, selecione a revisão anterior para comparar. Geometrias ausentes na nova seleção deixam de aparecer na planta após confirmação. O original anterior permanece arquivado. Respeite as [proteções dos desenhos vinculados](#desenhos-vínculos-e-lixeira). Em obras anteriores, a revisão também é bloqueada se um eixo vinculado a um trecho desaparecer ou mudar de traçado, sentido ou estaqueamento. As fichas de execução e seus vínculos financeiros não são recriados. Use **Ler outras camadas** para acrescentar elementos do mesmo DWG. A importação é bloqueada se a nova leitura alterar a seleção que define um trecho.

Os objetos privados maiores que 10 MB são guardados em partes de até 6 MiB. O download recompõe os bytes e confere a assinatura SHA-256 do arquivo original. Não há migração de banco nessa atualização. A cópia JSON preserva a gestão, mas não transporta os arquivos originais.

## Desenvolvimento

Com Node.js 24, execute `npm ci`, configure `.env.local` a partir de `.env.example` e execute `npm run dev`.

- `npm test` verifica cálculos, medições, importação e exportação.
- `npm run build` compila a versão de produção com Vite em `dist/`.

`VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` são valores públicos de cliente. Não usar chaves secretas ou service_role no frontend.

## Banco de dados e publicação

O Supabase usa a tabela isolada `public.manny_projects`, RLS por proprietário, controle de revisão otimista e o bucket privado `manny-files`. Aplique `db/schema.sql` e, em seguida, `db/storage-guards.sql` para isolar também os anexos quando houver políticas de armazenamento de outros aplicativos. Banco de gestão Évora reaproveitado, sem alterações às tabelas preexistentes.

Na Vercel, o projeto `manny-obras` usa `npm run build` com saída em `dist`. Configure as duas variáveis públicas para cada ambiente. Proteção de implantação da conta preservada.

A [primeira versão](https://manny-obras.vercel.app) usa o [repositório no GitHub](https://github.com/FrancoEvora/evo). O conteúdo anterior do EVO foi preservado na branch `backup/evo-antes-manny-2026-12-07`, antes da substituição autorizada pelo Manny Obras. O histórico anterior também é mantido como ancestral do novo código.

## Verificações

Execute `npm test` para verificar leitura binária DWG, LandXML, DXF, classificação, compatibilidade espacial, revisões, partes do original, seleção e renomeação de trechos, metas por serviço, proteção dos desenhos, lixeiras, compatibilidade com obras anteriores, consulta de infraestrutura, gestão da obra e contrato APS com serviços simulados. Os testes do repositório usam dados sintéticos. Os exemplos de LandXML e DXF ficam no guia de importação.

## Recursos sugeridos por etapa

Em **Recursos → Adicionar recurso**, a disciplina do serviço abre uma lista de materiais, mão de obra, equipamentos, serviços e indiretos. Escolha a solução de execução, filtre por etapa/categoria ou pesquise. Há listas para rede pluvial enterrada, drenagem superficial, terraplenagem, pavimento asfáltico, intertravado, energia subterrânea/iluminação e paisagismo.

O botão **Usar** preenche nome, categoria, unidade e etapa. Quantidade, preço e fornecedor ficam em branco para conferência. Consumo e estoque iniciam em zero. Selecionar outra sugestão limpa esses valores para não transportar orçamento de um insumo para outro. Mudar o trecho de um novo cadastro sugerido também limpa esses dados. Recursos já cadastrados são sinalizados, sem impedir especificações distintas. A edição de um recurso existente mantém seus registros e não oferece substituição automática pelo catálogo.

O catálogo serve como referência inicial de planejamento. Confira as especificações do projeto, as composições de custos e o dimensionamento de engenharia antes de fechar o orçamento. Não calcula diâmetros, volumes, espessuras, produtividade ou preços. Alternativas e itens condicionais estão indicados nas notas. Confira o escopo de fornecimento e locação para evitar duplicar material, frete, água e operadores. Os recursos também aceitam kg, t, L e viagem. A etapa e a referência da sugestão ficam no registro e na cópia de gestão.

As referências de apoio para drenagem e asfalto são rodoviárias. Confira a aplicabilidade de cada uma à obra urbana.

- [DNIT 023/2024–ES, bueiros tubulares de concreto](https://www.gov.br/dnit/pt-br/assuntos/planejamento-e-pesquisa/ipr/coletanea-de-normas/coletanea-de-normas/especificacao-de-servico-es/dnit_023_2024_es.pdf)
- [DNIT 031/2024–ES, concreto asfáltico, com errata](https://www.gov.br/dnit/pt-br/assuntos/planejamento-e-pesquisa/ipr/coletanea-de-normas/coletanea-de-normas/especificacao-de-servico-es/dnit_031_2024_es_com_incorporacao_da_errata-1.pdf)

## Classificação na importação e planejamento

A opção **Filtrar elementos por camada** na prévia de DWG, LandXML e DXF atua apenas na classificação dos objetos a importar. O classificador local considera o tipo exportado, o nome do elemento ou da camada e o fechamento geométrico. A definição de cada trecho acontece depois, por escolha da equipe.

- Eixos explicitamente identificados e alinhamentos LandXML podem ser classificados como eixos viários. Confira alinhamentos com nome genérico. Nomes de redes ou bordas prevalecem sobre a palavra “eixo”. Contornos fechados em camadas de eixos são excluídos para revisão, salvo indicação de rotatória.
- Parcelas e camadas de lotes entram como lotes somente com contorno fechado. Áreas verdes, APP, lazer, perímetros, bordas, quadras e redes reconhecidas entram como referências.
- Geometrias identificadas como cotas, carimbo, anotações, curvas de nível e outros elementos de apresentação ficam fora da seleção. Elementos sem função reconhecida também ficam fora, com motivo e aviso de revisão. Continuam disponíveis para seleção manual. Entidades não suportadas pelo parser continuam apenas no original, acompanhadas dos avisos de leitura.
- O mapa enquadra apenas os elementos selecionados. A prévia mostra contagens e motivos, permite busca por camada/elemento, mudança manual de finalidade, desmarcar tudo ou desativar o filtro por camada.
- Escolhas manuais de camadas DWG e DXF podem ser guardadas **no mesmo projeto**, com opção de não guardar ou de não reutilizar classificações anteriores. Regras reutilizadas são sinalizadas para revisão. Não existe treinamento global nem compartilhamento entre projetos.
- Arquivo original integral, hash e metadados de origem são preservados. O resumo da seleção acompanha a importação. Cada geometria traz sua finalidade e o motivo. Ao sobrepor uma disciplina, o projeto mantém a base anterior. Substituições de uma revisão exigem confirmação explícita.

Em **Visão geral** e **Recursos**, o painel **Próximos passos do planejamento** detecta quantitativos de serviços a conferir, serviços sem recursos, recursos com quantidade/preço zero e falta de fonte/data de preço. Cada indicação abre o formulário correspondente. O cadastro de um recurso novo traz as sugestões da disciplina do serviço. Na página Recursos, as indicações respeitam o filtro de trecho/rua. Esses diagnósticos não comprovam que um orçamento está completo nem criam quantidades ou preços.
