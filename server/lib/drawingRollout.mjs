// The service-only allowlist targets immutable intake job and line IDs.
export async function drawingRoutes(supabase, jobIds, mode = process.env.INTAKE_DRAWING_MODE || "pilot") {
  if (mode === "parametric") return () => "parametric";
  const enabled = new Set();
  if (mode === "pilot" && jobIds.length) {
    const { data, error } = await supabase
      .from("intake_drawing_pilots")
      .select("job_id,item_id")
      .in("job_id", jobIds)
      .eq("enabled", true);
    if (error && !["PGRST205", "42P01"].includes(error.code)) throw error;
    for (const row of data || []) enabled.add(row.job_id + "/" + row.item_id);
  }
  return (jobId, item, index) => {
    if (enabled.has(jobId + "/" + (item.id || "DRAFT-ITEM-" + (index + 1)))) return "parametric";
    const reason = item.technical_drawing?.regeneration_reason;
    return ["parameter_edit", "vector_requested"].includes(reason) ? "paused" : "legacy";
  };
}
