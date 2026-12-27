-- =====================================================================
-- MKON AI BUSINESS — 0011: reclamar a conta de proprietário
--
-- Problema que resolve: o utilizador foi criado em Authentication → Users
-- ANTES do trigger de bootstrap existir (ou o trigger falhou), por isso a
-- tabela "administrators" está vazia. O login funciona mas a aplicação
-- mostra "Acesso não autorizado" / fica a carregar.
--
-- Com esta função, a aplicação regista automaticamente o utilizador
-- autenticado como proprietário, mas SÓ se ainda não existir nenhum.
-- Depois de existir um proprietário, a função devolve sempre false.
--
-- Execute no Supabase → SQL Editor (uma vez).
-- =====================================================================

create or replace function claim_owner() returns boolean
language plpgsql security definer set search_path = public, auth as $$
declare
  u auth.users;
begin
  if auth.uid() is null then return false; end if;
  if exists (select 1 from administrators) then return false; end if;

  select * into u from auth.users where id = auth.uid();
  if not found then return false; end if;

  insert into administrators (id, full_name, email, role)
  values (u.id, coalesce(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)), u.email, 'owner')
  on conflict (id) do nothing;

  return true;
end $$;

revoke all on function claim_owner() from public, anon;
grant execute on function claim_owner() to authenticated;
