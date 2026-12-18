// Planning suggestions, not a bill of quantities or a priced engineering composition.
// Applicability, specifications and quantities must be checked against the approved project.
export const resourceUnits=['m','m²','m³','un','h','dia','verba','viagem','kg','t','L'];
const M='Material', E='Equipamento', L='Mão de obra', S='Serviço', I='Indireto';
const stage=(name,items)=>({name,items});
const preparation=()=>stage('Preparação e locação',[
 ['Locação topográfica',S,'verba','Ratear a mobilização e conferir os pontos do projeto.'],
 ['Sinalização e isolamento da frente de serviço',I,'verba','Conforme circulação de pessoas, veículos e plano de segurança.'],
 ['Encarregado de obra',L,'h','Horas de dedicação ao trecho.'],
 ['EPIs e proteções coletivas',I,'verba','Conforme riscos e equipe; evitar duplicar o custo já incluído no contrato.']
]);
const trench=()=>stage('Escavação e preparação da vala',[
 ['Escavadeira hidráulica ou retroescavadeira',E,'h','Escolher equipamento conforme acesso, solo e profundidade; operador pode estar incluído na locação.'],
 ['Caminhão basculante',E,'h','Para transporte de material excedente; conferir distância e destinação.'],
 ['Servente de obras',L,'h','Apoio à escavação e acabamento.'],
 ['Escoramento de vala',S,'m²','Quando indicado pelas condições da escavação e projeto de segurança.'],
 ['Bomba para esgotamento da vala',E,'h','Se houver presença de água.'],
 ['Destinação de material excedente',S,'m³','Conferir volume, empolamento, transporte e local autorizado.']
]);
const backfill=()=>stage('Reaterro e compactação',[
 ['Material selecionado para reaterro',M,'m³','Avaliar reaproveitamento do solo e eventual necessidade de aquisição.'],
 ['Compactador de percussão ou placa vibratória',E,'h','Escolher conforme material, espaço disponível e proteção da rede.'],
 ['Água para umidificação',M,'m³','Conforme controle de umidade; verificar se já incluída no equipamento contratado.'],
 ['Servente de obras',L,'h','Espalhamento e apoio à compactação.'],
 ['Ensaios de compactação',S,'un','Quantidade e pontos definidos no controle tecnológico.']
]);
const pavementBase=()=>[
 stage('Regularização do subleito',[
  ['Motoniveladora',E,'h','Regularização segundo cotas e seção do projeto.'],['Rolo compactador de solos',E,'h','Tipo conforme solo e plano de compactação.'],['Caminhão-pipa',E,'h','Conferir inclusão de água e operador.'],['Operador de máquinas',L,'h','Somente quando não incluído na contratação do equipamento.']
 ]),
 stage('Sub-base e base',[
  ['Material de sub-base especificado',M,'m³','Conforme dimensionamento; esta camada pode não ser prevista.'],['Material de base especificado',M,'m³','Por exemplo, brita graduada quando indicada no projeto.'],['Caminhão basculante',E,'h','Transporte de materiais; conferir se o frete já está incluído.'],['Motoniveladora',E,'h','Espalhamento e conformação das camadas.'],['Rolo compactador de solos',E,'h','Compactação conforme material da camada.'],['Caminhão-pipa',E,'h','Ajuste de umidade.'],['Ensaios de solo, granulometria e compactação',S,'un','Conforme plano de controle tecnológico.']
 ])
];
const drainage=[preparation(),trench(),
 stage('Berço e assentamento da tubulação',[
  ['Material para berço e envoltória',M,'m³','Areia, brita ou outro material conforme detalhamento; não presumir a seção.'],['Tubos para drenagem pluvial',M,'m','Definir material, diâmetro, classe e tipo de junta; quantidade da rede, não do eixo da rua.'],['Juntas e elementos de vedação',M,'un','Conforme sistema de tubos adotado.'],['Argamassa para assentamento e rejuntamento',M,'m³','Somente onde especificada; não substitui juntas elásticas.'],['Equipamento para içamento dos tubos',E,'h','Conforme peso, alcance e plano de movimentação.'],['Assentador de tubulação',L,'h','Horas conforme equipe e produtividade planejada.'],['Servente de obras',L,'h','Apoio ao assentamento.']
 ]),
 stage('Caixas, bocas de lobo e poços de visita',[
  ['Elementos pré-moldados de caixas e poços',M,'un','Alternativa à execução moldada no local, quando prevista.'],['Concreto especificado para dispositivos',M,'m³','Para dispositivos moldados no local; conferir se incluído no pré-moldado.'],['Aço para armadura',M,'kg','Conforme detalhamento estrutural dos dispositivos.'],['Fôrmas para dispositivos',M,'m²','Conforme solução moldada no local.'],['Blocos para alvenaria de caixas',M,'un','Somente se a solução de alvenaria estiver prevista.'],['Tampões e grelhas',M,'un','Dimensões e classe de carga conforme projeto.'],['Pedreiro',L,'h','Execução dos dispositivos.'],['Servente de obras',L,'h','Apoio aos dispositivos.']
 ]),backfill(),
 stage('Inspeção e entrega',[
  ['Limpeza e inspeção da rede pluvial',S,'m','Conferir extensão executada e escopo contratado.'],['Levantamento cadastral da rede executada',S,'verba','Cadastro de cotas, caixas, diâmetros e trajetos.'],['Recomposição de pavimento ou passeio',S,'m²','Somente nas superfícies afetadas; evitar dupla contagem com pavimentação.']
 ])];
