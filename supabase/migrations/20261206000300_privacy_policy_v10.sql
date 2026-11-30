-- Décima versão da política: área da Associação (votações e lista de associados).
insert into public.privacy_policy_versions (version, summary)
values ('2026-11-29.2', 'Área da Associação: associados veem a lista de associados ativos e a diretoria; votações com voto secreto (registra quem votou, nunca em quê).')
on conflict (version) do nothing;
