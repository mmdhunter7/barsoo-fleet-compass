ALTER TABLE public.drivers ADD COLUMN emergency_phone text;
ALTER TABLE public.profiles ADD COLUMN deleted_at timestamptz;
ALTER TABLE public.missions ADD COLUMN deleted_at timestamptz, ADD COLUMN fee bigint CHECK (fee >= 0);
ALTER TABLE public.standby_records ADD COLUMN deleted_at timestamptz, ADD COLUMN fee bigint CHECK (fee >= 0);
ALTER TABLE public.driver_documents ADD COLUMN deleted_at timestamptz;
ALTER TABLE public.flight_travelers ADD COLUMN deleted_at timestamptz, ADD COLUMN traveler_id uuid;
ALTER TABLE public.vehicles ADD COLUMN deleted_at timestamptz;
ALTER TABLE public.rewards_penalties ADD COLUMN deleted_at timestamptz;
ALTER TABLE public.messages ADD COLUMN deleted_at timestamptz;
ALTER TABLE public.sms_outbox ADD COLUMN deleted_at timestamptz;
ALTER TABLE public.ride_restrictions ADD COLUMN deleted_at timestamptz;
CREATE TABLE public.travel_people (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), full_name text NOT NULL, phone text, deleted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT,UPDATE,DELETE ON public.travel_people TO authenticated; GRANT ALL ON public.travel_people TO service_role;
ALTER TABLE public.travel_people ENABLE ROW LEVEL SECURITY;
CREATE POLICY travel_people_admin ON public.travel_people FOR ALL TO authenticated USING ((SELECT public.has_role(auth.uid(),'admin'))) WITH CHECK ((SELECT public.has_role(auth.uid(),'admin')));
INSERT INTO public.travel_people(id,full_name,phone,created_at) SELECT id,full_name,phone,created_at FROM public.flight_travelers;
UPDATE public.flight_travelers SET traveler_id=id;
ALTER TABLE public.flight_travelers ADD CONSTRAINT flight_traveler_person_fk FOREIGN KEY(traveler_id) REFERENCES public.travel_people(id);
CREATE TABLE public.accounting_rates (id integer PRIMARY KEY DEFAULT 1 CHECK(id=1), standby_fee bigint CHECK(standby_fee>=0), updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT,UPDATE ON public.accounting_rates TO authenticated; GRANT ALL ON public.accounting_rates TO service_role;
ALTER TABLE public.accounting_rates ENABLE ROW LEVEL SECURITY;
CREATE POLICY accounting_rates_admin ON public.accounting_rates FOR ALL TO authenticated USING ((SELECT public.has_role(auth.uid(),'admin'))) WITH CHECK ((SELECT public.has_role(auth.uid(),'admin')));
INSERT INTO public.accounting_rates(id) VALUES(1);
CREATE TABLE public.payroll_statements (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), driver_id uuid NOT NULL REFERENCES public.profiles(id), month text NOT NULL, payload jsonb NOT NULL, deleted_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT,UPDATE,DELETE ON public.payroll_statements TO authenticated; GRANT ALL ON public.payroll_statements TO service_role;
ALTER TABLE public.payroll_statements ENABLE ROW LEVEL SECURITY;
CREATE POLICY payroll_statements_admin ON public.payroll_statements FOR ALL TO authenticated USING ((SELECT public.has_role(auth.uid(),'admin'))) WITH CHECK ((SELECT public.has_role(auth.uid(),'admin')));
CREATE INDEX payroll_statement_month_idx ON public.payroll_statements(driver_id,month,created_at DESC);
CREATE TABLE public.deletion_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), entity text NOT NULL, record_id uuid NOT NULL, actor_id uuid NOT NULL REFERENCES public.profiles(id), created_at timestamptz NOT NULL DEFAULT clock_timestamp(), deadline timestamptz NOT NULL DEFAULT clock_timestamp()+interval '6 seconds', restored_at timestamptz, previous_active boolean);
GRANT SELECT ON public.deletion_requests TO authenticated; GRANT ALL ON public.deletion_requests TO service_role;
ALTER TABLE public.deletion_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY deletion_requests_admin ON public.deletion_requests FOR SELECT TO authenticated USING ((SELECT public.has_role(auth.uid(),'admin')));
CREATE INDEX deletion_request_actor_deadline_idx ON public.deletion_requests(actor_id,deadline);
CREATE OR REPLACE FUNCTION public.request_record_deletion(_entity text,_id uuid) RETURNS public.deletion_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE req public.deletion_requests; affected integer; active boolean;
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'دسترسی مجاز نیست'; END IF;
 IF _entity NOT IN ('profiles','missions','standby_records','driver_documents','flight_travelers','travel_people','vehicles','rewards_penalties','messages','sms_outbox','ride_restrictions','payroll_statements') THEN RAISE EXCEPTION 'نوع سابقه معتبر نیست'; END IF;
 IF _entity='profiles' THEN
  IF _id=auth.uid() OR EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_id AND role='admin') THEN RAISE EXCEPTION 'حذف این حساب مجاز نیست'; END IF;
  SELECT is_active INTO active FROM public.profiles WHERE id=_id FOR UPDATE;
  UPDATE public.profiles SET deleted_at=clock_timestamp(),is_active=false WHERE id=_id AND deleted_at IS NULL;
 ELSE
  EXECUTE format('UPDATE public.%I SET deleted_at=clock_timestamp() WHERE id=$1 AND deleted_at IS NULL',_entity) USING _id;
 END IF;
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected=0 THEN RAISE EXCEPTION 'سابقه یافت نشد یا قبلاً حذف شده است'; END IF;
 INSERT INTO public.deletion_requests(entity,record_id,actor_id,previous_active) VALUES(_entity,_id,auth.uid(),active) RETURNING * INTO req;
 RETURN req;
