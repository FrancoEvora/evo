# Integração Autodesk do Manny Obras

## Leitura no dispositivo

Na [central de importação](../README.md#importar-e-revisar-projetos), cada arquivo é processado em um worker próprio. O leitor DWG usa [acad-ts](../public/acad-ts-LICENSE.txt). O caminho local não usa credenciais ou créditos da Autodesk. Os arquivos originais são guardados somente após confirmação.

O motor trata a geometria em metros com X positivo para leste e Y para norte. O valor de INSUNITS, se reconhecido, é exibido para conferência. Ao faltar a unidade de desenho, o usuário precisa informá-la, inclusive quando a descrição do sistema de coordenadas indicar uma unidade. Quando disponível, GEODATA fornece uma identificação do sistema. A identificação textual não comprova que todos os objetos estão nessa projeção.

Cada entidade preserva arquivo, SHA-256, revisão, classe e identificador de origem quando disponíveis. Os pontos de tela são reversíveis pela escala e origem do projeto. A seleção automática descarta elementos inteiramente fora da caixa da base expandida em 5% da diagonal. É um filtro de apresentação para revisão, com seleção manual disponível. A caixa não é um perímetro legal. Nomes de camadas e textos sugerem usos, sem comprovar a classe nativa.

## O que revisar no Civil 3D

- Compare o desenho com o modelo de autoria. Confira georreferenciamento, escala, referências externas, camadas desligadas, unidades e rotações.
- Confira os contornos de lote e quadra. As mensagens de exclusão de AECC_PARCEL e REGION indicam que esses objetos não tiveram sua geometria extraída. Verifique se existe polilinha equivalente antes de acrescentar parcelas em LandXML.
- Confira eixos completos, arcos isolados, conexão entre extremidades, desníveis e equações de estaqueamento. Os trechos são sugestões até que o responsável revise os encontros e a extensão.
- Pontos de inserção de blocos e linhas de tubulação são referências em planta. Para propriedades técnicas, use redes compatíveis em LandXML ou consulte as propriedades da [Autodesk APS](aps.md). A tradução não garante cobertura dos objetos específicos de cada disciplina.
- Os arquivos originais não recebem alterações. A revisão de um desenho pode substituir geometrias da planta depois da conferência. Trechos vinculados impedem a substituição de eixos alterados.

A execução direta de um complemento no Civil 3D requer acesso a uma instalação compatível e às APIs do produto. Este repositório não inclui esse complemento.
