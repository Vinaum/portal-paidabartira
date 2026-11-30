-- Caixinha fechada para um grupo. Valor novo do enum em migration própria: o
-- Postgres só deixa usar o valor depois que a transação que o criou termina.
alter type public.fund_visibility add value if not exists 'group';
