# Adaptive concept drawing worker

This is an opt-in engine for existing parametric intake jobs. Keep the existing review and release rules. The reference model describes visible design intent. It does not certify fabrication details, tolerances, internal construction or strength.

## Configure and roll back

* Use a virtual environment with Python 3.13. Install the dependencies in requirements.txt. The Open CASCADE package is optional unless CAD export is enabled. Set DRAWING_PYTHON to the absolute interpreter path. Check availability of wheels on the target OS before enabling CAD.
* Set INTAKE_CURVE_ENGINE=adaptive on the technical drawing worker. Leave DRAWING_CAD_EXPORT=0 until a local and private-storage round trip passes. Set it to 1 to include STEP and DXF for supported analytic assemblies. The existing storage bucket must accept private octet-stream files and the generated file sizes. Ship the editing API and the UI alongside the worker.
* Run npm run test:drawing and npm run test:project-editing. Include DRAWING_CAD_EXPORT=1 for the kernel round trip. Verify a new test job using the current site's Gemini, storage and upload settings before applying to production.
* For new work, revert INTAKE_CURVE_ENGINE to the previous value (png_trace, native or legacy) and restart the drawing worker. Keep the compatible reader in place for edits to existing adaptive models. This switch does not delete journals, unlock supplier drawings or requeue existing items. Back up the job and revision paths before any separate migration.

## Data flow

The vision call receives the primary photo and source dimensions, including any project-confirmed design intent. The response is untrusted data. A closed list of supported families routes simple tables and arch frames to procedural geometry, cabinets to analytic solids with optional traced details, and soft seating to silhouette segments. Unknown high-confidence categories are marked for review. Unreliable categories and irreconcilable scopes stop automatic generation.

Reference lengths must be available in the source. Four corners with known perpendicular dimensions allow planar perspective rectification. Parallel pixel ratios assume comparable depth. The optional Python subprocess works on a bounded PNG over stdin. It checks silhouette edges, tangent arcs and shelf lines in the specified upper zone. Missing OpenCV is recorded as a limitation. Grid holdouts measure regularity relative to four corner centres. They cannot prove the real-world diameter or scale.

The editor honors locked dimensions and recalculates derived values. Soft seating edits use a piecewise mapping and can still distort unbound details. Inspect the reference, the SVG and both projections involved. Unconfirmed dimensions should be resolved with the client and factory. Solid CAD files cover the fitted analytic bodies. Engraving, traced accessories, surface finishes, hidden connections and joints are excluded. DXF contains projected outlines on per-part layers in millimetres, including concealed edges, with tessellated ellipses. The dimensioned SVG is the accompanying reference.
