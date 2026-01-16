// ═══════════════════════════════════════════════════════════════════════════════
// ULTRALINQ/PLAUD INTERCEPTOR - Specialized for Plaud AI Ecosystem
// ═══════════════════════════════════════════════════════════════════════════════
// Mirrors athena-interceptor but with Plaud-specific endpoint detection.
// ═══════════════════════════════════════════════════════════════════════════════

(function() {
  if (window.__SCC_SENTINEL_ACTIVE__) return;
  window.__SCC_SENTINEL_ACTIVE__ = true;

  const originalFetch = window.fetch;

  const IGNORED_PATTERNS = [
    '/api/debug/feedback',
    'chrome-extension://'
  ];

  const shouldIgnore = (url) => IGNORED_PATTERNS.some(p => url.includes(p));
  const captureLatency = (startTime) => Math.round(performance.now() - startTime);

  const emitTelemetry = (data) => {
    try {
      chrome.runtime.sendMessage({
        type: 'SCC_DEBUG_API',
        ...data,
        system: 'PLAUD',
        timestamp: Date.now()
      });
    } catch (e) {}
  };

  window.fetch = async (...args) => {
    const [resource, config] = args;
    const url = typeof resource === 'string' ? resource : resource.url;

    if (shouldIgnore(url)) {
      return originalFetch(...args);
    }

    const startTime = performance.now();
    let response;

    try {
      response = await originalFetch(...args);
    } catch (error) {
      emitTelemetry({
        source: url,
        status: 'FAILURE',
        payload: { error: error.message },
        latency: captureLatency(startTime)
      });
      throw error;
    }

    const clone = response.clone();

    clone.json().then(data => {
      emitTelemetry({
        source: url,
        payload: data,
        status: response.status,
        latency: captureLatency(startTime),
        correlationId: response.headers.get('x-correlation-id')
      });
    }).catch(() => {
      emitTelemetry({
        source: url,
        payload: { format: 'binary' },
        status: response.status,
        latency: captureLatency(startTime)
      });
    });

    return response;
  };

  console.log(
    "%c[SCC SENTINEL] Plaud/Ultralinq Instrumentation Active",
    "background:#6366f1; color:white; padding: 2px 4px; border-radius: 2px;"
  );
})();
