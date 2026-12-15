-- The comparison, approval and production handoff must agree even on retries.
CREATE OR REPLACE FUNCTION public.confirm_supplier_order(
  p_project_id uuid, p_batch_id uuid, p_quote_id uuid, p_analysis_hash text
) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, pg_temp AS $$
DECLARE
  project_row public.projects%ROWTYPE;
  batch public.rfq_batches%ROWTYPE;
  winner public.supplier_quotes%ROWTYPE;
  analysis jsonb;
  decision jsonb;
  actor_name text := coalesce(nullif(auth.jwt()->'user_metadata'->>'full_name',''), 'Crafton');
BEGIN
  IF NOT coalesce(public.is_crafton_staff(), false) THEN
    RAISE EXCEPTION 'Staff access required' USING ERRCODE='42501';
  END IF;
  SELECT * INTO STRICT project_row FROM public.projects WHERE id=p_project_id FOR UPDATE;
  IF project_row.selected_supplier IS NOT NULL OR project_row.current_stage >= 9 THEN
    IF project_row.selected_supplier->>'id' = p_quote_id::text
       AND project_row.selected_supplier->>'rfq_batch_id' = p_batch_id::text THEN
      RETURN;
    END IF;
    RAISE EXCEPTION '订单已经确认，请刷新后查看。 / Order already confirmed.';
  END IF;
  SELECT * INTO STRICT batch FROM public.rfq_batches WHERE id=p_batch_id AND project_id=p_project_id FOR UPDATE;
  PERFORM 1 FROM public.supplier_quotes WHERE project_id=p_project_id ORDER BY id FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.supplier_quotes WHERE project_id=p_project_id AND status='selected') THEN
    RAISE EXCEPTION '已有中选供应商，请刷新后查看。 / Supplier already selected.';
  END IF;

  SELECT payload->'analysis' INTO analysis FROM public.project_files
    WHERE project_id=p_project_id AND file_group='quote_analysis' AND sha256=p_analysis_hash
      AND payload->'analysis'->>'rfqBatchId'=p_batch_id::text
    ORDER BY created_at DESC LIMIT 1;
  IF analysis->'recommendation'->>'quoteId' IS NULL OR
     coalesce(jsonb_array_length(analysis->'quotes'),0) < 2 OR
     NOT EXISTS (SELECT 1 FROM jsonb_array_elements(analysis->'quotes') offer
       WHERE offer->>'id'=p_quote_id::text AND (offer->>'commerciallyExecutable')::boolean
         AND (offer->>'normalizedTotal')::numeric>0) THEN
    RAISE EXCEPTION '请先完成比价并选择符合条件的报价。 / No eligible quote.';
  END IF;

  -- A revised or newly arrived quote invalidates the decision shown in the browser.
  IF EXISTS (
    WITH latest AS (
      SELECT DISTINCT ON (supplier_id) id, supplier_id, currency, total_amount,
             greatest(coalesce(lead_time_days,0), (
               SELECT max(coalesce(nullif(line->>'lead_time_days',''),nullif(line->>'leadTimeDays',''),'0')::numeric)
               FROM jsonb_array_elements(CASE WHEN jsonb_typeof(payload->'line_items')='array'
                 THEN payload->'line_items' ELSE '[]'::jsonb END) line
             )) AS lead_time_days,
             payload->'ai_analysis'->>'analysisHash' AS hash
      FROM public.supplier_quotes WHERE project_id=p_project_id AND rfq_batch_id=p_batch_id
      ORDER BY supplier_id, updated_at DESC, created_at DESC, id
    )
    SELECT 1 FROM latest q FULL JOIN jsonb_array_elements(analysis->'quotes') offer
      ON q.id::text=offer->>'id'
    WHERE q.id IS NULL OR offer IS NULL OR q.supplier_id IS NULL
      OR q.supplier_id::text IS DISTINCT FROM (offer->>'supplierId')
      OR q.hash IS DISTINCT FROM p_analysis_hash
      OR q.currency IS DISTINCT FROM batch.currency
      OR q.currency IS DISTINCT FROM (offer->>'currency')
      OR round(q.total_amount::numeric,2) IS DISTINCT FROM (offer->>'normalizedTotal')::numeric
      OR coalesce(q.lead_time_days,0) <> coalesce((offer->>'leadTimeDays')::int,0)
  ) THEN
    RAISE EXCEPTION '报价已变化或币种不一致，请刷新并重新比价。 / Refresh and compare again.';
  END IF;

  UPDATE public.supplier_quotes SET status='selected'
    WHERE id=p_quote_id AND project_id=p_project_id AND rfq_batch_id=p_batch_id
      AND supplier_id=ANY(batch.supplier_ids)
    RETURNING * INTO STRICT winner;
  UPDATE public.supplier_quotes SET status='not_selected'
    WHERE project_id=p_project_id AND rfq_batch_id=p_batch_id AND id<>p_quote_id;
  decision := jsonb_build_object(
    'quote_id',winner.id,'supplier_id',winner.supplier_id,'rfq_batch_id',p_batch_id,
    'total_amount',winner.total_amount,'currency',winner.currency,'analysis_hash',p_analysis_hash,
    'comparison_score',winner.payload->'ai_analysis'->'totalScore',
    'ai_rank',winner.payload->'ai_analysis'->'rank',
    'ai_recommended',winner.payload->'ai_analysis'->'recommended'
  );
  INSERT INTO public.approvals(project_id, stage_id, approval_type, status, reviewer_id, reviewer_name, notes, reviewed_at, payload)
    VALUES(p_project_id,'S08','supplier_selection','approved',auth.uid(),actor_name,
      format('%s · %s %s',winner.supplier_name,winner.total_amount,winner.currency),now(),decision);
  INSERT INTO public.workflow_events(project_id,stage_id,event_type,actor,message_cn,message_en,payload)
    VALUES(p_project_id,'S08','supplier_selected',actor_name,
      format('已选定 %s，订单转入生产。',winner.supplier_name),
      format('Order confirmed with %s for production.',winner.supplier_name),decision);
  UPDATE public.projects SET current_stage=9,selected_supplier=to_jsonb(winner) WHERE id=p_project_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Production handoff failed'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.confirm_supplier_order(uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.confirm_supplier_order(uuid,uuid,uuid,text) TO authenticated;
