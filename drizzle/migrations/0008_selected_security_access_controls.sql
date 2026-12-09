CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
 SELECT (
   auth.role() = 'service_role'
   OR _user_id = auth.uid()
   OR EXISTS (
     SELECT 1 FROM public.user_roles r JOIN public.profiles p ON p.id = r.user_id
     WHERE r.user_id = auth.uid() AND r.role = 'admin' AND p.is_active
   )
 ) AND EXISTS (
   SELECT 1 FROM public.user_roles r JOIN public.profiles p ON p.id = r.user_id
   WHERE r.user_id = _user_id AND r.role = _role AND p.is_active
 );
$$;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND roles && array['public','anon']::name[] AND concat(qual,' ',with_check) ~ '(^|[^A-Za-z0-9_.]|public\.)has_role\(') THEN
   RAISE EXCEPTION 'Role policies must only apply to authenticated users';
 END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
ALTER POLICY "Signed-in read settings" ON public.company_settings TO authenticated
 USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'driver') OR public.has_role(auth.uid(), 'employee'));
CREATE OR REPLACE FUNCTION public.protect_profile_active_status()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$ BEGIN
 IF NEW.is_active IS DISTINCT FROM OLD.is_active AND auth.role() IS DISTINCT FROM 'service_role' AND auth.uid() IS NOT NULL THEN
   RAISE EXCEPTION 'Account status may only be changed through account management' USING ERRCODE = '42501';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.protect_profile_active_status() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER protect_profile_active_status BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.protect_profile_active_status();