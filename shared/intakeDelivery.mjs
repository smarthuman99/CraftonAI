const clean = (value) => String(value || "").trim();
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
