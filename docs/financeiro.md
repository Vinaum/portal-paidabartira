# Núcleo financeiro e governança (Etapa 2a)

Primeira parte da reestruturação financeira aprovada em "Núcleo financeiro,
governança e permissões: primeira entrega". Nesta etapa existe só o banco de
dados: nenhuma tela, nenhum provedor de pagamento e nenhuma mudança nos livros
antigos (caixinha e Associação), que seguem funcionando como antes.

## O que foi criado

| Migration | Conteúdo |
| --- | --- |
| `20261129000100_organizations.sql` | `organizations` (República e Associação), `organization_legal` (situação jurídica e CNPJ, só para quem edita configurações) |
| `20261129000200_governance.sql` | `governance_bodies`, `mandates`, `transition_checklists`, `transition_items`; funções `sign_transition_item` e `complete_transition` |
| `20261129000300_ledger_core.sql` | `chart_of_accounts`, `financial_categories`, `financial_transactions`, `journal_entries`, `journal_lines`, `financial_documents`; funções `fin_create_transaction`, `fin_confirm_transaction`, `fin_reverse_transaction`, `fin_account_balances` |

## Regras que o banco garante

- Valores em centavos inteiros.
- Todo lançamento tem ao menos duas linhas e débitos iguais a créditos
  (conferido pela função e por um gatilho adiado).
- Lançamento confirmado é imutável; correção é um estorno ligado ao original
  por `reverses_id`. Linhas só entram na transação em que o lançamento nasceu.
- A transação nasce `pendente` e só entra no saldo ao ser confirmada. Quem
  confirma não é quem criou.
- Conta, categoria e transação de uma organização não se ligam a outra
  (chaves estrangeiras compostas).
- Mandato não se apaga: encerra-se com `ends_on`. Um cargo tem um titular por
  vez em cada órgão. A transição de gestão só se conclui com todos os itens
  assinados e por alguém que não a abriu.
- A auditoria não guarda CNPJ, nomes nem texto livre financeiro.

## Permissões novas

`governance.view`, `governance.manage`, `governance.approve_transition`,
`finance.ledger_create`, `finance.ledger_confirm`. Os nomes usam sublinhado
(`governance.approve_transition`), porque a tabela `permissions` aceita um
único ponto. Por enquanto valem para administrador e superadmin e sem escopo
de organização; o acesso por organização e função chega na Etapa 3.

## Decisões e pendências

- Não há tabela `officers`: o mandato já junta pessoa, cargo e período.
- O plano de contas inicial é uma proposta e precisa de revisão de um contador.
- Ainda não existe a migração dos livros antigos para o razão novo (Etapa 2b).
- Superadmin ainda pode criar e confirmar transações; a regra "superadmin
  técnico não movimenta fundos" depende da decisão da diretoria e do RBAC com
  escopo.
