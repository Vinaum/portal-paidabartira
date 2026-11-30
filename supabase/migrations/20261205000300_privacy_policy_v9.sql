-- Nona versão da política: grupos de integrantes.
insert into public.privacy_policy_versions (version, summary)
values ('2026-11-29.1', 'Inclui os grupos de integrantes: quem participa de cada grupo, o fórum e as caixinhas do grupo, visíveis só para quem participa (a administração vê nome e participantes, não o conteúdo).')
on conflict (version) do nothing;
