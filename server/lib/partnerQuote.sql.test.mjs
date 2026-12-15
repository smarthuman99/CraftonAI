import { analyzeQuotesDeterministically } from "./quoteAnalyzer.mjs";
import { latestQuotesForBatch, currentComparison, canAward } from "../../src/components/sourcingWorkflow.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

const migration = (name) => readFile(new URL("../../supabase/migrations/" + name + ".sql", import.meta.url), "utf8");
test("S07 records one current quote and immutable receipts with the existing schema. S08 closes the order", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const events = await migration("20260627_intake_pipeline");
  const base = await migration("20260708_admin_operations_workspace");
  const extra = await migration("20260714_complete_admin_workflow");
  await db.exec(`
 create role anon;create role authenticated;create role service_role;
 create schema auth;create table auth.users(id uuid primary key);
 create table projects(id uuid primary key,current_stage int,selected_supplier jsonb,lifecycle_status text default 'active');
 create table intake_jobs(id uuid primary key);
 ${events.match(/CREATE TABLE IF NOT EXISTS workflow_events [^;]+;/i)[0]}
 ${base.match(/CREATE TABLE IF NOT EXISTS public\.(?:suppliers|rfq_batches|supplier_quotes|project_files|approvals) [^;]+;/gi).join("\n")}
 ${extra.match(/ALTER TABLE public\.(?:suppliers|rfq_batches|supplier_quotes)\s+[^;]+;/gi).join("\n")}`);
  await db.exec(await migration("20261216_partner_quote"));
  const [p, b, s, w] = Array.from({ length: 4 }, () => randomUUID());
  const payload = {
    version: 2,
    document: { items: [{ quantity: 2 }] },
    dispatch: { recipients: [{ supplierId: s, method: "portal", status: "sent", workbookId: w, version: 2 }] }
  };
  await db.query("insert into projects(id,current_stage) values ($1,6)", [p]);
  await db.query("insert into suppliers(id,name) values ($1,'Example')", [s]);
  await db.query(
    "insert into rfq_batches(id,project_id,status,due_at,supplier_ids,payload) values ($1,$2,'sent',now()+interval '1 day',array[$3::uuid],$4)",
    [b, p, s, JSON.stringify(payload)]
  );
  const receive = async (hash, previous = null, quantity = 2, wb = w) =>
    db.query("select receive_partner_quote($1,$2,$3,$4,$5,$6,$7,$8) as id", [
      p,
      b,
      s,
      wb,
      2,
      JSON.stringify({ line_items: [{ quantity, unit_price: 10, line_total: 7 }], lead_time_days: 32 }),
      JSON.stringify({ sha256: hash, path: "test", name: "quote.xlsx" }),
      previous
    ]);
  const status = async () =>
    (
      await db.query(
        "select q.id,q.updated_at::text as stamp,q.total_amount::float as amount,q.status,p.current_stage as stage,(select count(*)::integer from workflow_events) as receipts,(select count(*)::integer from project_files) as files from supplier_quotes q join projects p on p.id=q.project_id"
      )
    ).rows;
  await db.exec("set role authenticated");
  await assert.rejects(receive("a"), /permission denied/);
  await db.exec("reset role");
  await assert.rejects(receive("a", null, 2, randomUUID()), /invitation closed/);
  await assert.rejects(receive("a", null, 10), /Invalid quote lines/);
  const first = (await receive("a")).rows[0];
  await receive("a");
  const saved = await status();
  assert.deepEqual(saved, [
    { id: first.id, stamp: saved[0].stamp, amount: 20, stage: 7, receipts: 1, files: 1, status: "quoted" }
  ]);
  await assert.rejects(receive("b"), /Stale quote/);
  await receive("b", saved[0].stamp);
  const revised = await status();
  assert.equal(revised.length, 1);
  assert.equal(revised[0].receipts, 2);
  assert.equal(revised[0].files, 2);
  await db.exec("update rfq_batches set due_at=now()-interval '1 day'");
  await assert.rejects(receive("d", revised[0].stamp), /invitation closed/);
  await db.exec("update rfq_batches set due_at=now()+interval '1 day'");
  // Run the same analyzer, sourcing helpers and S08 production handoff used by the console.
  const s2 = randomUUID();
  payload.dispatch.recipients.push({ ...payload.dispatch.recipients[0], supplierId: s2 });
  await db.query("insert into suppliers(id,name) values ($1,'Another Company')", [s2]);
  await db.query("update rfq_batches set supplier_ids=array[$1::uuid,$2::uuid],payload=$3", [
    s,
    s2,
    JSON.stringify(payload)
  ]);
  await db.query("select receive_partner_quote($1,$2,$3,$4,2,$5,$6,null)", [
    p,
    b,
    s2,
    w,
    JSON.stringify({ line_items: [{ quantity: 2, unit_price: 18 }], lead_time_days: 40 }),
    JSON.stringify({ sha256: "other", name: "reply.xlsx" })
  ]);
  const rfq = (await db.query("select * from rfq_batches")).rows[0];
  const load = async () => latestQuotesForBatch(rfq, (await db.query("select * from supplier_quotes")).rows);
  const quotes = await load();
  assert.equal(quotes.length, 2);
  assert.equal(quotes[0].payload.source, "partner");
  const analysis = analyzeQuotesDeterministically({ project: { id: p }, rfq, quotes });
  const hash = "tested-comparison";
  assert.equal(analysis.quotes.find((r) => r.supplierId === s).normalizedTotal, 20);
  await db.query(
    "insert into project_files(project_id,file_group,file_name,sha256,payload) values ($1,'quote_analysis','analysis.json',$2,$3)",
    [p, hash, JSON.stringify({ analysis })]
  );
  await db.query("update supplier_quotes set payload=payload||$1::jsonb", [
    JSON.stringify({ ai_analysis: { analysisHash: hash } })
  ]);
  const latest = await load();
  const files = (await db.query("select * from project_files order by created_at desc")).rows;
  const comparison = currentComparison(rfq, latest, files);
  assert.ok(
    canAward(
      latest.find((q) => q.id === first.id),
      comparison,
      rfq
    )
  );
  await db.exec(
    "create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;create function auth.uid() returns uuid language sql as $$ select null::uuid $$;create function public.is_crafton_staff() returns boolean language sql as $$ select true $$;"
  );
  await db.exec(await migration("20261215_confirm_supplier_order"));
  await db.query("select confirm_supplier_order($1,$2,$3,$4)", [p, b, first.id, hash]);
  const project = (await db.query("select * from projects")).rows[0];
  assert.equal(project.current_stage, 9);
  assert.equal(project.selected_supplier.supplier_id, s);
  assert.equal((await load()).find((q) => q.supplier_id === s2).status, "not_selected");
  await assert.rejects(receive("c", revised[0].stamp), /invitation closed/);
});
