// ═══════════════════════════════════════════════════════════════════════════════
// INJECTION LAYER - Runtime Instrumentation & Telemetry Capture
// ═══════════════════════════════════════════════════════════════════════════════
// ARCHITECTURAL THEORY:
// This module implements the "Sidecar Proxy" pattern within the browser's
// execution context. By wrapping the native `window.fetch` and `XMLHttpRequest`,
// we achieve non-intrusive observability of the host application's I/O.
//
// SAFETY MECHANISMS:
// 1. Recursive Guard: Explicit checks prevent the interceptor from logging its
//    own telemetry transmissions, avoiding infinite feedback loops (Stack Overflow).
// 2. Performance Isolation: Payload cloning (`response.clone()`) is used to
//    ensure the Sentinel's reading of the stream does not lock the body for
//    the parent application.
// 3. Asynchronous Dispatch: Messages are sent to background service worker
//    for routing to the sidepanel UI.
// ═══════════════════════════════════════════════════════════════════════════════

(function() {
  // Prevent double-injection
  if (window.__SCC_SENTINEL_ACTIVE__) return;
  window.__SCC_SENTINEL_ACTIVE__ = true;

  const originalFetch = window.fetch;

  // Endpoints to ignore (prevent recursion)
  const IGNORED_PATTERNS = [
    '/api/debug/feedback',
    'chrome-extension://',
    'extensions/'
  ];

  const shouldIgnore = (url) => IGNORED_PATTERNS.some(p => url.includes(p));

  // High-Resolution Timer
  const captureLatency = (startTime) => Math.round(performance.now() - startTime);

  // Determine medical system from URL
  const detectSystem = (url) => {
    if (url.includes('athena')) return 'ATHENA';
    if (url.includes('plaud') || url.includes('ultralinq')) return 'PLAUD';
    return 'SCC';
  };

  // Send telemetry to background service worker
  const emitTelemetry = (data) => {
    try {
      chrome.runtime.sendMessage({
        type: 'SCC_DEBUG_API',
        ...data,
        system: detectSystem(data.source),
        timestamp: Date.now()
      });
    } catch (e) {
      // Extension context may be invalid - fail silently
    }
  };

  // Fetch API Proxy
  window.fetch = async (...args) => {
    const [resource, config] = args;
    const url = typeof resource === 'string' ? resource : resource.url;

    // Guard clause: prevent observing the observer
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
        payload: { error: error.message, stage: 'NETWORK_Transport' },
        latency: captureLatency(startTime)
      });
      throw error;
    }

    // Clone response stream for dual-consumption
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
        payload: { format: 'binary/text' },
        status: response.status,
        latency: captureLatency(startTime)
      });
    });

    return response;
  };

  console.log(
    "%c[SCC SENTINEL] Instrumentation Active %c v2.1",
    "background:#10b981; color:white; padding: 2px 4px; border-radius: 2px; font-weight: bold;",
    "color: #94a3b8; font-family: monospace;"
  );
})();
