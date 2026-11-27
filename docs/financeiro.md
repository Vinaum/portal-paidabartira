# Núcleo financeiro e governança (Etapas 2a e 3)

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

## Funções por organização (Etapa 3)

Migration `20261202000100_scoped_roles.sql`.

- `org_roles` e `org_role_permissions`: funções e o que cada uma permite. Iniciais:
  Presidente, Diretoria, Administrador financeiro, Tesoureiro e Gestor da República.
- `user_role_assignments`: pessoa, organização, função e período. Não se apaga nem se
  reescreve; encerra-se pela data final ou na hora (`revoked_at`). Sai junto com a
  conta, na exclusão (LGPD).
- `private.has_org_permission(permissão, organização)`: permissão global (administrador e
  superadmin) ou função ativa da pessoa naquela organização. Razão, plano de contas,
  categorias, transações, governança e transição de gestão passam a usar essa checagem.
- Mandato com `role_key` cria a atribuição com o mesmo período e a encerra junto.
- Atribuir e encerrar: `assign_org_role` e `end_org_role`, só com `roles.assign`
  (administrador), nunca para si mesmo. Tela em `/admin/funcoes`.
- Decisões registradas: superadmin mantém todas as permissões; quem confirma uma
  transação nunca é quem a criou; a República está marcada como sem CNPJ.
- Fora desta etapa: funções por módulo, grupo ou campanha (loja, vagas, caixinhas) e
  alçadas por valor.

## Decisões e pendências

- Não há tabela `officers`: o mandato já junta pessoa, cargo e período.
- O plano de contas inicial é uma proposta e precisa de revisão de um contador.
- Ainda não existe a migração dos livros antigos para o razão novo (Etapa 2b).
- Superadmin pode criar e confirmar transações (decisão de 26/11/2026).
