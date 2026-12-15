-- Called by the isolated partner service only. The browser never receives this DB role.
create or replace function public.receive_partner_quote(
  p_project uuid,p_batch uuid,p_supplier uuid,p_workbook uuid,p_version integer,
  p_quote jsonb,p_file jsonb,p_previous timestamptz
) returns uuid language plpgsql security invoker set search_path=public,pg_temp as $$
declare
  pr public.projects%rowtype;
  b public.rfq_batches%rowtype;
  s public.suppliers%rowtype;
  q public.supplier_quotes%rowtype;
  total numeric;
  qty numeric;
  file_info jsonb;
begin
  -- Same lock order as confirm_supplier_order. No revision after award.
  select * into strict pr from public.projects where id=p_project for update;
  select * into strict b from public.rfq_batches where id=p_batch and project_id=p_project for update;
  select * into strict s from public.suppliers where id=p_supplier;
  if coalesce(pr.lifecycle_status,'active')<>'active' or coalesce(pr.current_stage,0) not between 6 and 8 or pr.selected_supplier is not null or
    exists(select 1 from public.supplier_quotes where project_id=p_project and status='selected') or
    b.status is distinct from 'sent' or b.due_at is null or b.due_at<=clock_timestamp() or
    coalesce((to_jsonb(s)->>'is_active')::boolean,true)=false or coalesce(to_jsonb(s)->>'status','active')<>'active' or
    (to_jsonb(s)->>'verified')='false' or (to_jsonb(s)->>'is_verified')='false' or
    not coalesce(p_supplier=any(b.supplier_ids),false) or
    (b.payload->>'version')::integer is distinct from p_version or
    not exists(select 1 from jsonb_array_elements(b.payload->'dispatch'->'recipients') r
      where r->>'supplierId'=p_supplier::text and r->>'method'='portal' and r->>'status'='sent'
      and r->>'workbookId'=p_workbook::text and r->>'version'=p_version::text)
    then raise exception 'Partner invitation closed'; end if;
  select * into q from public.supplier_quotes where project_id=p_project and rfq_batch_id=p_batch
    and supplier_id=p_supplier order by updated_at desc,created_at desc,id limit 1 for update;
  if q.id is not null and q.payload->'supplier_quote_file'->>'sha256'=p_file->>'sha256' then return q.id; end if;
  if q.updated_at is distinct from p_previous then raise exception 'Stale quote'; end if;
  if jsonb_array_length(p_quote->'line_items') is distinct from jsonb_array_length(b.payload->'document'->'items')
    or exists(select 1 from jsonb_array_elements(p_quote->'line_items') with ordinality as t(item,i)
       where (item->>'quantity')::numeric is distinct from coalesce(b.payload->'document'->'items'->(i::int-1)->>'quantity',b.payload->'document'->'items'->(i::int-1)->>'qty')::numeric
       or coalesce((item->>'unit_price')::numeric,0)<=0) then raise exception 'Invalid quote lines'; end if;
  select round(sum((line->>'quantity')::numeric*(line->>'unit_price')::numeric),2),sum((line->>'quantity')::numeric)
    into total,qty from jsonb_array_elements(p_quote->'line_items') line;
  if coalesce(total,0)<=0 or coalesce((p_quote->>'lead_time_days')::integer,0)<1 then raise exception 'Invalid amount or lead time'; end if;

  file_info:=jsonb_build_object('storage_bucket','intake-files','storage_path',p_file->>'path','file_name',p_file->>'name',
    'mime_type',p_file->>'mimeType','size',p_file->'size','sha256',p_file->>'sha256');
  if q.id is null then
    insert into public.supplier_quotes(project_id,rfq_batch_id,supplier_id,supplier_name,currency,total_amount,unit_price,status)
      values(p_project,p_batch,s.id,s.name,b.currency,total,total/qty,'quoted') returning * into q;
  end if;
  update public.supplier_quotes set supplier_name=s.name,total_amount=total,unit_price=total/qty,currency=b.currency,
    status='quoted',received_at=now(),updated_at=now(),quote_code=p_quote->>'quote_code',moq=(p_quote->>'moq')::int,
    lead_time_days=(p_quote->>'lead_time_days')::int,payment_terms=p_quote->>'payment_terms',
    material_confirmation=p_quote->>'material_confirmation',validity_until=(p_quote->>'validity_until')::date,
    risk_notes=p_quote->>'risk_notes',notes=p_quote->>'notes',ai_verdict=null,recommendation=null,
    quality_score=coalesce(nullif(to_jsonb(s)->>'rating','')::numeric*20,nullif(to_jsonb(s)->>'quality_score','')::numeric,80),
    reliability_score=coalesce(nullif(to_jsonb(s)->>'reliability_score','')::numeric,80),
    payload=jsonb_build_object('source','partner','workbook_id',p_workbook,'version',p_version,'supplier_quote_file',file_info,
      'supplier_return',p_quote->'supplier_return','line_items',p_quote->'line_items')
    where id=q.id;
  insert into public.project_files(project_id,stage_id,file_group,file_name,file_path,sha256,audit_hash,payload)
    values(p_project,'S07','supplier_quote',p_file->>'name',p_file->>'path',p_file->>'sha256',p_file->>'sha256',
      file_info||jsonb_build_object('supplier_id',p_supplier,'rfq_batch_id',p_batch,'quote_id',q.id,'source','partner'));
  insert into public.workflow_events(project_id,stage_id,event_type,actor,message_cn,message_en,payload)
    values(p_project,'S07','supplier_quote_received',s.name,s.name||' 已通过工作台回传报价。',s.name||' submitted a quote via the portal.',
      jsonb_build_object('supplier_id',p_supplier,'rfq_batch_id',p_batch,'quote_id',q.id));
  update public.projects set current_stage=7 where id=p_project;
  return q.id;
end;
$$;
revoke all on function public.receive_partner_quote(uuid,uuid,uuid,uuid,integer,jsonb,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.receive_partner_quote(uuid,uuid,uuid,uuid,integer,jsonb,jsonb,timestamptz) to service_role;
