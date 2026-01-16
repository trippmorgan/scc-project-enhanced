#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════════
// SCC SENTINEL - Native Messaging Host
// ═══════════════════════════════════════════════════════════════════════════════
// Enables Claude Code CLI to communicate with the SCC Sentinel Chrome extension
// Uses Chrome Native Messaging protocol (length-prefixed JSON over stdio)
// ═══════════════════════════════════════════════════════════════════════════════

const http = require('http');
const fs = require('fs');

// Event buffer for standalone mode (when extension isn't available)
let eventBuffer = [];
const MAX_BUFFER = 100;

// Log file for debugging
const LOG_FILE = '/tmp/scc-sentinel-host.log';

function log(message) {
  const timestamp = new Date().toISOString();
  fs.appendFileSync(LOG_FILE, `[${timestamp}] ${message}\n`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Native Messaging Protocol
// ─────────────────────────────────────────────────────────────────────────────

function sendMessage(message) {
  const json = JSON.stringify(message);
  const buffer = Buffer.alloc(4 + json.length);
  buffer.writeUInt32LE(json.length, 0);
  buffer.write(json, 4);
  process.stdout.write(buffer);
  log(`Sent: ${json}`);
}

function readMessage(callback) {
  let buffer = Buffer.alloc(0);
  let messageLength = null;

  process.stdin.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);

    while (true) {
      // Read message length (4 bytes, little-endian)
      if (messageLength === null && buffer.length >= 4) {
        messageLength = buffer.readUInt32LE(0);
        buffer = buffer.slice(4);
      }

      // Read message content
      if (messageLength !== null && buffer.length >= messageLength) {
        const message = buffer.slice(0, messageLength).toString('utf8');
        buffer = buffer.slice(messageLength);
        messageLength = null;

        try {
          const parsed = JSON.parse(message);
          log(`Received: ${message}`);
          callback(parsed);
        } catch (e) {
          log(`Parse error: ${e.message}`);
          sendMessage({ error: 'Invalid JSON', details: e.message });
        }
      } else {
        break;
      }
    }
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Message Handlers
// ─────────────────────────────────────────────────────────────────────────────

async function handleMessage(message) {
  const { type, query, ...params } = message;

  switch (type) {
    case 'ping':
      sendMessage({ type: 'pong', timestamp: Date.now() });
      break;

    case 'get_events':
      // Try to get from claude-team hub first
      try {
        const hubEvents = await fetchFromHub('/status');
        sendMessage({ type: 'events', data: hubEvents, source: 'hub' });
      } catch (e) {
        sendMessage({ type: 'events', data: eventBuffer, source: 'local' });
      }
      break;

    case 'get_health':
      const health = await getSystemHealth();
      sendMessage({ type: 'health', data: health });
      break;

    case 'query':
      const result = await handleQuery(query, params);
      sendMessage({ type: 'query_result', query, data: result });
      break;

    case 'subscribe':
      // Subscribe to claude-team webhook for real-time events
      subscribeToHub(params.callbackUrl || 'http://localhost:4847/webhook');
      sendMessage({ type: 'subscribed', callbackUrl: params.callbackUrl });
      break;

    case 'analyze':
      // Trigger AI analysis via observer
      const analysis = await triggerAnalysis(params);
      sendMessage({ type: 'analysis', data: analysis });
      break;

    case 'broadcast':
      // Broadcast message to claude-team hub
      await broadcastToHub(params.message, params.category || 'update');
      sendMessage({ type: 'broadcast_sent', message: params.message });
      break;

    default:
      sendMessage({ error: 'Unknown message type', type });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Integration Helpers
// ─────────────────────────────────────────────────────────────────────────────

async function fetchFromHub(endpoint) {
  return new Promise((resolve, reject) => {
    http.get(`http://localhost:4847${endpoint}`, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          resolve(data);
        }
      });
    }).on('error', reject);
  });
}

async function postToHub(endpoint, body) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body);
    const req = http.request({
      hostname: 'localhost',
      port: 4847,
      path: endpoint,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': data.length
      }
    }, (res) => {
      let responseData = '';
      res.on('data', chunk => responseData += chunk);
      res.on('end', () => resolve(responseData));
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function getSystemHealth() {
  const health = {
    host: 'active',
    timestamp: Date.now(),
    services: {}
  };

  // Check claude-team hub
  try {
    await fetchFromHub('/health');
    health.services['claude-team-hub'] = 'connected';
  } catch (e) {
    health.services['claude-team-hub'] = 'disconnected';
  }

  // Check observer
  try {
    const res = await fetchJson('http://localhost:3000/health');
    health.services['observer'] = 'connected';
  } catch (e) {
    health.services['observer'] = 'disconnected';
  }

  return health;
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const protocol = url.startsWith('https') ? require('https') : http;
    protocol.get(url, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          resolve(data);
        }
      });
    }).on('error', reject);
  });
}

async function handleQuery(query, params) {
  switch (query) {
    case 'events':
      return eventBuffer.slice(0, params.limit || 50);
    case 'stats':
      return {
        totalEvents: eventBuffer.length,
        bufferMax: MAX_BUFFER
      };
    case 'latest':
      return eventBuffer[0] || null;
    default:
      return { error: 'Unknown query', query };
  }
}

function subscribeToHub(callbackUrl) {
  log(`Subscribed to hub: ${callbackUrl}`);
  // The hub will POST events to this callback
}

async function triggerAnalysis(params) {
  try {
    const result = await postToHub('/webhook', {
      source: 'claude-code-cli',
      event: {
        type: 'ANALYSIS_REQUEST',
        provider: params.provider || 'gemini',
        analysisType: params.analysisType || 'anomaly'
      },
      timestamp: Date.now()
    });
    return { status: 'requested', result };
  } catch (e) {
    return { error: e.message };
  }
}

async function broadcastToHub(message, category) {
  try {
    await postToHub('/webhook', {
      source: 'claude-code-cli',
      event: {
        type: 'BROADCAST',
        message,
        category
      },
      timestamp: Date.now()
    });
  } catch (e) {
    log(`Broadcast failed: ${e.message}`);
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Standalone CLI Mode (when run directly)
// ─────────────────────────────────────────────────────────────────────────────

if (process.argv[2] === '--cli') {
  // CLI mode - accept commands from arguments
  const command = process.argv[3];
  const params = process.argv[4] ? JSON.parse(process.argv[4]) : {};

  (async () => {
    switch (command) {
      case 'health':
        const health = await getSystemHealth();
        console.log(JSON.stringify(health, null, 2));
        break;
      case 'events':
        try {
          const status = await fetchFromHub('/status');
          console.log(JSON.stringify(status, null, 2));
        } catch (e) {
          console.log(JSON.stringify({ error: e.message }, null, 2));
        }
        break;
      case 'broadcast':
        await broadcastToHub(params.message || 'Hello from CLI', params.category || 'update');
        console.log('Broadcast sent');
        break;
      case 'analyze':
        const analysis = await triggerAnalysis(params);
        console.log(JSON.stringify(analysis, null, 2));
        break;
      default:
        console.log('Usage: host.js --cli <command> [params]');
        console.log('Commands: health, events, broadcast, analyze');
    }
    process.exit(0);
  })();
} else {
  // Native messaging mode
  log('SCC Sentinel Native Messaging Host started');
  sendMessage({ type: 'ready', version: '2.1', timestamp: Date.now() });
  readMessage(handleMessage);
}
