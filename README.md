# Manny Obras — Évora Urbanismo

Versão 1.2 para gestão de obras por trecho, com planta humanizada interativa, execução, recursos e custos.

## Funcionalidades

- Planta SVG humanizada de demonstração, seleção de trechos e lotes, zoom, arraste e visualização técnica.
- Desenho e ajuste manual de trechos; geração automática disponível na demonstração.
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

## Fontes Autodesk e limites da versão 1.2

Novas fontes técnicas são exclusivamente **DWG** (AutoCAD/Civil 3D) e **RVT** (Revit). O sistema viário deve ser DWG. Não é solicitado ao usuário preparar GeoJSON, DXF, IFC, PDF ou imagens. Cópias JSON e relatórios CSV continuam disponíveis como dados administrativos do Manny, não como fontes do projeto de engenharia.

**A integração de leitura nativa ainda não está implementada ou conectada.** O upload guarda os bytes originais em armazenamento privado e registra SHA-256, finalidade, revisão de recebimento e estado `awaiting-integration`. Há apenas verificação preliminar do cabeçalho DWG/contêiner OLE de RVT; isso não prova integridade nem que os objetos foram lidos. Não existe fila de processamento executando em segundo plano. Não há visualização real de DWG/RVT nem extração de alinhamentos ou quantitativos nesta entrega. A interface informa esses limites antes e depois do upload. A geração de trechos em projetos reais aguarda essa integração; a demonstração continua funcional.

Limite de armazenamento atual: **10 MB por arquivo**. Arquivos anteriores e trechos existentes são preservados. Anexos antigos não passam a ser classificados como nativos. O parser GeoJSON permanece apenas para compatibilidade e testes de dados legados, sem entrada de importação na interface.

O plano de integração, critérios de validação e dependências estão em [docs/autodesk-native.md](docs/autodesk-native.md). Alterações manuais no Manny pertencem à gestão e não modificam o arquivo Autodesk original. O original não é sobrescrito ao enviar uma nova revisão.

A cópia JSON guarda dados e referências dos anexos, não os binários. Ao restaurar em outra conta, envie novamente os arquivos Autodesk originais. Projetos são privados por usuário; equipes, permissões por função e sincronização offline de projetos reais ainda não estão implementadas. O histórico é operacional, não um livro de auditoria inviolável.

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

38 testes automatizados de regras, cálculo, topologia viária, edição e importação. Verificação em navegador: registro acima do saldo bloqueado, registro pendente, aprovação, persistência após recarga e atualização do saldo de recursos. Teste transacional no banco confirma gravação do proprietário, isolamento entre usuários, bloqueio de revisão obsoleta e negação de acesso anônimo; transação revertida sem dados de teste permanentes.


## Trechos e ajuste manual

Na Planta da obra ou em Trechos e execução, use **Gerar trechos pelas vias** para testar a demonstração. A rede é ilustrativa. Escolha a disciplina, confira a prévia e selecione os trechos. A geração divide nos encontros geométricos e extremidades; o limite opcional em metros exige escala confirmada. Vias de níveis diferentes não são conectadas. São preservados os vértices intermediários das polilinhas; isso não é leitura de curvas nativas Autodesk.

Trechos automáticos demonstrativos recebem **1 un, quantidade a conferir** como marcador pendente. A execução fica bloqueada até a confirmação da quantidade/unidade do serviço. Comprimento do eixo não equivale ao quantitativo; não há inferência de área, volume ou custo a partir da via.

**Desenhar manualmente** cria um traçado por cliques. **Ajustar traçado** move, insere e remove vértices; setas e Shift+setas também movem pontos. Salvar mantém identificador, medições, recursos, quantidades previstas e custos; cancelar descarta as alterações. O ajuste não recalcula a quantidade do serviço nem altera o DWG/RVT original.

Repetir a geração demonstrativa evita duplicatas geométricas exatas na mesma disciplina e respeita intervalos já gerados, inclusive após ajuste manual. Trechos manuais parcialmente sobrepostos precisam ser conferidos. Até 2.000 segmentos de linha na rede e 1.000 trechos no projeto.
