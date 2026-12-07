# Integração Autodesk do Manny Obras

Estado: especificação de integração; nenhum processador nativo conectado, nenhum plugin Civil 3D compilado/instalado e nenhum DWG real validado nesta entrega.

## Entrada e origem

- DWG original: urbanismo, vias e complementares do AutoCAD/Civil 3D.
- RVT original: complementares do Revit; recebido sem extração de elementos.
- Nenhum arquivo convertido é solicitado ao usuário. Derivados internos para visualização/gestão poderão existir sem substituir os originais.
- Recebimento: binário privado imutável, SHA-256, usuário/projeto, finalidade e revisão de recebimento. Essa revisão não presume a revisão técnica do projetista.
- Metadados atuais em `files[].nativeSource`: `format`, `header`, `validation: header-only`, `sha256`, `role`, `revision`, `receivedAt`, `status: awaiting-integration`.

## Dependência a decidir com a Évora

Para ler alinhamentos, superfícies, corredores e redes como objetos Civil 3D, a rota proposta é um complemento executado dentro do Civil 3D da Évora, usando as APIs oficiais. A versão informada anteriormente é 2027; confirmar produto e build antes de compilar contra as DLLs instaladas. Este ambiente de desenvolvimento é Linux e não dispõe do Civil 3D nem de canal de execução no Windows da Évora.

APS Automation oferece motores AutoCAD e Revit, entre outros, mas a documentação declara que o motor AutoCAD não disponibiliza comandos/APIs dos produtos verticais. Object Enablers e tradução para visualização não equivalem à API completa Civil 3D. Portanto, escolher nuvem exclusiva exige validar quais objetos e propriedades podem realmente ser extraídos; não pode ser prometida equivalência ao Civil 3D local.

## Trabalho necessário antes de liberar a geração real

1. Disponibilizar um canal autorizado ao Civil 3D e verificar produto, build, APIs e licenciamento. Ou configurar credenciais APS no servidor e comprovar o escopo de extração possível na nuvem.
2. Implementar o processador e autenticação por usuário/projeto, sem chaves secretas no navegador. Receber arquivos somente do armazenamento autorizado. Nunca executar scripts embutidos em projetos.
3. Processar uma cópia do DWG, preservando original, unidade, sistema de coordenadas, identificador do desenho, referências externas e objetos proxy. Informar referências ausentes e entidades não suportadas.
4. Extrair objetos tipados: Alignment quando existir; polilinhas somente após seleção explícita como eixos. Camada com nome de rua não prova que a entidade é um Alignment. Manter handles nativos associados ao hash e à revisão de origem.
5. Calcular limites dos trechos com geometria nativa: encontros reais, extremidades, estacas e comprimento configurado. Não interpretar cruzamento em planta como encontro em nível sem informação suficiente. Não confundir comprimento de cordas de uma aproximação visual com comprimento de curva/espiral nativa.
6. Gerar derivados internos para a tela, com transformação reversível para coordenadas do projeto e tolerância visual documentada. A imagem humanizada será derivada da geometria validada.
7. Vincular cada trecho ao original, revisão, objeto nativo e intervalo. Conservar uma camada independente de ajustes gerenciais no Manny. Revisões do DWG exigem comparação e revisão de conflitos; não substituir IDs com medições/custos existentes.
8. Testar em DWG real: curvas, espirais, estacas, bifurcações, rotatórias, interseções, níveis distintos, unidades, referências e revisão de arquivo. Comparar comprimentos/propriedades com o Civil 3D. Só então habilitar geração real na interface.

Os quantitativos de serviços devem permanecer separados do comprimento viário e da representação visual. Áreas e volumes exigem objetos/propriedades adequados e conferência técnica. Custos dependem das composições e preços cadastrados, nunca apenas da aparência do projeto.

## Referências oficiais consultadas

- https://aps.autodesk.com/developer/overview/civil-3d
- https://aps.autodesk.com/en/docs/design-automation/v3/overview/
- https://help.autodesk.com/cloudhelp/2027/ENU/Civil3D-WhatsNew/files/GUID-6E3F0681-759A-44CF-9AB5-7718814EDE75.htm
