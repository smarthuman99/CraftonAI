const CSS_ERROR = /^Unable to preload CSS for (.+)$/;
const MODULE_ERROR =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Loading chunk [\w-]+ failed/i;

export function isWorkspaceAssetError(error) {
  return (
    error?.code === "WORKSPACE_ASSET_UNAVAILABLE" ||
    CSS_ERROR.test(error?.message || "") ||
    MODULE_ERROR.test(error?.message || "")
  );
}

function unavailable(reason, cause) {
  return Object.assign(new Error("Workspace resources could not be loaded.", { cause }), {
    code: "WORKSPACE_ASSET_UNAVAILABLE",
    reason
  });
}

function assetUrl(value, location) {
  try {
    const url = new URL(value, location.href);
    return url.origin === location.origin && /^\/assets\/.+\.css$/.test(url.pathname) ? url.href : null;
  } catch {
    return null;
  }
}

const restoredLinks = new WeakSet();
function usableStyle(link) {
  // Chromium may expose an opaque, empty CSSStyleSheet after a failed request.
  // A non-null .sheet alone does not prove a same-origin stylesheet was loaded.
  try {
    return restoredLinks.has(link) || (link.sheet?.cssRules.length || 0) > 0;
  } catch {
    return false;
  }
}

export function createStyleRecovery({
  document = globalThis.document,
  fetch = globalThis.fetch,
  location = globalThis.location,
  timeoutMs = 12000
} = {}) {
  const inFlight = new Map();
  const links = () => [...document.querySelectorAll('link[rel="stylesheet"]')];
  const restore = (url) => {
    if (links().some((link) => link.href === url && usableStyle(link))) return Promise.resolve();
    if (inFlight.has(url)) return inFlight.get(url);
    const work = (async () => {
      let response;
      try {
        response = await fetch(url, {
          method: "HEAD",
          credentials: "same-origin",
          cache: "no-store",
          signal: AbortSignal.timeout(timeoutMs)
        });
      } catch (cause) {
        throw unavailable("network", cause);
      }
      if (response.status === 401 || response.status === 403) throw unavailable("preview");
      if (response.status === 404 || response.status === 410) throw unavailable("updated");
      if (!response.ok || !/^text\/css\b/i.test(response.headers.get("content-type") || ""))
        throw unavailable("network");
      const old = links().filter((link) => link.href === url && !usableStyle(link));
      await new Promise((resolve, reject) => {
        const link = document.createElement("link");
        link.rel = "stylesheet";
        link.crossOrigin = "";
        link.href = url;
        const nonce = document.querySelector('meta[property="csp-nonce"]')?.nonce;
        if (nonce) link.nonce = nonce;
        const timer = setTimeout(() => finish(false), timeoutMs);
        function finish(ok) {
          clearTimeout(timer);
          link.onload = link.onerror = null;
          if (ok) {
            restoredLinks.add(link);
            old.forEach((node) => {
              if (!usableStyle(node)) node.remove();
            });
            resolve();
          } else {
            link.remove();
            reject(unavailable("network"));
          }
        }
        link.onload = () => finish(true);
        link.onerror = () => finish(false);
        document.head.appendChild(link);
      });
    })().finally(() => inFlight.delete(url));
    inFlight.set(url, work);
    return work;
  };
  return {
    failedStyles(error) {
      const urls = [
        CSS_ERROR.exec(error?.message || "")?.[1],
        ...links()
          .filter((link) => !usableStyle(link))
          .map((link) => link.href)
      ];
      return urls.map((value) => assetUrl(value, location)).filter(Boolean);
    },
    async restore(urls) {
      // Vite remembers ALL attempted styles, including failures. Restore the
      // entire failed set before retrying its import, never render an unstyled view.
      const results = await Promise.allSettled([...urls].map(restore));
      const failures = results.filter((result) => result.status === "rejected").map((result) => result.reason);
      if (failures.length) throw failures.find((error) => error.reason === "preview") || failures[0];
    }
  };
}

export function createWorkspaceLoader(load, options = {}) {
  let recovery;
  const styles = new Set();
  return async function loadWorkspace() {
    recovery ||= options.recovery || createStyleRecovery(options);
    if (styles.size) await recovery.restore(styles);
    try {
      return await load();
    } catch (error) {
      if (!isWorkspaceAssetError(error)) throw error;
      if (!CSS_ERROR.test(error.message)) throw unavailable("updated", error);
      recovery.failedStyles(error).forEach((url) => styles.add(url));
      if (!styles.size) throw unavailable("network", error);
      await recovery.restore(styles);
      try {
        return await load();
      } catch (retryError) {
        if (!isWorkspaceAssetError(retryError)) throw retryError;
        throw unavailable("updated", retryError);
      }
    }
  };
}
