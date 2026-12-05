CREATE OR REPLACE FUNCTION public.guard_standby_record() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'فقط مدیر می‌تواند سابقه در اختیار را تغییر دهد';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF TG_OP = 'UPDATE' THEN
    NEW.created_by := OLD.created_by;
    NEW.created_at := OLD.created_at;
    NEW.finalizes_at := OLD.finalizes_at;
  END IF;
  RETURN NEW;
END;
$$;
DROP POLICY IF EXISTS standby_admin_cancel ON public.standby_records;
CREATE POLICY standby_admin_delete ON public.standby_records FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
CREATE POLICY standby_admin_update ON public.standby_records FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
GRANT SELECT, INSERT, UPDATE, DELETE ON public.standby_records TO authenticated;
GRANT ALL ON public.standby_records TO service_role;
ALTER TABLE public.standby_records ALTER COLUMN finalizes_at SET DEFAULT clock_timestamp();
COMMENT ON COLUMN public.standby_records.finalizes_at IS 'DEPRECATED: standby is immediately saved and editable by administrators; no finalization window.';
CREATE INDEX IF NOT EXISTS standby_driver_history_idx ON public.standby_records (driver_id, duty_date DESC, id DESC);
CREATE INDEX IF NOT EXISTS mission_driver_history_idx ON public.missions (driver_id, mission_date DESC, id DESC) WHERE kind = 'mission';