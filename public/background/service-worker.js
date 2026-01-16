// ═══════════════════════════════════════════════════════════════════════════════
// BACKGROUND SERVICE WORKER - Central Message Router
// ═══════════════════════════════════════════════════════════════════════════════
// This service worker acts as the central hub for all extension communication.
// It routes messages between content scripts, popup, and sidepanel.
// ═══════════════════════════════════════════════════════════════════════════════

// Store active connections
const connections = new Map();

// Listen for connections from popup/sidepanel
chrome.runtime.onConnect.addListener((port) => {
  console.log('[Service Worker] Connection established:', port.name);
  connections.set(port.name, port);

  port.onDisconnect.addListener(() => {
    console.log('[Service Worker] Connection closed:', port.name);
    connections.delete(port.name);
  });

  port.onMessage.addListener((message) => {
    handleMessage(message, port);
  });
});

// Handle messages from content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Check for verbose logging
  chrome.storage.sync.get(['defaultMode'], (data) => {
    if (data.defaultMode === 'admin') {
      console.log('[Service Worker] Received:', message);
    }
  });

  if (message.type === 'SCC_DEBUG_API' || message.type === 'SCC_TELEMETRY') {
    // Broadcast to all connected UIs (popup, sidepanel)
    connections.forEach((port) => {
      try {
        port.postMessage(message);
      } catch (e) {
        console.warn('[Service Worker] Failed to send to port:', e);
      }
    });

    // Also store in session for new connections
    storeEvent(message);
  }

  sendResponse({ received: true });
  return true;
});

// Simple event buffer (last 100 events)
let eventBuffer = [];
const MAX_BUFFER_SIZE = 100;

function storeEvent(event) {
  eventBuffer.unshift(event);
  if (eventBuffer.length > MAX_BUFFER_SIZE) {
    eventBuffer = eventBuffer.slice(0, MAX_BUFFER_SIZE);
  }
}

function handleMessage(message, port) {
  if (message.type === 'GET_BUFFERED_EVENTS') {
    port.postMessage({
      type: 'BUFFERED_EVENTS',
      events: eventBuffer
    });
  }

  if (message.type === 'RELAY_TO_TAB') {
    // Send feedback to the active tab
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]?.id) {
        chrome.tabs.sendMessage(tabs[0].id, message.payload);
      }
    });
  }
}

// Handle extension icon click - open sidepanel
chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ tabId: tab.id });
});

// Register sidepanel
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });

// Handle keyboard commands
chrome.commands.onCommand.addListener((command) => {
  if (command === 'toggle-partner-panel') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]?.id) {
        chrome.sidePanel.open({ tabId: tabs[0].id });
      }
    });
  }

  if (command === 'toggle-surgeon-mode') {
    connections.forEach((port) => {
      port.postMessage({ type: 'TOGGLE_SURGEON_MODE' });
    });
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// CLAUDE-TEAM BRIDGE - Cross-Extension Communication
// ═══════════════════════════════════════════════════════════════════════════════
// Enables claude-team's chromeQuery to access SCC telemetry data
// Uses chrome.runtime.onMessageExternal for external page communication
// ═══════════════════════════════════════════════════════════════════════════════

// Handle external messages from localhost pages (claude-team integration)
chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  console.log('[Service Worker] External message from:', sender.origin, message);

  // Verify sender is from allowed origins
  const allowedOrigins = ['http://localhost', 'http://127.0.0.1'];
  const isAllowed = allowedOrigins.some(origin => sender.origin?.startsWith(origin));

  if (!isAllowed) {
    sendResponse({ error: 'Unauthorized origin', origin: sender.origin });
    return true;
  }

  // Handle different query types from claude-team
  switch (message.type) {
    case 'CLAUDE_TEAM_QUERY':
      handleClaudeTeamQuery(message, sendResponse);
      break;

    case 'GET_EVENTS':
      sendResponse({
        success: true,
        events: eventBuffer,
        count: eventBuffer.length
      });
      break;

    case 'GET_HEALTH':
      sendResponse({
        success: true,
        health: {
          status: 'active',
          eventCount: eventBuffer.length,
          lastEvent: eventBuffer[0]?.timestamp || null,
          connections: connections.size
        }
      });
      break;

    case 'SUBSCRIBE':
      // Enable real-time event forwarding to claude-team
      subscribeClaudeTeam(sender.origin, message.callbackUrl);
      sendResponse({ success: true, subscribed: true });
      break;

    default:
      sendResponse({ error: 'Unknown message type', type: message.type });
  }

  return true;
});

