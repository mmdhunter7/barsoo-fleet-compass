CREATE VIEW public.mission_driver_folders WITH (security_invoker = true) AS SELECT driver_id, max(driver_name) AS driver_name, count(*)::bigint AS total FROM public.missions WHERE kind = 'mission' GROUP BY driver_id;
GRANT SELECT ON public.mission_driver_folders TO authenticated, service_role;
CREATE VIEW public.standby_driver_folders WITH (security_invoker = true) AS SELECT driver_id, max(driver_name) AS driver_name, count(*)::bigint AS total FROM public.standby_records GROUP BY driver_id;
GRANT SELECT ON public.standby_driver_folders TO authenticated, service_role;