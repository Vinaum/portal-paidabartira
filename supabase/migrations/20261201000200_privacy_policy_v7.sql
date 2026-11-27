-- Sétima versão da política: o Fórum (mensagens e fotos de integrantes).
insert into public.privacy_policy_versions (version, summary)
values ('2026-11-26.1', 'Inclui o Fórum: tópicos, respostas e até 4 fotos por mensagem, visíveis só a integrantes ativos; registro do que cada pessoa já leu, para marcar novidades.')
on conflict (version) do nothing;
