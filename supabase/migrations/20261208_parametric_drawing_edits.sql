BEGIN;

CREATE TABLE IF NOT EXISTS public.intake_drawing_pilots (
  job_id uuid NOT NULL REFERENCES public.intake_jobs(id) ON DELETE CASCADE,
  item_id text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  PRIMARY KEY (job_id,item_id)
);
ALTER TABLE public.intake_drawing_pilots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.intake_drawing_pilots FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.intake_drawing_pilots TO service_role;

-- Legacy clarification updates may still write result_json as an authenticated user.
-- Keep the worker model, immutable asset references and its current revision server-owned.
CREATE OR REPLACE FUNCTION public.protect_parametric_drawing()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE previous_state jsonb; next_state jsonb;
BEGIN
  IF current_user IN ('postgres','service_role') OR public.is_crafton_staff() THEN RETURN NEW; END IF;
  SELECT jsonb_agg(jsonb_build_array(i->'id', i->'technical_drawing') ORDER BY n)
    INTO next_state FROM jsonb_array_elements(coalesce(NEW.result_json->'items','[]'::jsonb)) WITH ORDINALITY AS items(i,n)
    WHERE i->'technical_drawing' ?| ARRAY['parametric_model','svg_storage_path','parameter_edit_id'];
  IF TG_OP='UPDATE' THEN
    SELECT jsonb_agg(jsonb_build_array(i->'id', i->'technical_drawing') ORDER BY n)
      INTO previous_state FROM jsonb_array_elements(coalesce(OLD.result_json->'items','[]'::jsonb)) WITH ORDINALITY AS items(i,n)
      WHERE i->'technical_drawing' ?| ARRAY['parametric_model','svg_storage_path','parameter_edit_id'];
  END IF;
  IF next_state IS DISTINCT FROM previous_state THEN RAISE EXCEPTION 'Use the project drawing editor'; END IF;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER trg_protect_parametric_drawing BEFORE INSERT OR UPDATE OF result_json ON public.intake_jobs
FOR EACH ROW EXECUTE FUNCTION public.protect_parametric_drawing();
COMMIT;
