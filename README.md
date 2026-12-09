Gestor de Despesas
- html file, vercel as a host and Firebase is the DB

## Diárias por dia (desde dezembro de 2026)
- Viagens novas: dias de calendário da saída ao regresso (inclusive) × valor por dia, sem arredondamento.
  Os fins de semana só contam com «Incluir fins de semana». Predefinidos: 32 €/dia ajudante, 36 €/dia oficial
  (Definições → «Valores por dia»; só afetam as viagens novas, cada viagem guarda os seus `valoresDia`).
- O valor final é a base ajudante (dias × 32 €); o adicional oficial (dias × 4 €) fica à parte, como antes.
- Sem horas e sem ajuste manual nas viagens novas. As viagens antigas (sem `valoresDia`) mantêm a regra das
  refeições, as horas e o ajuste que já tinham, para os totais não mudarem.
- Faturas por viagem (com «Despesa Entregue»): Sobra = valor final − total das faturas (pode ser negativa).

## Testes das contas
As funções de cálculo estão no `app.js` entre `// CONTAS-INICIO` e `// CONTAS-FIM` (só funções puras).
Na pasta do repositório (Node 18+):

    node --test teste-contas.mjs
    node --check app.js
