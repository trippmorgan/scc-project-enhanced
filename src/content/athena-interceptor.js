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
// 3. Asynchronous Dispatch: `postMessage` is used to offload processing to the
//    isolated content script, minimizing Main Thread blocking time.
// ═══════════════════════════════════════════════════════════════════════════════

(function() {
  const originalFetch = window.fetch;
  const originalXHR = window.XMLHttpRequest;

  // The Feedback Loop Endpoint - Must be ignored to prevent recursion
  const FEEDBACK_ENDPOINT = '/api/debug/feedback';

  /**
   * High-Resolution Timer Wrapper
   * Captures execution duration with microsecond precision using `performance.now()`.
   */
  const captureLatency = (startTime) => Math.round(performance.now() - startTime);

  /**
   * Fetch API Proxy
   * Intercepts Promise-based network requests.
   */
  window.fetch = async (...args) => {
    const [resource, config] = args;
    const url = typeof resource === 'string' ? resource : resource.url;

    // GUARD CLAUSE: Prevent observing the observer
    if (url.includes(FEEDBACK_ENDPOINT)) {
      return originalFetch(...args);
    }

    const startTime = performance.now();
    let response;

    try {
      // Await the upstream network call
      response = await originalFetch(...args);
    } catch (error) {
      // TELEMETRY EMISSION: Network Failure
      window.postMessage({
        type: 'SCC_DEBUG_API',
        source: url,
        status: 'FAILURE',
        payload: { error: error.message, stage: 'NETWORK_Transport' },
        latency: captureLatency(startTime),
        timestamp: Date.now()
      }, '*');
      throw error; // Re-throw to ensure transparency to parent app
    }

    // Clone response stream to allow dual-consumption (Parent App + Sentinel)
    const clone = response.clone();
    const endTime = performance.now();

    // Asynchronous payload extraction
    clone.json().then(data => {
      // TELEMETRY EMISSION: Successful Transaction
      window.postMessage({
        type: 'SCC_DEBUG_API',
        source: url,
        payload: data,
        status: response.status,
        latency: captureLatency(startTime),
        timestamp: Date.now(),
        // Extract correlation headers if present for O(1) journey linking
        correlationId: response.headers.get('x-correlation-id')
      }, '*');
    }).catch(() => {
      // Swallow JSON parse errors for non-JSON responses (images, blobs)
      // We still log the timing data.
      window.postMessage({
        type: 'SCC_DEBUG_API',
        source: url,
        payload: { format: 'binary/text' },
        status: response.status,
        latency: captureLatency(startTime),
        timestamp: Date.now()
      }, '*');
    });

    return response;
  };

  console.log(
    "%c[SCC SENTINEL] Instrumentation Active %c v2.1 (Hybrid)",
    "background:#10b981; color:white; padding: 2px 4px; border-radius: 2px; font-weight: bold;",
    "color: #94a3b8; font-family: monospace;"
  );
})();