const surface=[preparation(),stage('Guias, sarjetas e canaletas',[
 ['Meio-fio pré-moldado',M,'m','Quando adotado; alternativa ao meio-fio moldado no local.'],['Concreto para sarjetas e canaletas',M,'m³','Seções e resistência conforme projeto.'],['Argamassa de assentamento',M,'m³','Conforme solução de guia adotada.'],['Fôrmas para guias e sarjetas',M,'m²','Quando moldadas no local.'],['Pedreiro',L,'h','Execução e acabamento.'],['Servente de obras',L,'h','Apoio à execução.'],['Extrusora de meio-fio',E,'h','Somente se adotada a execução mecanizada.'],['Material de cura do concreto',M,'L','Conforme produto e procedimento especificados.']
 ]),stage('Proteção das saídas',[
 ['Pedra para enrocamento ou dissipador',M,'m³','Somente se prevista no projeto de dissipação.'],['Geotêxtil',M,'m²','Quando especificado sob a proteção.'],['Concreto para dissipadores',M,'m³','Conforme solução prevista; não acumular alternativas indevidamente.']
 ])];
const earthwork=[preparation(),stage('Limpeza e retirada de solo vegetal',[
 ['Trator de esteiras',E,'h','Quando adequado à área e à operação.'],['Escavadeira hidráulica',E,'h','Retirada e organização de materiais.'],['Caminhão basculante',E,'h','Transporte conforme distância.'],['Destinação de resíduos e material removido',S,'m³','Separar resíduos de solo vegetal destinado a reaproveitamento.']
 ]),stage('Corte, carga e transporte',[
 ['Escavadeira hidráulica',E,'h','Conforme tipo de solo e plano de movimentação.'],['Pá carregadeira',E,'h','Quando necessária à operação de carga.'],['Caminhão basculante',E,'h','Dimensionar ciclo de transporte.'],['Operador de máquinas',L,'h','Somente se não incluído no custo do equipamento.'],['Destinação de solo excedente',S,'m³','Conforme balanço de massas e destinação definida.']
 ]),stage('Aterro, espalhamento e compactação',[
 ['Solo de empréstimo',M,'m³','Apenas déficit identificado no balanço de massas.'],['Motoniveladora',E,'h','Espalhamento e acabamento.'],['Rolo compactador de solos',E,'h','Tipo conforme solo e controle tecnológico.'],['Caminhão-pipa',E,'h','Controle de umidade.'],['Servente de obras',L,'h','Apoio de campo.'],['Ensaios de caracterização e compactação',S,'un','Frequência definida no controle tecnológico.']
 ]),stage('Acabamento e proteção',[
 ['Levantamento topográfico de conferência',S,'verba','Conferência da superfície executada.'],['Proteção vegetal ou manta de taludes',M,'m²','Escolher solução do projeto de proteção contra erosão.']
 ])];
const asphalt=[preparation(),...pavementBase(),stage('Imprimação e pintura de ligação',[
 ['Ligante para imprimação',M,'L','Produto e taxa conforme projeto; apenas onde a imprimação for prevista.'],['Emulsão para pintura de ligação',M,'L','Tipo e taxa conforme especificação.'],['Caminhão distribuidor de ligante',E,'h','Conferir calibração e inclusão de operador.'],['Vassoura mecânica',E,'h','Limpeza da superfície.'],['Servente de obras',L,'h','Apoio à limpeza e aplicação.']
 ]),stage('Revestimento asfáltico',[
 ['Mistura asfáltica usinada',M,'t','Conforme dosagem aprovada. Compra de mistura pronta; não somar seus agregados e ligante separadamente.'],['Caminhão basculante para mistura asfáltica',E,'h','Conferir se o transporte já integra o fornecimento.'],['Vibroacabadora de asfalto',E,'h','Espalhamento e acabamento.'],['Rolo tandem para asfalto',E,'h','Conforme plano de compactação.'],['Rolo pneumático para asfalto',E,'h','Conforme plano de compactação.'],['Equipe de aplicação de asfalto',L,'h','Hora-equipe; definir composição e evitar duplicidade com operadores inclusos.'],['Controle tecnológico do revestimento',S,'verba','Ensaios e verificações conforme especificação.']
 ])];
