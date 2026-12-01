import { readServiceResponse, sessionUnavailable } from "../connectionHealth.mjs";

export const WORKFLOW_AI_URL = import.meta.env?.VITE_AI_SUPPORT_API_URL || "/api/ai-support-chat";

export async function callWorkflowAi(supabaseClient, body, options = {}) {
  const { data, error } = await supabaseClient.auth.getSession();
  if (error && !sessionUnavailable(error)) throw error;
  if (error || !data?.session?.access_token)
    throw new Error(options.loginMessage || "Login expired. Please sign in again.");
  const response = await fetch(WORKFLOW_AI_URL, {
    signal: options.signal,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.session.access_token}`
    },
    body: JSON.stringify(body)
  });
  return readServiceResponse(response);
}

export async function sha256Payload(payload) {
  const digest = await window.crypto.subtle.digest("SHA-256", new window.TextEncoder().encode(JSON.stringify(payload)));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}
