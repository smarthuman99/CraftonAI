import { execFile } from "node:child_process";
import { mkdtemp, readFile, unlink, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { drawingGeometry } from "../../shared/parametricDrawing.mjs";

export async function exportDrawingCad(model) {
  if (!model?.adaptive || !model.parts) throw new Error("Only analytic component models support CAD export.");
  const geometry = drawingGeometry(model);
  const folder = await mkdtemp(join(tmpdir(), "crafton-geometry-"));
  const prefix = join(folder, "concept");
  try {
    await new Promise((resolve, reject) => {
      const proc = execFile(
        process.env.DRAWING_PYTHON || (process.platform === "win32" ? "python" : "python3"),
        [fileURLToPath(new URL("../geometry/export_cad.py", import.meta.url)), prefix],
        { windowsHide: true, timeout: 90000, maxBuffer: 1024 * 1024 },
        (err) => (err ? reject(new Error("Unable to export and verify CAD bodies.")) : resolve())
      );
      proc.stdin.on("error", () => {});
      proc.stdin.end(JSON.stringify(geometry));
    });
    const step = await readFile(prefix + ".step"),
      dxf = await readFile(prefix + ".dxf");
    if (!step.toString("ascii", 0, 24).includes("ISO-10303-21") || !dxf.toString("ascii").trim().endsWith("EOF"))
      throw new Error("Invalid CAD document.");
    return { step, dxf };
  } finally {
    for (const ext of [".step", ".dxf"]) await unlink(prefix + ext).catch(() => {});
    await rmdir(folder).catch(() => {});
  }
}
