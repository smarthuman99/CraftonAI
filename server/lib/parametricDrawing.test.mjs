import test from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { drawingDimensions } from "./drawingDimensions.mjs";
import { requestDrawingJson, resolveDrawingEvidence } from "./parametricInference.mjs";
import { renderDrawingSvg, editDrawingParameters, modelVersion } from "../../shared/parametricDrawing.mjs";
import { buildEditPlan, drawingSpecification, itemFields } from "../../shared/clientProjectEditing.mjs";
import {
  generateIntakeDrawing,
  parametricReferenceFile,
  technicalDrawingPendingItems,
  applyDrawingWorkerOutcome,
  drawingGeometryInputKey
} from "./technicalDrawing.mjs";
import { verifyProjectedDrawing } from "./parametricDrawingVerification.mjs";
import { clientProjectCommand } from "./clientProjectEditing.mjs";
import { drawingRoutes, enrollExtractedDrawingJob } from "./drawingRollout.mjs";

function routingRegistry(jobs) {
  const rows = new Map();
  const table = {
    upsert: async (row, options) => {
      const key = row.job_id + "/" + row.item_id;
      if (!rows.has(key) || !options?.ignoreDuplicates) rows.set(key, row);
      return {};
    },
    select: () => ({
      in: (_, ids) => {
        const page = {
          order: () => page,
          range: async (a, b) => ({
            data: [...rows.values()]
              .filter((r) => ids.includes(r.job_id))
              .slice(a, b + 1)
              .map((r) => ({ ...r, intake_jobs: jobs.find((j) => j.id === r.job_id) }))
          })
        };
        return page;
      }
    })
  };
  return {
    from: (name) => {
      assert.equal(name, "intake_drawing_pilots");
      return table;
    }
  };
}

