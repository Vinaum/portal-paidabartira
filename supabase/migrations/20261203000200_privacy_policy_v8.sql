-- Oitava versão da política: convite direto pela administração.
insert into public.privacy_policy_versions (version, summary)
values ('2026-11-26.2', 'Inclui o convite direto pela administração (nome, e-mail e, se informado, WhatsApp de quem é convidado; a política é aceita ao criar a conta) e a exclusão de conta pela administração.')
on conflict (version) do nothing;
