BEGIN;

-- A manually submitted line has its own source photo and job. Re-reading the
-- original schedule cannot overwrite it, and it does not count as another order.
CREATE OR REPLACE FUNCTION public.commit_client_furniture_line(
  p_project_id uuid, p_owner_id uuid, p_revision bigint, p_expected_jobs jsonb,
  p_patches jsonb, p_guard_draft boolean, p_actor_id uuid, p_operation text,
  p_furniture_job jsonb
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  line_job intake_jobs;
  source_file intake_files;
  line jsonb;
BEGIN
  -- Reuse the project lock, lifecycle/quote guards, version checks and event log.
  PERFORM commit_client_project_edit(p_project_id, p_owner_id, p_revision, p_expected_jobs,
    '{}'::jsonb, p_patches, p_guard_draft, false, p_actor_id, p_operation);

  IF p_operation = 'add_item' THEN
    SELECT * INTO source_file FROM intake_files WHERE id = (p_furniture_job->>'fileId')::uuid FOR UPDATE;
    IF source_file.id IS NULL OR source_file.user_id IS DISTINCT FROM p_owner_id
      OR p_actor_id IS DISTINCT FROM p_owner_id
      OR (source_file.project_id IS NOT NULL AND source_file.project_id <> p_project_id)
      THEN RAISE EXCEPTION 'File access denied'; END IF;
    UPDATE intake_files SET project_id = p_project_id WHERE id = source_file.id;
    INSERT INTO intake_jobs(id, project_id, user_id, requested_by, intake_file_id, project_name, destination,
      status, step, review_status, client_import_state, result_json)
    SELECT (p_furniture_job->>'id')::uuid, p.id, p.user_id, p_actor_id, source_file.id, p.name, p.client_contact,
      'needs_review', 'cho_review', 'pending', p_furniture_job->>'client_import_state', p_furniture_job->'result_json'
    FROM projects p WHERE p.id = p_project_id RETURNING * INTO line_job;
  ELSIF p_operation = 'review_request' THEN
    SELECT * INTO STRICT line_job FROM intake_jobs
    WHERE id = (p_furniture_job->>'id')::uuid AND project_id = p_project_id
      AND client_import_state = 'merged' AND result_json->>'source_mode' = 'client_furniture';
  ELSE
    RAISE EXCEPTION 'Unsupported furniture operation';
  END IF;

  IF line_job.client_import_state = 'merged' THEN
    line := line_job.result_json->'items'->0;
    INSERT INTO specifications(project_id, user_id, item_type_cn, item_type_en, quantity,
      material_cn, material_en, original_unit_price, unit_price, notes_cn, notes_en)
    VALUES(p_project_id, p_owner_id, line->>'item_type_cn', line->>'item_type_en', (line->>'quantity')::integer,
      line->>'material_cn', line->>'material_en', 0, 0, line->>'notes_cn', line->>'notes_en');
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.commit_client_furniture_line(uuid, uuid, bigint, jsonb, jsonb, boolean, uuid, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.commit_client_furniture_line(uuid, uuid, bigint, jsonb, jsonb, boolean, uuid, text, jsonb)
  TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