const spec = {
  id: "a",
  item_type_en: "Desk",
  quantity: 1,
  image_storage_path: "u/photo.png",
  dimensions_text: "W 500 D 500 H 760 mm"
};
const parameters = [
  ["width", 500],
  ["depth", 500],
  ["height", 760],
  ["edge", 30],
  ["post", 100],
  ["base", 400],
  ["plate", 12]
].map(([key, value]) => ({ key, value, label: key, unit: "mm" }));
const evidence = { parameters, limitations: ["Base construction is hidden."] };
const center = (axis, key) => ["/", ["-", axis, key], 2];
const parts = [
  { id: "top", kind: "box", origin: [0, 0, ["-", "height", "edge"]], size: ["width", "depth", "edge"] },
  {
    id: "post",
    kind: "cylinder",
    origin: [center("width", "post"), center("depth", "post"), "plate"],
    size: ["post", "post", ["-", ["-", "height", "edge"], "plate"]]
  },
  {
    id: "base",
    kind: "cylinder",
    origin: [center("width", "base"), center("depth", "base"), 0],
    size: ["base", "base", "plate"]
  }
];
const project = { id: "p", user_id: "u", lifecycle_status: "active", client_edit_revision: 2 };
function job(item = spec) {
  return { id: "j", project_id: "p", user_id: "u", status: "needs_review", result_json: { items: [item] } };
}
const sample = { version: modelVersion, parameters: parameters.map((p) => ({ ...p, source: "proposed" })), parts };
test("Neon reserves output capacity and a truncated response never becomes a drawing", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (_url, options) => {
      const config = JSON.parse(options.body).generationConfig;
      assert.equal(config.thinkingConfig.thinkingLevel, "LOW");
      assert.equal(config.maxOutputTokens, 32768);
      return Response.json({ candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{text:"{}"}] } }] });
    };
    await assert.rejects(requestDrawingJson("test", "", "gemini-4-neon"), {code: "DRAWING_RESPONSE_INCOMPLETE", message: /MAX_TOKENS/});
  } finally {
    globalThis.fetch = original;
  }
});
test("multi-line FF&E cannot use the whole uploaded image as a product photo", () => {
  const j = job(), file = { mime_type: "image/png", storage_bucket: "intake-files", storage_path: "sheet.png" };
  j.intake_files = [file];
  assert.equal(parametricReferenceFile(j), file);
  j.result_json.items.push({ id: "second" });
  assert.equal(parametricReferenceFile(j), null);
  j.result_json.source_items = j.result_json.items;
  j.result_json.items = [spec];
  assert.equal(parametricReferenceFile(j), null);
});
test("dimension witnesses and labels follow edited shelf elevations, radii, diameters and repetitions", () => {
  const params = {
    width: 1000,
    depth: 500,
    height: 1000,
    counter: 500,
    shelf_top: 750,
    board: 25,
    radius: 100,
    disc: 60,
    columns: 3
  };
  const model = {
    version: modelVersion,
    parameters: Object.entries(params).map(([key, value]) => ({
      key,
      label: key,
      value,
      unit: key === "columns" ? "count" : "mm",
      source: "ffe"
    })),
    parts: [
      { id: "body", kind: "box", origin: [0, 0, 0], size: ["width", "depth", ["-", "counter", 20]] },
      { id: "worktop", kind: "box", origin: [0, 0, ["-", "counter", 20]], size: ["width", "depth", 20] },
      {
        id: "frame",
        kind: "arch",
        origin: [0, 200, "counter"],
        size: ["width", 300, ["-", "height", "counter"]],
        outer_radius: "radius",
        inner_radius: 60,
        side: 40,
        cap: 40
      },
      { id: "shelf", kind: "box", origin: [40, 200, ["-", "shelf_top", "board"]], size: [920, 300, "board"] },
      {
        id: "discs",
        kind: "front_disc",
        origin: [60, 0, 100],
        size: ["disc", 15, "disc"],
        repeat: [{ count: "columns", step: ["disc", 0, 0] }]
      }
    ],
    clearances: [{ from: "worktop", to: "shelf" }]
  };
  const before = renderDrawingSvg(model);
  assert.match(before, /data-callout-value="gap.worktop.shelf">225</);
  const changed = editDrawingParameters(model, { shelf_top: 800, radius: 125, disc: 75, columns: 4 }, "editor", "now");
  const svg = renderDrawingSvg(changed);
  for (const [key, value] of Object.entries({
    shelf_top: "800",
    radius: "R125",
    disc: "Ø75",
    columns: "4 列",
    "gap.worktop.shelf": "275"
  }))
    assert.ok(svg.includes('data-callout-value="' + key + '">' + value + "<"), key);
  assert.equal(verifyProjectedDrawing(svg, changed).inline_dimension_labels, 12);
  assert.throws(
    () =>
      verifyProjectedDrawing(
        svg.replace('data-callout-value="radius">R125', 'data-callout-value="radius">R100'),
        changed
      ),
    /Incorrect inline dimension/
  );
  const corrupt = svg.replace(
    /(data-callout="gap\.worktop\.shelf"[^>]*><path d="M[^"]+ L[-.\d]+ )([-.\d]+)/,
    (_, s, n) => s + (Number(n) + 12)
  );
  assert.notEqual(corrupt, svg);
  assert.throws(() => verifyProjectedDrawing(corrupt, changed), /Incorrect dimension line/);
});
test("perspective correction recovers lengths inside a tilted quadrilateral", () => {
  const pixel = (u, v) => [(20 + 150 * u + 10 * v) / (1 + 0.5 * v), (20 + 130 * v) / (1 + 0.5 * v)];
  const corners = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1]
  ].map(([u, v]) => pixel(u, v));
  const measurement = {
    plane: "front",
    rectangle: { axes: ["width", "height"], corners },
    target: [...pixel(0.2, 0.3), ...pixel(0.6, 0.7)]
  };
  const response = { parameters: [{ key: "diagonal", unit: "mm", label: "试验长度", value: 99, measurement }] };
  const solve = () =>
    resolveDrawingEvidence(
      response,
      { values: { width: 300, depth: 150, height: 400 } },
      { width: 210, height: 180 }
    )[0];
  assert.equal(solve().value, 200);
  assert.equal(solve().measurement.method, "rectified_plane");
  measurement.target = [...pixel(0.2, 0.3), ...pixel(1.2, 0.5)];
  assert.equal(solve().source, "proposed");
  measurement.rectangle.corners[3] = corners[0];
  assert.equal(solve().source, "proposed");
});
test("independent pixel ratios need parallel segments and a known reference", () => {
  const dims = drawingDimensions({ dimensions_text: "1501 x 600 x 900 top section 600" });
  assert.equal(dims.values.height, undefined);
  const measure = { reference: "width", anchor: [10, 20, 110, 20], target: [15, 40, 65, 40], plane: "front" };
  const { parameters: all } = evidence;
  const rsp = { parameters: [...all, { key: "shelf", label: "层板", value: 700, unit: "mm", measurement: measure }] };
  const solve = () => resolveDrawingEvidence(rsp, dims, { width: 200, height: 200 });
  assert.equal(solve().at(-1).value, 750.5);
  measure.target = [15, 40, 15, 90];
  assert.equal(solve().at(-1).source, "proposed");
  assert.equal(solve().find((p) => p.key === "height").source, "proposed");
});
test("legacy intake → private SVG and PNG → project edit → new revision uses cached geometry", async (t) => {
  const priorEngine = process.env.INTAKE_CURVE_ENGINE;
  process.env.INTAKE_CURVE_ENGINE = "legacy";
  t.after(() => { if (priorEngine === undefined) delete process.env.INTAKE_CURVE_ENGINE; else process.env.INTAKE_CURVE_ENGINE = priorEngine; });
  const photo = await sharp({ create: { width: 100, height: 100, channels: 3, background: "white" } })
    .png()
    .toBuffer();
  const objects = new Map(),
    original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    assert.ok(calls <= 2, "redraw unexpectedly used Gemini");
    return Response.json({
      candidates: [
        { finishReason: "STOP", content: { parts: [{ text: JSON.stringify(calls === 1 ? evidence : { parts }) }] } }
      ]
    });
  };
  const j = job();
  const supabase = {
    ...routingRegistry([j]),
    storage: {
      from: () => ({
        download: async () => ({ data: new Blob([photo], { type: "image/png" }) }),
        upload: async (key, bytes) => {
          assert.ok(!objects.has(key));
          objects.set(key, bytes);
          return {};
        }
      })
    }
  };
  try {
    await enrollExtractedDrawingJob(supabase, j, { intake_type: "FFE_SCHEDULE" }, "auto");
    const route = await drawingRoutes(supabase, [j], "auto");
    assert.equal(route(j.id, spec, 0), "parametric");
    assert.equal(technicalDrawingPendingItems(j).length, 1);
    const draw = await generateIntakeDrawing({
      supabase,
      job: j,
      result: j.result_json,
      item: spec,
      itemIndex: 0,
      userId: "u"
    });
    assert.equal(draw.review_status, "reference_only");
    assert.equal(draw.parametric_verification.projected_outlines, 9);
    const active = { ...spec, technical_drawing: draw };
    const cmd = { operation: "edit_drawing", jobId: "j", itemIndex: 0, itemId: "a", changes: { post: 115 } };
    const ws = { project, jobs: [job(active)], requiresReview: false };
    const plan = buildEditPlan(ws, cmd, { requestId: "edit-1", actorId: "u" });
    const edited = plan.patches[0].result_json.items[0];
    const next = await generateIntakeDrawing({
      supabase,
      job: j,
      result: j.result_json,
      item: edited,
      itemIndex: 0,
      userId: "u"
    });
    assert.equal(calls, 2);
    assert.equal(next.current_revision, "R01");
    assert.equal(next.parametric_model.parameters.find((p) => p.key === "post").value, 115);
    assert.deepEqual(next.revisions[0], draw.revisions[0]);
    assert.equal(objects.size, 4);
    const svg = objects.get(next.svg_storage_path).toString();
    assert.equal(verifyProjectedDrawing(svg, next.parametric_model).views, 3);
    assert.throws(() => verifyProjectedDrawing(svg.replace('rx="57.5"', 'rx="27.5"'), next.parametric_model));
    assert.throws(
      () =>
        verifyProjectedDrawing(
          svg.replace('data-parameter="post">115', 'data-parameter="post">105'),
          next.parametric_model
        ),
      /dimension differs/
    );
    assert.throws(() => buildEditPlan(ws, { ...cmd, changes: { post: 9999 } }));
    assert.throws(() => buildEditPlan(ws, { ...cmd, itemId: "wrong" }));
    const claim = {
      startedAt: "before",
      itemId: "a",
      dimensions: { dimensions_text: spec.dimensions_text },
      geometryKey: drawingGeometryInputKey(active)
    };
    assert.equal(applyDrawingWorkerOutcome(job(edited), 0, claim, draw), null);
    assert.equal(technicalDrawingPendingItems({ ...j, client_import_state: "preview" }).length, 0);
  } finally {
    globalThis.fetch = original;
  }
});
test("protected jobs, owner checks and downstream review cover drawing edits", async () => {
  const item = {
    ...spec,
    technical_drawing: { status: "ai_concept", current_revision: "R00", parametric_model: sample }
  };
  const ws = { project, jobs: [job(item)], requiresReview: true };
  const cmd = { operation: "edit_drawing", jobId: "j", itemIndex: 0, itemId: "a", changes: { edge: 35 } };
  const opts = { requestId: "request", actorId: "u" };
  const proposed = buildEditPlan(ws, cmd, opts);
  assert.equal(proposed.outcome, "requested");
  const stored = { ...job(item), ...proposed.patches[0] };
  assert.deepEqual(stored.result_json.items[0], item);
  const approve = {
    operation: "review_request",
    jobId: "j",
    requestId: "request",
    status: "resolved",
    note: "Reviewed."
  };
  assert.throws(() => buildEditPlan({ ...ws, jobs: [stored] }, approve, opts), /staff/);
  const approved = buildEditPlan({ ...ws, jobs: [stored] }, approve, { ...opts, staff: true }).patches[0];
  assert.equal(
    approved.result_json.items[0].technical_drawing.parametric_model.parameters.find((p) => p.key === "edge").value,
    35
  );
  for (const extra of [
    { spreadsheet_review_status: "held" },
    { technical_drawing: { status: "approved_for_manufacture" } }
  ]) {
    assert.throws(() => buildEditPlan({ ...ws, jobs: [job({ ...item, ...extra })] }, cmd, opts));
  }
  const supabase = {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: project }) }) }) })
  };
  await assert.rejects(
    clientProjectCommand({ supabase, user: { id: "other" }, body: { projectId: "p", operation: "read_drawing" } }),
    (e) => e.statusCode === 403
  );
});
test("one item read and one guarded commit cover furniture and drawing changes together", async () => {
  const model = { ...sample, parameters: parameters.map((p) => ({ ...p, source: "ffe" })) };
  const item = {
    ...spec,
    technical_drawing: {
      status: "ai_concept",
      current_revision: "R00",
      draft_storage_path: "u/derived/j/technical-drawings/desk.png",
      svg_storage_path: "u/derived/j/technical-drawings/desk.svg",
      parametric_model: model
    }
  };
  const j = job(item);
  const routing = routingRegistry([j]);
  await enrollExtractedDrawingJob(routing, j, { intake_type: "FFE_SCHEDULE" }, "auto");
  const commits = [];
  const supabase = {
    from(table) {
      if (table === "intake_drawing_pilots") return routing.from(table);
      const query = {
        select: () => query,
        eq: () => query,
        order: () => query,
        range: () => query,
        maybeSingle: () => query,
        then: (resolve) => resolve({ data: { projects: project, intake_jobs: [j] }[table] || [], count: 0 })
      };
      return query;
    },
    storage: { from: () => ({ createSignedUrl: async (path) => ({ data: { signedUrl: "signed/" + path } }) }) },
    rpc: async (name, args) => {
      assert.equal(name, "commit_client_project_edit");
      commits.push(args);
      return {};
    }
  };
  const command = (body) => clientProjectCommand({
    supabase, user: { id: "u" }, body: { projectId: "p", jobId: "j", itemId: "a", itemIndex: 0, ...body }
  });
  const data = await command({ operation: "read_item" });
  assert.deepEqual(data.fields, itemFields(spec));
  assert.equal(data.previewUrl, "signed/" + item.technical_drawing.draft_storage_path);
  assert.deepEqual(data.parameters, model.parameters);
  const changes = { height: 805, post: 115 };
  const fields = { ...data.fields, quantity: "4", name: "Lobby desk", material: "Oak" };
  const edit = { operation: "edit_item_drawing", fields, changes, version: data.version };
  await assert.rejects(command({ ...edit, itemId: "stale" }), /line has changed/);
  await assert.rejects(command({ ...edit, version: "stale" }), /has changed/);
  await assert.rejects(command({ ...edit, fields: { ...fields, quantity: "0" } }), /Quantity/);
  await assert.rejects(command({ ...edit, changes: { post: 9999 } }));
  await assert.rejects(command({ ...edit, fields: { ...fields, dimensions: "new dimensions" } }), /source dimensions/);
  await command(edit);
  assert.equal(commits.length, 1);
  const [commit] = commits;
  assert.equal(commit.p_guard_draft, true);
  assert.equal(commit.p_sync_specs, true);
  const next = commit.p_patches[0].result_json.items[0];
  assert.equal(next.quantity, 4);
  assert.equal(next.item_type_en, "Lobby desk");
  assert.equal(next.material_en, "Oak");
  assert.equal(next.dimensions_text, drawingSpecification(data, changes).dimensionsText);
  assert.equal(next.dimensions.height, 805);
  assert.equal(next.technical_drawing.status, "queued");
  assert.equal(next.technical_drawing.regeneration_reason, "parameter_edit");
  assert.equal(next.technical_drawing.parametric_model.parameters.find((p) => p.key === "post").value, 115);
  assert.equal(next.technical_drawing.revisions.length, 1);
  assert.equal(next.client_revisions[0].previous.quantity, 1);
});

