# Manny Obras 5.8.0 no Android

O aplicativo híbrido inclui a interface web compilada no APK. A conta, os empreendimentos e os anexos privados usam o projeto Supabase da compilação. É preciso ter internet para entrar, consultar e salvar na nuvem. Abra a mesma obra e toque em **Atualizar obra** para obter as mudanças salvas no outro aparelho. Enquanto o aplicativo estiver aberto, conclua o lançamento antes de alternar de dispositivo.

No Galaxy Tab S6, mantenha o Android System WebView atualizado. Abra o APK assinado para instalar. O Android pode solicitar permissão de instalação para o aplicativo que abriu o arquivo. Use a mesma conta da versão web. No diário, **Tirar foto** aciona a câmera do tablet e **Documento ou ART** abre o seletor do Android. A câmera precisa gerar um JPEG de até 10 MB. O seletor também aceita arquivos de provedores de armazenamento instalados. Os downloads pedem uma pasta de destino e as ordens de serviço usam o diálogo de impressão do sistema.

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

## Teste de rua

Em **Hoje** ou **Empreendimentos**, localize a obra fictícia e toque em **Testar na rua**. Autorize localização precisa e câmera. Na calçada, mantenha o tablet na horizontal e aponte ao longo da via. Se necessário, use **Ajustar à rua**, mire o centro da pista à distância sugerida e toque em **Alinhar aqui**. Pare no mesmo lugar durante o alinhamento. **Simular sem GPS** usa uma posição fixa fictícia. **Ver planta** fecha a câmera e encerra a leitura de sensores.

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

## Manny Vision

O modo automático vem ligado. Com uma planta georreferenciada, o Vision consulta a posição ao abrir o guia, mesmo antes de usar a câmera. Autorize a localização precisa durante o uso. Fora da área, a simulação usa os traçados da obra selecionada. Por exemplo, em Uberlândia, abra o Parque das Árvores, em Monte Carmelo, e examine o trajeto sem mudar o fuso da planta. Se decidir usar a câmera, a imagem é local e a posição é simulada. Essa posição não serve para registrar a execução.

Ao ativar o vídeo, autorize a câmera enquanto o aplicativo estiver em uso. Para mudar essa escolha, abra **Configurações → Aplicativos → Manny Obras Campo → Permissões → Câmera**. A câmera também pode ser solicitada ao tirar uma foto do diário. A galeria e o seletor de documentos funcionam independentemente dessa permissão.

Selecione o arquivo da disciplina em **O que mostrar**. No modo **Projeto**, abra **Ferramentas → Camadas e opacidade → Camada CAD** para isolar uma camada. No modo **Guia**, use **Mostrar rede e vias próximas** para incluir ou ocultar o entorno do alvo.

Use a lente traseira. A sobreposição serve para orientação visual. Faça a calibração com pontos de controle da obra, confira um ponto independente e repita o ajuste ao mudar de posição ou enquadramento. Metal, veículos e equipamentos podem desviar a bússola. A estimativa do campo de visão depende dos metadados da lente e pode variar com o recorte do vídeo. Uma referência relativa pode derivar com o tempo. Use os instrumentos topográficos adequados para locação e verificação de cotas.

O vídeo é solicitado sem áudio e limitado ao documento local do aplicativo. Ao passar para outro aplicativo, a ponte interrompe os sensores e sinaliza a parada do vídeo. Ao retornar, confira o modo ativo e aguarde uma leitura nova antes de usar o guia.

## Localização e ortofotos

Ative a localização do tablet. Ao pedir sua posição no Manny, escolha se deseja permitir o acesso enquanto o aplicativo estiver em uso. O Android pode oferecer localização aproximada ou precisa. Para conferir a posição sobre a planta, prefira **Precisa** e confira a margem de erro exibida. A leitura do tablet serve de orientação em campo. Para locação de obra, use a referência topográfica do projeto.

O aplicativo pode ser usado sem conceder a permissão. Para mudar uma escolha anterior, abra **Configurações → Aplicativos → Manny Obras Campo → Permissões → Localização**. Ao sair para outro aplicativo, inclusive a câmera, o acompanhamento é interrompido. Ao retornar ao Manny, confira a leitura atual. Em modo manual, solicite a posição novamente.

Para usar uma ortofoto, confira o sistema de coordenadas e o fuso UTM da planta. Escolha a imagem pelo seletor de arquivos do Android. Se houver um arquivo de posição, como `.jgw`, `.pgw`, `.tfw` ou `.wld`, escolha-o no campo separado. Se o provedor não exibir o arquivo de posição, copie-o para a pasta Downloads do tablet e abra essa pasta no seletor.

## Instalação independente no tablet

A distribuição **Manny Obras Campo** usa o pacote `br.com.evora.mannyobras.campo` e uma autoridade de câmera própria. Ela pode conviver com o Manny Obras 2.5.0 mesmo sem a antiga chave de assinatura. Entre novamente na mesma conta para recuperar as obras salvas na nuvem. A demonstração e os formulários ainda não gravados ficam no aplicativo anterior.

## Compilação

