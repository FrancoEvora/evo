# Manny Obras — Évora Urbanismo

Primeira versão funcional para gestão de obras por trecho, com planta humanizada interativa, execução, recursos e custos.

## Funcionalidades

- Planta SVG humanizada de demonstração, seleção de trechos e lotes, zoom, arraste e visualização técnica.
- Desenho de trechos e importação de GeoJSON (LineString e Polygon).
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

## Importação e limites

GeoJSON deve conter `FeatureCollection`, `Polygon` para lotes/polígonos e `LineString` para trechos. Propriedades opcionais: nome/name, rua, disciplina, quantidade, unidade, area. Geometria é normalizada para visualização, sem inferir quantitativos. Dados de longitude/latitude recebem correção visual local aproximada; não use a tela como levantamento topográfico. Anéis internos e MultiPolygon ainda não são suportados. Importar em projeto vazio evita sobreposição de referenciais.

Imagens podem ser fundo de referência. DWG, DXF, IFC e PDF são armazenados como documentos; a preparação CAD e a humanização fiel exigem conversão e conferência separadas. A cópia JSON guarda dados e referências dos anexos, não os binários dos arquivos. Ao restaurar em outra conta, anexe os documentos novamente.

A primeira versão tem projetos privados por usuário; equipes, permissões por função, aprovação independente, integração contábil, assistência generativa e sincronização offline de projetos reais são evoluções futuras. Prioridades são derivadas por regras verificáveis. O histórico é operacional, não um livro de auditoria inviolável.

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

14 testes automatizados de regras e cálculo. Verificação em navegador: registro acima do saldo bloqueado, registro pendente, aprovação, persistência após recarga e atualização do saldo de recursos. Teste transacional no banco confirma gravação do proprietário, isolamento entre usuários, bloqueio de revisão obsoleta e negação de acesso anônimo; transação revertida sem dados de teste permanentes.
