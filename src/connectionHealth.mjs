// A failed token refresh must remain under the SDK's lock and retry policy.
// Observe only the configured Auth endpoint. Never log a URL, token or request body.
export function observeSessionFetch(baseUrl, fetchRequest, report) {
  const tokenUrl = new URL(baseUrl.replace(/\/$/, "") + "/auth/v1/token");
  let interrupted = false;
  return async (input, init) => {
    const address = typeof input === "string" ? input : (input.url ?? input.href);
    const method = init?.method || input.method || "GET";
    if (method.toUpperCase() !== "POST" || !address?.startsWith(tokenUrl.href + "?")) {
      return fetchRequest(input, init);
    }
    if (new URL(address).searchParams.get("grant_type") !== "refresh_token") return fetchRequest(input, init);
    function reportChange(failed, status) {
      if (failed === interrupted) return;
      interrupted = failed;
      report({ failed, status });
    }
    try {
      const response = await fetchRequest(input, init);
      reportChange(response.status === 429 || response.status >= 500, response.status);
      return response;
    } catch (error) {
      if (error?.name !== "AbortError") reportChange(true, 0);
      throw error;
    }
  };
}

export function sessionUnavailable(error) {
  return (
    error?.name === "AuthSessionMissingError" ||
    error?.status === 401 ||
    ["session_not_found", "refresh_token_not_found", "refresh_token_already_used", "bad_jwt"].includes(error?.code)
  );
}

export function temporaryReadFailure(error) {
  return (
    error?.name === "AuthRetryableFetchError" ||
    error?.status === 429 ||
    error?.status >= 500 ||
    /(?:Failed to fetch|Load failed|NetworkError when attempting to fetch resource)\.?$/i.test(error?.message || "")
  );
}

export async function readServiceResponse(response) {
  const type = response.headers.get("content-type") || "";
  if (response.status === 401 && /text\/html/i.test(type)) {
    throw new Error("Preview access has expired. Re-enter the preview password in another tab, then return here.");
  }
  let data;
  if (/\bjson\b/i.test(type)) {
    try {
      data = await response.json();
    } catch (error) {
      if (error?.name !== "SyntaxError") throw error;
    }
  }
  if (!response.ok) {
    const error = new Error(
      typeof data?.error === "string" ? data.error : `Service request failed (HTTP ${response.status}).`
    );
    error.status = response.status;
    if (data?.requestId) error.requestId = data.requestId;
    throw error;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error(
      "The service returned an unreadable response. Check the current project status before repeating this action."
    );
  }
  return data;
}