test("a combined change stays pending until the specific revised furniture has been approved", () => {
  const item = { ...spec, technical_drawing: { status: "ai_concept", current_revision: "R00", parametric_model: sample } };
  const ws = { project, jobs: [job(item)], requiresReview: true };
  const cmd = {
    operation: "edit_item_drawing", jobId: "j", itemIndex: 0, itemId: "a", changes: { edge: 35 },
    fields: { ...itemFields(item), quantity: "3" }
  };
  const opts = { requestId: "request", actorId: "u", at: "2026-01-01T00:00:00Z" };
  const plan = buildEditPlan(ws, cmd, opts);
  assert.equal(plan.outcome, "requested");
  const stored = { ...job(item), ...plan.patches[0] };
  assert.deepEqual(stored.result_json.items[0], item);
  assert.equal(stored.result_json.client_change_requests.length, 1);
  const [request] = stored.result_json.client_change_requests;
  assert.equal(request.proposed.quantity, 3);
  assert.equal(request.before_fields.quantity, "1");
  assert.deepEqual(request.changes, cmd.changes);
  const pending = { ...ws, jobs: [stored] };
  assert.throws(() => buildEditPlan(pending, { ...cmd, operation: "edit_item" }, opts), /already open/);
  const approve = { operation: "review_request", jobId: "j", requestId: "request", status: "resolved", note: "Reviewed" };
  const resolve = () => buildEditPlan(pending, approve, { ...opts, staff: true });
  assert.throws(resolve, /Approve the requested specification/);
  stored.review_status = "approved";
  stored.reviewed_at = "2026-01-02T00:00:00Z";
  assert.throws(resolve, /Approve the requested specification/);
  stored.result_json.items[0] = { ...item, quantity: 3 };
  const resolved = resolve().patches[0].result_json;
  assert.equal(resolved.items[0].quantity, 3);
  assert.equal(resolved.items[0].technical_drawing.parametric_model.parameters.find((p) => p.key === "edge").value, 35);
  assert.equal(resolved.client_change_requests[0].status, "resolved");
  stored.result_json.items[0] = request.proposed;
  const installed = resolve().patches[0];
  assert.equal(installed.review_status, undefined);
  assert.equal(installed.result_json.client_change_requests[0].status, "resolved");
});