const pavers=[preparation(),...pavementBase(),stage('Assentamento do pavimento intertravado',[
 ['Peças de concreto para pavimento',M,'m²','Espessura, resistência, formato e cor conforme projeto.'],['Material para camada de assentamento',M,'m³','Granulometria e espessura conforme especificação.'],['Areia para rejuntamento',M,'m³','Material conforme especificação.'],['Guias de contenção do pavimento',M,'m','Conferir se já incluídas na drenagem superficial.'],['Placa vibratória para pavimento intertravado',E,'h','Equipamento adequado às peças.'],['Cortadora de piso',E,'h','Para arremates.'],['Calceteiro',L,'h','Assentamento das peças.'],['Servente de obras',L,'h','Apoio ao assentamento.']
 ])];
const electrical=[preparation(),trench(),stage('Infraestrutura subterrânea',[
 ['Eletrodutos para rede subterrânea',M,'m','Diâmetro, material, quantidade de linhas e resistência conforme projeto.'],['Caixas de passagem elétricas',M,'un','Dimensões e classe conforme projeto.'],['Material para berço e proteção dos dutos',M,'m³','Conforme seção especificada.'],['Fita de advertência de rede elétrica',M,'m','Conforme padrão de implantação.'],['Concreto para envelopamento ou bases',M,'m³','Somente onde previsto.'],['Eletricista',L,'h','Montagem conforme projeto aprovado.'],['Ajudante de eletricista',L,'h','Apoio à montagem.']
 ]),backfill(),stage('Cabos, conexões e aterramento',[
 ['Cabos elétricos de potência',M,'m','Seção, isolação, número de condutores e circuitos conforme projeto; não usar extensão viária como quantidade.'],['Conectores e terminações',M,'un','Conforme cabos e equipamentos.'],['Condutor de aterramento',M,'m','Material e seção conforme projeto.'],['Hastes e conectores de aterramento',M,'un','Conforme projeto do sistema.'],['Eletricista',L,'h','Lançamento, identificação e conexões.'],['Ajudante de eletricista',L,'h','Apoio ao lançamento.'],['Equipamento para lançamento de cabos',E,'h','Se necessário conforme esforço e percurso.']
 ]),stage('Iluminação e equipamentos',[
 ['Postes de iluminação',M,'un','Altura e características conforme projeto.'],['Luminárias LED e acessórios',M,'un','Potência e distribuição fotométrica conforme projeto luminotécnico.'],['Quadros e dispositivos de proteção',M,'un','Conforme circuitos e dimensionamento.'],['Transformador e equipamentos de distribuição',M,'un','Somente se previstos no escopo aprovado pela concessionária.'],['Caminhão com guindaste',E,'h','Implantação de postes e equipamentos conforme plano de içamento.'],['Eletricista',L,'h','Montagem dos equipamentos.']
 ]),stage('Ensaios e entrega',[
 ['Ensaios elétricos e de aterramento',S,'verba','Conforme projeto e requisitos aplicáveis.'],['Cadastro da rede executada e documentação',S,'verba','Conferir escopo e exigências da concessionária.']
 ])];
