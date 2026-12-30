-- Allow the server-only platform admin overview function to read aggregate source tables.
-- The service_role key is never exposed to the browser; RLS remains enabled for client roles.
GRANT SELECT ON TABLE
  public.profiles,
  public.studios,
  public.studio_members
TO service_role;
