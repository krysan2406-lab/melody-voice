-- Add a server-authoritative timestamp to Fair Time heartbeat snapshots.
-- Clients use this timestamp to render the same live counter without increasing
-- the 10-second persistence heartbeat frequency.
CREATE OR REPLACE FUNCTION public.fair_time_heartbeat(
  p_lesson_id uuid,
  p_connection_id uuid,
  p_action text
)
RETURNS jsonb
LANGUAGE sql
SET search_path TO ''
AS $function$
  SELECT private.fair_time_heartbeat_impl(p_lesson_id,p_connection_id,p_action)
    || jsonb_build_object('server_now', clock_timestamp());
$function$;
