CREATE TABLE public.driver_documents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 driver_id uuid NOT NULL REFERENCES public.drivers(id) ON DELETE CASCADE,
 document_type text NOT NULL,
 document_number text,
 expires_on date NOT NULL,
 warning_days integer NOT NULL DEFAULT 30 CHECK (warning_days BETWEEN 1 AND 365),
 notes text,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.driver_documents TO authenticated;
GRANT ALL ON public.driver_documents TO service_role;
ALTER TABLE public.driver_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY documents_admin ON public.driver_documents FOR ALL TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE INDEX driver_documents_driver_idx ON public.driver_documents(driver_id, expires_on);
CREATE INDEX driver_documents_expiry_idx ON public.driver_documents(expires_on);
CREATE TABLE public.flight_travelers (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 full_name text NOT NULL,
 phone text,
 outbound_date date,
 outbound_time time,
 outbound_number text,
 outbound_origin text,
 outbound_destination text,
 outbound_ticket text,
 return_date date,
 return_time time,
 return_number text,
 return_origin text,
 return_destination text,
 return_ticket text,
 notes text,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.flight_travelers TO authenticated;
GRANT ALL ON public.flight_travelers TO service_role;
ALTER TABLE public.flight_travelers ENABLE ROW LEVEL SECURITY;
CREATE POLICY flight_travelers_admin ON public.flight_travelers FOR ALL TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE INDEX flight_travelers_created_idx ON public.flight_travelers(created_at DESC, id DESC);
ALTER TABLE public.mission_stops ADD COLUMN flight_traveler_id uuid REFERENCES public.flight_travelers(id) ON DELETE SET NULL;
CREATE INDEX mission_stops_flight_traveler_idx ON public.mission_stops(flight_traveler_id);