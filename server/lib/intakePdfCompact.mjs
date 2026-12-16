import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";
import { PDFDocument, PDFArray, PDFDict, PDFRawStream, PDFName, PDFRef, decodePDFRawStream } from "pdf-lib";

const key = PDFName.of;
const allowed = new Set([
  "/BitsPerComponent",
  "/ColorSpace",
  "/Filter",
  "/Height",
  "/Width",
  "/Length",
  "/Type",
  "/Subtype"
]);

// Only remove ASCII85 wrapping around an existing Flate stream. Never resize, change
// colour models, substitute mask/ICC resources or touch the customer's stored object.
function unpack(stream) {
  const dict = stream.dict;
  const value = (name) => String(dict.get(key(name)));
  if (
    value("Subtype") !== "/Image" ||
    value("Type") !== "/XObject" ||
    value("BitsPerComponent") !== "8" ||
    value("ColorSpace") !== "/DeviceRGB" ||
    dict.keys().some((k) => !allowed.has(String(k)))
  )
    return;
  const width = Number(value("Width")),
    height = Number(value("Height"));
  const length = width * height * 3;
  if (![width, height].every((n) => Number.isSafeInteger(n) && n > 0) || length > 32 * 1024 * 1024) return;
  const filter = value("Filter");
  let data = stream.contents;
  if (filter === "[ /ASCII85Decode /FlateDecode ]") {
    const wrapper = dict.clone();
    wrapper.set(key("Filter"), key("ASCII85Decode"));
    data = decodePDFRawStream(PDFRawStream.of(wrapper, data)).decode();
    if (inflateSync(data, { maxOutputLength: length }).length !== length) return;
  } else if (filter !== "/FlateDecode") return;
  const updated = dict.clone();
  updated.set(key("Filter"), key("FlateDecode"));
  return {
    stream: PDFRawStream.of(updated, data),
    hash: createHash("sha256")
      .update(width + "x" + height + ":")
      .update(data)
      .digest("hex"),
    length
  };
}

function redirectImages(context, duplicates) {
  const pending = context.enumerateIndirectObjects().map(([, object]) => object);
  const seen = new Set();
  while (pending.length) {
    const obj = pending.pop();
    if (seen.has(obj)) continue;
    seen.add(obj);
    if (obj instanceof PDFRawStream) pending.push(obj.dict);
    if (!(obj instanceof PDFDict || obj instanceof PDFArray)) continue;
    const entries = obj instanceof PDFDict ? obj.entries() : obj.asArray().entries();
    for (const [k, val] of entries) {
      if (val instanceof PDFRef) {
        if (duplicates.has(val)) obj.set(k, duplicates.get(val));
      } else pending.push(val);
    }
  }
  for (const ref of duplicates.keys()) context.delete(ref);
}

export async function compactPdf(buffer, pageCount) {
  const original = { buffer, duplicates: 0 };
  try {
    const doc = await PDFDocument.load(buffer, { updateMetadata: false, throwOnInvalidObject: true });
    if (doc.getPageCount() !== pageCount || doc.catalog.has(key("AcroForm")) || doc.catalog.has(key("Perms")))
      return original;
    const unique = new Map(),
      duplicates = new Map();
    let changed = false,
      processed = 0;
    for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
      if (!(object instanceof PDFRawStream)) continue;
      const image = unpack(object);
      if (!image) continue;
      processed += image.length;
      if (processed > 256 * 1024 * 1024) return original;
      if (unique.has(image.hash)) duplicates.set(ref, unique.get(image.hash));
      else {
        unique.set(image.hash, ref);
        doc.context.assign(ref, image.stream);
        changed ||= image.stream.contents.length < object.contents.length;
      }
    }
    if (!duplicates.size && !changed) return original;
    if (duplicates.size) redirectImages(doc.context, duplicates);
    const output = Buffer.from(await doc.save({ addDefaultPage: false, updateFieldAppearances: false }));
    if (
      output.length >= buffer.length ||
      (await PDFDocument.load(output, { updateMetadata: false })).getPageCount() !== pageCount
    )
      return original;
    return { buffer: output, duplicates: duplicates.size };
  } catch {
    // Unsupported PDFs still have the unmodified upload and page-review routes.
    return original;
  }
}
