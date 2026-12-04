const clean = (value) => String(value || "").trim();
const pendingLocation =
  /^(?:[-–—]+|to confirm|to be confirmed|tbd|tbc|unknown|pending|destination pending|n\/?a|not (?:specified|provided|stated)|待确认|待確認|未确认|未確認|待定|未知|未提供|未注明)$/i;

export function knownDeliveryLocation(...values) {
  for (const value of values) {
    if (typeof value !== "string") continue;
    const location = value.trim();
    if (location && !pendingLocation.test(location)) return location;
  }
  return "";
}

export function intakeDestination(job, result = job.result_json || {}, legacyLocation = "") {
  const city = knownDeliveryLocation(result.customer_delivery?.city);
  const country = knownDeliveryLocation(result.customer_delivery?.country);
  return knownDeliveryLocation(
    job.destination,
    result.project?.destination,
    result.destination,
    city && country && [city, country].join(", "),
    result.project?.delivery_address,
    result.delivery_address,
    legacyLocation
  );
}

export function projectDisplayDestination(jobs, preferred) {
  const primary = jobs.find((job) => job.sourceMode !== "client_furniture" && job.destination);
  return (
    (preferred?.sourceMode !== "client_furniture" && preferred?.destination) ||
    primary?.destination ||
    preferred?.destination ||
    jobs.find((job) => job.destination)?.destination ||
    ""
  );
}
const validDate = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value;
};

export function readCustomerDelivery(fields = {}) {
  const country = clean(fields.country),
    city = clean(fields.city);
  const kind = fields.kind;
  if (!country || !city || !["arrival", "installation", "undecided"].includes(kind)) return null;
  if (kind === "undecided") return { country, city, kind };
  const start = clean(fields.start),
    end = clean(fields.end);
  if (!validDate(start) || (end && (!validDate(end) || end < start))) return null;
  return { country, city, kind, start, ...(end && end !== start ? { end } : {}) };
}

// Preserve the client's selection through extraction and retries, separately from the factory schedule.
export function applyCustomerDelivery(result, selection) {
  const delivery = readCustomerDelivery(selection || {});
  if (!delivery) return result;
  const arrival = delivery.kind === "arrival";
  return {
    ...result,
    customer_delivery: delivery,
    project: {
      ...result.project,
      destination: [delivery.city, delivery.country].join(", "),
      desired_delivery_date: arrival && !delivery.end ? delivery.start : "",
      delivery_window: arrival && delivery.end ? [delivery.start, delivery.end].join(" – ") : ""
    }
  };
}

export function customerDeliveryLabel(delivery, cn) {
  if (!delivery) return "";
  if (delivery.kind === "undecided") return cn ? "期望日期尚未确定" : "Preferred date undecided";
  const label =
    delivery.kind === "installation"
      ? cn
        ? "期望安装"
        : "Preferred installation"
      : cn
        ? "期望到货"
        : "Preferred arrival";
  return [label, [delivery.start, delivery.end].filter(Boolean).join(" – ")].join(" · ");
}