// Claude-team query handler
function handleClaudeTeamQuery(message, sendResponse) {
  const { query } = message;

  switch (query) {
    case 'events':
      sendResponse({
        success: true,
        data: eventBuffer.slice(0, message.limit || 50),
        total: eventBuffer.length
      });
      break;

    case 'latest':
      sendResponse({
        success: true,
        data: eventBuffer[0] || null
      });
      break;

    case 'stats':
      const stats = {
        totalEvents: eventBuffer.length,
        systems: {},
        errorCount: 0
      };
      eventBuffer.forEach(evt => {
        const system = evt.system || 'unknown';
        stats.systems[system] = (stats.systems[system] || 0) + 1;
        if (evt.status >= 400 || evt.status === 'FAILURE') {
          stats.errorCount++;
        }
      });
      sendResponse({ success: true, data: stats });
      break;

    case 'filter':
      const filtered = eventBuffer.filter(evt => {
        if (message.system && evt.system !== message.system) return false;
        if (message.minLatency && evt.latency < message.minLatency) return false;
        if (message.status && evt.status !== message.status) return false;
        return true;
      });
      sendResponse({ success: true, data: filtered.slice(0, message.limit || 50) });
      break;

    default:
      sendResponse({ error: 'Unknown query', query });
  }
}

// Optional: Forward events to claude-team's WebSocket hub
let claudeTeamSubscription = null;

function subscribeClaudeTeam(origin, callbackUrl) {
  claudeTeamSubscription = { origin, callbackUrl };
  console.log('[Service Worker] Claude-team subscription active:', origin);
}

// Forward new events to claude-team if subscribed
function forwardToClaudeTeam(event) {
  if (!claudeTeamSubscription) return;

  // Use fetch to POST to claude-team's callback URL
  fetch(claudeTeamSubscription.callbackUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source: 'scc-sentinel-extension',
      event: event,
      timestamp: Date.now()
    })
  }).catch(err => {
    console.warn('[Service Worker] Failed to forward to claude-team:', err);
  });
}

// Modify storeEvent to also forward to claude-team
const originalStoreEvent = storeEvent;
storeEvent = function(event) {
  originalStoreEvent(event);
  forwardToClaudeTeam(event);
};

// ═══════════════════════════════════════════════════════════════════════════════
// NATIVE MESSAGING - Claude Code CLI Integration
// ═══════════════════════════════════════════════════════════════════════════════
// Enables direct communication with Claude Code CLI via native messaging host
// ═══════════════════════════════════════════════════════════════════════════════

const NATIVE_HOST = 'com.scc.sentinel.host';
let nativePort = null;

// Connect to native messaging host
function connectToNativeHost() {
  try {
    nativePort = chrome.runtime.connectNative(NATIVE_HOST);
    console.log('[Service Worker] Connected to native host');

    nativePort.onMessage.addListener((message) => {
      console.log('[Service Worker] Native message:', message);
      handleNativeMessage(message);
    });

    nativePort.onDisconnect.addListener(() => {
      console.log('[Service Worker] Native host disconnected');
      nativePort = null;
      // Attempt reconnect after 5 seconds
      setTimeout(connectToNativeHost, 5000);
    });

    // Send initial handshake
    nativePort.postMessage({ type: 'extension_ready', eventCount: eventBuffer.length });
  } catch (e) {
    console.log('[Service Worker] Native host not available:', e.message);
  }
}

function handleNativeMessage(message) {
  switch (message.type) {
    case 'get_events':
      nativePort?.postMessage({
        type: 'events',
        data: eventBuffer.slice(0, message.limit || 50),
        total: eventBuffer.length
      });
      break;

    case 'get_health':
      nativePort?.postMessage({
        type: 'health',
        data: {
          status: 'active',
          eventCount: eventBuffer.length,
          connections: connections.size,
          lastEvent: eventBuffer[0]?.timestamp || null
        }
      });
      break;

    case 'subscribe_hub':
      // Subscribe to claude-team hub
      subscribeClaudeTeam('native', message.callbackUrl || 'http://localhost:4847/webhook');
      nativePort?.postMessage({ type: 'subscribed' });
      break;

    case 'broadcast':
      // Forward broadcast to all connections and hub
      const broadcastMsg = { type: 'BROADCAST', content: message.content, from: 'native' };
      connections.forEach(port => port.postMessage(broadcastMsg));
      forwardToClaudeTeam(broadcastMsg);
      break;

    default:
      nativePort?.postMessage({ error: 'Unknown type', type: message.type });
  }
}

// Forward events to native host
function forwardToNativeHost(event) {
  if (nativePort) {
    nativePort.postMessage({
      type: 'event',
      event: event,
      timestamp: Date.now()
    });
  }
}

// Modify storeEvent to also forward to native host
const originalStoreEvent2 = storeEvent;
storeEvent = function(event) {
  originalStoreEvent2(event);
  forwardToNativeHost(event);
};

// Try to connect to native host on startup
setTimeout(connectToNativeHost, 1000);

console.log('[SCC Sentinel] Service Worker initialized v2.1 + Claude-Team Bridge + Native Messaging');
