CREATE TABLE public.standby_records (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 duty_date date NOT NULL,
 driver_id uuid NOT NULL,
 driver_name text NOT NULL CHECK (length(driver_name) BETWEEN 1 AND 120),
 vehicle_label text,
 notes text CHECK (length(notes) <= 500),
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 finalizes_at timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '15 seconds')
);
GRANT SELECT, INSERT, DELETE ON public.standby_records TO authenticated;
GRANT ALL ON public.standby_records TO service_role;
ALTER TABLE public.standby_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY standby_admin_read ON public.standby_records FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY standby_admin_insert ON public.standby_records FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin')) AND created_by = (select auth.uid()));
CREATE POLICY standby_admin_cancel ON public.standby_records FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')) AND created_by = (select auth.uid()) AND clock_timestamp() < finalizes_at);
CREATE FUNCTION public.guard_standby_record() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 IF TG_OP = 'INSERT' THEN
   NEW.created_at := clock_timestamp();
   NEW.finalizes_at := NEW.created_at + interval '15 seconds';
   RETURN NEW;
 ELSIF TG_OP = 'DELETE' AND clock_timestamp() < OLD.finalizes_at THEN
   RETURN OLD;
 ELSE
   RAISE EXCEPTION 'سوابق در اختیار پس از ثبت نهایی قابل حذف یا ویرایش نیستند';
 END IF;
END;
$$;
CREATE TRIGGER standby_immutable BEFORE INSERT OR UPDATE OR DELETE ON public.standby_records FOR EACH ROW EXECUTE FUNCTION public.guard_standby_record();
CREATE INDEX standby_history_idx ON public.standby_records (duty_date DESC, id DESC);
CREATE INDEX standby_creator_idx ON public.standby_records (created_by);
CREATE INDEX missions_history_idx ON public.missions (mission_date DESC, id DESC);
COMMENT ON TABLE public.standby_records IS 'Historical standby records only. Must not affect assignment, availability, payroll or notifications. Immutable after the 15-second cancellation window.';