Use Linux com Bash 4+, Python 3, zip, JDK 17, Node.js compatível com o projeto e Android SDK com a plataforma 35 e Build Tools 35.0.0. No diretório raiz, defina `ANDROID_HOME`, `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` no ambiente de compilação. Use somente a chave pública do mesmo projeto Supabase da versão web. Nunca inclua credenciais de servidor no cliente.

```bash
npm ci
npm run build
MANNY_ANDROID_VARIANT=campo bash android/build.sh /tmp/Manny-unsigned.apk
```

O script copia a distribuição em uma pasta temporária, valida os tipos de arquivo e gera o domínio permitido a partir do bundle. Ele aceita `ANDROID_JAR` e `BUILD_TOOLS` para locais alternativos do SDK. Para testar uma compilação isolada sem configuração de nuvem, use `MANNY_ANDROID_ALLOW_DEMO=1` apenas em desenvolvimento.

Assine com a chave de distribuição mantida pela empresa. Informe o caminho em `KEYSTORE` e use a senha solicitada pelo assinador. Guarde a chave e a senha fora do repositório.

```bash
tools="$ANDROID_HOME/build-tools/35.0.0"
apk=/tmp/Manny-Obras-Campo-5.8.0.apk
"$tools/apksigner" sign --ks "$KEYSTORE" --out "$apk" /tmp/Manny-unsigned.apk
"$tools/apksigner" verify --verbose --print-certs "$apk"
"$tools/zipalign" -c 4 "$apk"
"$tools/aapt2" dump badging "$apk"
```

Para atualizar **Manny Obras Campo**, mantenha `MANNY_ANDROID_VARIANT=campo` e sua chave de assinatura. Omitir a variável gera o pacote original `br.com.evora.mannyobras`, cuja atualização exige a chave da versão 2.5.0. Incremente o `versionCode` e recompile quando a interface mudar. Os dados compartilhados são atualizados pela nuvem, enquanto as novas versões da interface exigem a instalação do APK atualizado.

## Isolamento e conferência

A página é servida internamente por HTTPS em `appassets.androidplatform.net`. Apenas arquivos locais podem executar scripts. O cliente acessa o domínio específico da obra no Supabase. A integração Autodesk permanece desativada no tablet. O APK delega fotos do diário ao sistema com acesso temporário a uma foto, usa o seletor do sistema para as importações e exportações e autoriza somente vídeo no visor local. A interface Android fornece `MannyAndroid.saveFile(nome, tipo, base64)` e `MannyAndroid.printDocument()`.

O manifesto declara `INTERNET`, `CAMERA`, `ACCESS_COARSE_LOCATION` e `ACCESS_FINE_LOCATION`. A lista de permissões exclui o microfone. O GPS é opcional. A origem local é conferida antes de conceder acesso a `navigator.geolocation.getCurrentPosition` e `watchPosition`. O WebView não memoriza a decisão de acesso ao site. Em `onStop`, o Android sinaliza `manny-background` para que a interface interrompa a leitura com `clearWatch`, desabilita a localização do WebView e pausa a página. Em `onStart`, a página local recebe `manny-foreground` após a reativação da geolocalização do WebView. O Vision pode então solicitar uma leitura atual. A camada nativa não solicita localização por conta própria. Não há permissão nem serviço para rastreamento em segundo plano.

Antes de distribuir uma nova versão, confira no aparelho em retrato e paisagem o login, a abertura de um empreendimento de teste, o registro com foto e ART, a aprovação, o painel de consumo, o download do PDF e a impressão. Atualize a mesma obra na web para conferir o lançamento. Edite na web e atualize no tablet para confirmar o caminho inverso.

Abra o aplicativo e confira que a tela inicial não exige localização. Ao abrir o Vision, teste a recusa, a permissão aproximada, a precisa e o GPS desligado. Confira a navegação em uma obra georreferenciada e a simulação em outro fuso, sem alteração do projeto. Interrompa o teste mudando para outro aplicativo. Ao retornar, confira que nenhuma posição anterior é tratada como nova. Verifique a importação da ortofoto e de seu arquivo de posição.


### Verificação da câmera e dos sensores

- Confira a abertura da obra sem pedido de câmera. Teste recusa, reativação nas configurações, captura do diário e seleção da galeria. Verifique que a solicitação de câmera e GPS em sequência não perde callbacks.
- Teste o visor com o tablet em retrato e paisagem e confira a orientação em um alinhamento conhecido. Mude de aplicativo e verifique que o indicador da câmera se apaga.
- A interface `MannyAndroid.visionSensors(true)` inicia eventos `manny-orientation` enquanto o documento local está visível e a câmera está autorizada. Passe `false` ao sair. Os vetores `right`, `up` e `forward` trazem as bases da câmera traseira na orientação atual da tela. Com `absolute=true`, o referencial é leste, norte magnético e vertical. Com `absolute=false`, só a vertical tem referência física. A precisão categórica `accuracy` vai de 0 a 3 e `headingAccuracy` usa graus ou `null`.
- `visionFov(videoWidth,videoHeight)` estima o ângulo horizontal em graus para o quadro bruto, ou retorna 0. `visionDeclination(latitude,longitude)` calcula a declinação no modelo geomagnético local do Android em graus, com sinal positivo a leste, ou retorna uma string vazia. A precisão do modelo depende da versão do sistema e da data.
