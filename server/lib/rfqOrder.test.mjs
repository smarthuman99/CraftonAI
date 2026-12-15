import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("order confirmation checks current offers and commits approval, decision and production together", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const [project, batch, a, b, first, second] = Array.from({ length: 6 }, () => randomUUID());
  await db.exec(`
    CREATE ROLE authenticated;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid language sql as 'SELECT gen_random_uuid()';
    CREATE FUNCTION auth.jwt() returns jsonb language sql as 'SELECT ''{}''::jsonb';
    CREATE FUNCTION public.is_crafton_staff() returns boolean language sql as 'select false';
    CREATE TABLE projects(id uuid PRIMARY KEY, current_stage integer, selected_supplier jsonb);
    CREATE TABLE rfq_batches(id uuid PRIMARY KEY,project_id uuid,currency text,supplier_ids uuid[]);
    CREATE TABLE supplier_quotes(id uuid PRIMARY KEY,project_id uuid,rfq_batch_id uuid,supplier_id uuid,supplier_name text,
      currency text,total_amount numeric,lead_time_days int,status text,payload jsonb,
      updated_at timestamptz default now(),created_at timestamptz default now());
    CREATE TABLE project_files(project_id uuid,file_group text,sha256 text,payload jsonb,created_at timestamptz default now());
    CREATE TABLE approvals(project_id uuid,stage_id text,approval_type text,status text,reviewer_id uuid,reviewer_name text,
      notes text,reviewed_at timestamptz,payload jsonb);
    CREATE TABLE workflow_events(project_id uuid,stage_id text,event_type text,actor text,message_cn text,message_en text,payload jsonb);
    INSERT INTO projects VALUES ('${project}',7,NULL);
    INSERT INTO rfq_batches VALUES ('${batch}','${project}','USD',ARRAY['${a}','${b}']::uuid[]);
  `);
  await db.exec(
    await readFile(new URL("../../supabase/migrations/20261215_confirm_supplier_order.sql", import.meta.url), "utf8")
  );
  const offers = [first, second].map((id, i) => ({
    id,
    supplierId: [a, b][i],
    currency: "USD",
    normalizedTotal: 200 - i * 10,
    leadTimeDays: 32 + i,
    commerciallyExecutable: true
  }));
  for (const row of offers) {
    await db.query(`INSERT INTO supplier_quotes VALUES ($1,$2,$3,$4,'Test','USD',$5,30,'quoted',$6)`, [
      row.id,
      project,
      batch,
      row.supplierId,
      row.normalizedTotal,
      JSON.stringify({ ai_analysis: { analysisHash: "hash" }, line_items: [{ lead_time_days: row.leadTimeDays }] })
    ]);
  }
  await db.query("INSERT INTO project_files VALUES ($1,'quote_analysis','hash',$2)", [
    project,
    JSON.stringify({ analysis: { rfqBatchId: batch, recommendation: { quoteId: first }, quotes: offers } })
  ]);
  const choose = (id = second, hash = "hash") =>
    db.query("SELECT confirm_supplier_order($1,$2,$3,$4)", [project, batch, id, hash]);
  const state = async () =>
    (
      await db.query(`SELECT current_stage,selected_supplier->>'id' AS chosen,
    (SELECT count(*)::int FROM approvals) AS approvals,
    (SELECT count(*)::int FROM workflow_events) AS events,
    (SELECT count(*)::int FROM supplier_quotes WHERE status <> 'quoted') AS resolved FROM projects`)
    ).rows[0];
  await assert.rejects(choose(), /Staff access required/);
  await db.exec("CREATE OR REPLACE FUNCTION public.is_crafton_staff() returns boolean language sql as 'select true'");
  await assert.rejects(choose(second, "stale"), /No eligible quote/);
  await db.exec("UPDATE supplier_quotes SET total_amount=total_amount+1");
  await assert.rejects(choose(), /Refresh and compare again/);
  await db.exec(
    "UPDATE supplier_quotes SET total_amount=total_amount-1; ALTER TABLE workflow_events ADD CONSTRAINT fail_event CHECK(false)"
  );
  await assert.rejects(choose(), /fail_event/);
  assert.deepEqual(await state(), { current_stage: 7, chosen: null, approvals: 0, events: 0, resolved: 0 });
  await db.exec("ALTER TABLE workflow_events DROP CONSTRAINT fail_event");
  await choose();
  await choose();
  await assert.rejects(choose(first), /already confirmed/);
  assert.deepEqual(await state(), { current_stage: 9, chosen: second, approvals: 1, events: 1, resolved: 2 });
});
