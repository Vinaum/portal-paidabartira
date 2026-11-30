-- Novos tipos de documento da Associação. Valores novos de enum em migration
-- própria: só podem ser usados depois que a transação que os criou termina.
alter type public.association_doc_kind add value if not exists 'regimento';
alter type public.association_doc_kind add value if not exists 'compliance';
