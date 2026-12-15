-- The project creation option installed this SECURITY DEFINER helper.
-- It is only needed by the database event trigger, never by API clients.
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