test("geometry edits fail on impossible values and generated text cannot insert markup", () => {
  assert.throws(() => editDrawingParameters(sample, { width: 0 }, "a", "now"));
  assert.throws(() => editDrawingParameters(sample, { does_not_exist: 1 }, "a", "now"));
  const svg = renderDrawingSvg(sample, "Chair <one>");
  assert.match(svg, /Chair &lt;one&gt;/);
  assert.doesNotMatch(svg, /<one>/);
});
test("pilot and rollback route only the selected line and pause its queued redraw", async () => {
  const j = job(),
    db = routingRegistry([j]);
  await db.from("intake_drawing_pilots").upsert({ job_id: j.id, item_id: "a", enabled: true });
  await enrollExtractedDrawingJob(db, j, { intake_type: "FFE_SCHEDULE" }, "auto");
  const run = await drawingRoutes(db, [j], "pilot"),
    rollback = await drawingRoutes(db, [j], "legacy");
  const pending = { id: "a", technical_drawing: { regeneration_reason: "parameter_edit" } };
  assert.equal(run("j", pending, 0), "parametric");
  assert.equal(run("j", { id: "b" }, 1), "legacy");
  assert.equal(run("other", pending, 0), "paused");
  assert.equal(rollback("j", pending, 0), "paused");
  assert.equal(rollback("j", { id: "b" }, 1), "legacy");
});
test("only new schedules and confirmed same-project imports enter automatic drawing", async () => {
  const original = job(),
    source = { ...job(), id: "00000000-0000-4000-8000-000000000001", client_import_state: "processing" };
  const db = routingRegistry([original, source]);
  const item = { ...spec, source_import: { job_id: source.id, item_index: 0 } };
  original.result_json.items = [item];
  const engine = async () => (await drawingRoutes(db, [original], "auto"))(original.id, item, 0);
  for (const mode of ["pilot", "legacy"]) {
    await enrollExtractedDrawingJob(db, original, { intake_type: "FFE_SCHEDULE" }, mode);
    assert.equal(await engine(), "legacy");
  }
  await enrollExtractedDrawingJob(db, original, { intake_type: "DESIGN_BRIEF" }, "auto");
  assert.equal(await engine(), "legacy");
  await enrollExtractedDrawingJob(db, source, { intake_type: "PROJECT_ADDITION" }, "auto");
  source.client_import_state = "preview";
  assert.deepEqual(technicalDrawingPendingItems(source), []);
  assert.equal(await engine(), "legacy");
  source.client_import_state = "merged";
  assert.equal(await engine(), "parametric");
  assert.equal(
    (await drawingRoutes(db, [source], "auto"))(source.id, { ...spec, id: source.id + "-1" }, 0),
    "parametric"
  );
  source.project_id = "other";
  assert.equal(await engine(), "legacy");
  const file = { intake_type: "PORTAL_FORM" };
  original.brief_text = "Display project: Test\nSource: customer FF&E schedule upload";
  await enrollExtractedDrawingJob(db, original, file, "auto");
  assert.equal(await engine(), "parametric");
  await db.from("intake_drawing_pilots").upsert({ job_id: original.id, item_id: spec.id, enabled: false });
  assert.equal(await engine(), "legacy");
  await db.from("intake_drawing_pilots").upsert({ job_id: original.id, item_id: "@ffe-intake", enabled: false });
  await enrollExtractedDrawingJob(db, original, file, "auto");
  assert.equal((await drawingRoutes(db, [original], "auto"))(original.id, { id: "another" }, 1), "legacy");
  await assert.rejects(
    enrollExtractedDrawingJob(
      { from: () => ({ upsert: async () => ({ error: Error("offline") }) }) },
      original,
      file,
      "auto"
    ),
    /offline/
  );
});
test("database guard permits ordinary clarification changes but seals worker-owned model and revisions", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "create role anon; create role authenticated; create role service_role; create table intake_jobs(id uuid primary key default gen_random_uuid(), result_json jsonb); create function is_crafton_staff() returns boolean language sql as 'select false'; grant select,insert,update on intake_jobs to authenticated;"
    );
    await db.exec(
      await readFile(
        new URL("../../supabase/migrations/20261208_parametric_drawing_edits.sql", import.meta.url),
        "utf8"
      )
    );
    await db.query("insert into intake_jobs(result_json) values($1)", [
      JSON.stringify(job({ ...spec, technical_drawing: { parametric_model: sample } }).result_json)
    ]);
    await db.exec(
      'set role authenticated; update intake_jobs set result_json=result_json||\'{"answer":"yes"}\'::jsonb;'
    );
    await assert.rejects(
      db.exec("insert into intake_drawing_pilots select id,'a',true from intake_jobs"),
      /permission denied/
    );
    await assert.rejects(db.exec("update intake_jobs set result_json='{\"items\":[]}'"), /drawing editor/);
  } finally {
    await db.close();
  }
});