END $$;
CREATE OR REPLACE FUNCTION public.restore_record_deletion(_request uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE req public.deletion_requests;
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'دسترسی مجاز نیست'; END IF;
 SELECT * INTO req FROM public.deletion_requests WHERE id=_request FOR UPDATE;
 IF req.id IS NULL OR req.restored_at IS NOT NULL OR clock_timestamp()>=req.deadline THEN RAISE EXCEPTION 'فرصت بازگردانی تمام شده است'; END IF;
 IF req.entity='profiles' THEN UPDATE public.profiles SET deleted_at=NULL,is_active=coalesce(req.previous_active,false) WHERE id=req.record_id;
 ELSE EXECUTE format('UPDATE public.%I SET deleted_at=NULL WHERE id=$1',req.entity) USING req.record_id;
 END IF;
 UPDATE public.deletion_requests SET restored_at=clock_timestamp() WHERE id=req.id;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.request_record_deletion(text,uuid),public.restore_record_deletion(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.request_record_deletion(text,uuid),public.restore_record_deletion(uuid) TO authenticated,service_role;
CREATE OR REPLACE VIEW public.mission_driver_folders WITH(security_invoker=true) AS SELECT driver_id,max(driver_name) AS driver_name,count(*)::bigint AS total FROM public.missions WHERE kind='mission' AND deleted_at IS NULL GROUP BY driver_id;
CREATE OR REPLACE VIEW public.standby_driver_folders WITH(security_invoker=true) AS SELECT driver_id,max(driver_name) AS driver_name,count(*)::bigint AS total FROM public.standby_records WHERE deleted_at IS NULL GROUP BY driver_id;
CREATE INDEX missions_payroll_idx ON public.missions(driver_id,mission_date) WHERE kind='mission' AND deleted_at IS NULL;
CREATE INDEX standby_payroll_idx ON public.standby_records(driver_id,duty_date) WHERE deleted_at IS NULL;