const landscape=[preparation(),stage('Preparo do terreno e canteiros',[
 ['Terra vegetal',M,'m³','Volume de complementação previsto no projeto.'],['Condicionador de solo',M,'kg','Conforme análise e orientação agronômica.'],['Adubo especificado',M,'kg','Tipo e dosagem definidos tecnicamente.'],['Minicarregadeira',E,'h','Se necessária para movimentação.'],['Jardineiro',L,'h','Preparo dos canteiros.'],['Ajudante de jardinagem',L,'h','Apoio ao preparo.']
 ]),stage('Plantio',[
 ['Grama em placas',M,'m²','Espécie e áreas conforme paisagismo.'],['Mudas de árvores',M,'un','Espécie, porte e espaçamento conforme projeto.'],['Mudas de arbustos e forrações',M,'un','Separar por espécie e porte no orçamento.'],['Tutores e amarrações',M,'un','Quando indicados para as mudas.'],['Cobertura vegetal para canteiros',M,'m³','Quando prevista.'],['Jardineiro',L,'h','Plantio e acabamento.'],['Ajudante de jardinagem',L,'h','Apoio ao plantio.']
 ]),stage('Irrigação e manutenção inicial',[
 ['Tubos de irrigação',M,'m','Diâmetro, material e extensão conforme projeto.'],['Conexões de irrigação',M,'un','Tipos e quantidades conforme projeto.'],['Emissores e acessórios de irrigação',M,'un','Somente se previsto sistema de irrigação.'],['Água para irrigação',M,'m³','Conforme necessidade de estabelecimento da vegetação.'],['Caminhão-pipa',E,'h','Alternativa ou complemento ao sistema; conferir água inclusa.'],['Equipe de manutenção de jardins',L,'h','Definir período de manutenção e composição da equipe.']
 ])];
const mains=(water)=>[preparation(),trench(),stage('Assentamento e conexões',[
 [water?'Tubos de abastecimento de água':'Tubos de esgoto sanitário',M,'m','Separar a extensão por material, diâmetro e classe do projeto.'],
 [water?'Registros e conexões':'Poços de visita e inspeção',M,'un','Conferir os dispositivos e as peças indicadas na rede.'],
 ['Equipe de assentamento',L,'h','Horas da equipe responsável pelo trecho.']
]),backfill(),stage('Conferência e cadastro',[
 [water?'Ensaio de pressão e desinfecção':'Ensaio de estanqueidade e inspeção',S,'verba','Orçar o escopo previsto pela concessionária.'],
 ['Cadastro da rede executada',S,'m','Levantamento do traçado e cotas após execução.']
])];
const profiles={
 Água:[['agua','Rede de abastecimento',mains(true)]],
 Esgoto:[['esgoto','Rede coletora',mains(false)]],
 Sinalização:[['sinalizacao','Sinalização viária',[preparation(),stage('Pintura e instalação',[
   ['Tinta para sinalização horizontal',M,'L','Conferir área e consumo da tinta especificada.'],
   ['Placas e suportes',M,'un','Separar tipos e dimensões conforme projeto.'],
   ['Aplicadora de sinalização',E,'h','Conferir produtividade e inclusão de operador.']
 ])]]],
 'Sistema viário':[['viario','Implantação do sistema viário',[preparation(),...pavementBase()]]],
 Urbanístico:[['urbanismo','Demarcação de quadras e lotes',[preparation(),stage('Demarcação',[
   ['Marcos de divisa',M,'un','Contar os marcos individuais do projeto, considerando divisas comuns.'],
   ['Conferência topográfica cadastral',S,'verba','Conferir o escopo por quadra ou lote.']
 ])]]],
 'Outros / multidisciplinar':[['apoio','Serviços de apoio',[preparation()]]],
 Drenagem:[['rede','Rede pluvial enterrada',drainage],['superficial','Drenagem superficial',surface]],
 Terraplenagem:[['terraplenagem','Movimentação de terra',earthwork]],
 Pavimentação:[['asfalto','Pavimento asfáltico',asphalt],['intertravado','Pavimento intertravado',pavers]],
 Energia:[['subterranea','Rede subterrânea e iluminação',electrical]],
 Paisagismo:[['plantio','Plantio e manutenção inicial',landscape]]
};
export const resourceProfiles=discipline=>(profiles[discipline]||[]).map(([id,name])=>({id,name}));
export function resourceSuggestions(discipline,profile){
 const selected=(profiles[discipline]||[]).find(p=>p[0]===profile);if(!selected)return [];
 return selected[2].flatMap((stage,si)=>stage.items.map(([name,category,unit,note],i)=>({id:`${discipline}:${profile}:${si}:${i}`,name,category,unit,note,stage:stage.name,profile,discipline})));
}
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function filterResourceSuggestions(items,{stage='',category='',query=''}={}){
 const words=normalize(query).trim().split(/\s+/).filter(Boolean);
 return items.filter(item=>(!stage||stage===item.stage)&&(!category||category===item.category)&&words.every(word=>normalize(`${item.name} ${item.stage} ${item.note}`).includes(word)));
}
export function draftSuggestedResource(form,item){
 return {...form,name:item.name,category:item.category,unit:item.unit,stage:item.stage,catalogId:item.id,executionProfile:item.profile,catalogNote:item.note,quantity:'',price:'',used:0,stock:0,source:''};
}
