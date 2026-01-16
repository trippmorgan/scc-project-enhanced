# SCC Perfect Browser Partner - Implementation Guide

## Complete Integration & Deployment Manual

---

## Table of Contents

1. [Prerequisites](#1-prerequisites)
2. [Installation](#2-installation)
3. [Core Engine Integration](#3-core-engine-integration)
4. [React Integration](#4-react-integration)
5. [State Management](#5-state-management)
6. [External Integrations](#6-external-integrations)
7. [WebSocket Server](#7-websocket-server)
8. [Chrome Extension](#8-chrome-extension)
9. [Testing](#9-testing)
10. [Production Deployment](#10-production-deployment)
11. [Troubleshooting](#11-troubleshooting)

---

## 1. Prerequisites

### System Requirements

```
Node.js: 18.0.0+
npm: 9.0.0+
Chrome: 120+ (for extension)
Memory: 4GB+ recommended
```

### Dependencies Overview

```json
{
  "dependencies": {
    "react": "^18.2.0",
    "react-dom": "^18.2.0",
    "zustand": "^4.4.0",
    "lucide-react": "^0.263.1",
    "uuid": "^9.0.0"
  },
  "devDependencies": {
    "vite": "^5.0.0",
    "vitest": "^1.0.0",
    "typescript": "^5.3.0",
    "tailwindcss": "^3.4.0",
    "@testing-library/react": "^14.0.0"
  }
}
```

---

## 2. Installation

### Step 1: Extract Project

```bash
unzip scc-perfect-browser-partner-v2.zip
cd scc-project-enhanced
```

### Step 2: Install Dependencies

```bash
npm install
```

### Step 3: Configure Environment

Create `.env.local`:

```env
# Slack Integration
VITE_SLACK_WEBHOOK_URL=https://hooks.slack.com/services/xxx/yyy/zzz
VITE_SLACK_CHANNEL=#scc-alerts
VITE_SLACK_USERNAME=SCC Partner

# PagerDuty Integration
VITE_PAGERDUTY_INTEGRATION_KEY=your-32-char-key
VITE_PAGERDUTY_SERVICE_ID=PXXXXXX

# Twilio SMS Integration
VITE_TWILIO_ACCOUNT_SID=ACxxxxxxxxxx
VITE_TWILIO_AUTH_TOKEN=your-auth-token
VITE_TWILIO_FROM_NUMBER=+15551234567
VITE_TWILIO_TO_NUMBERS=+15559876543,+15551112222

# WebSocket Server
VITE_WS_PORT=3001
VITE_API_PORT=3002
```

### Step 4: Start Development

```bash
npm run dev
```

---

## 3. Core Engine Integration

### Basic Usage

```typescript
import {
  processEvent,
  start,
  stop,
  setPersonaMode,
  getPartnerStatus,
  getDashboardData
} from './partner/engine';
import { DebugEvent, MedicalSystem, LogType } from './shared/types';

// Start the engine
start();

// Process incoming events
const event: DebugEvent = {
  id: crypto.randomUUID(),
  timestamp: Date.now(),
  type: LogType.API,
  system: MedicalSystem.ATHENA,
  source: 'PatientService',
  payload: { mrn: '12345', action: 'lookup' },
  status: 200,
  latency: 150,
  correlation: {
    correlationId: 'corr-001',
    mrn: '12345',
    sessionId: 'sess-001'
  },
  stage: 1,
  stageName: 'Patient Lookup'
};

const context = processEvent(event);
console.log('Patterns detected:', context.patterns);
console.log('Alerts created:', context.alerts);
console.log('Journey updated:', context.journey);
```

### Event Listeners

```typescript
import {
  onEvent,
  onHealthChange,
  onJourneyUpdate,
  onPredictions,
  onAlert,
  onToast
} from './partner/engine';

// Subscribe to all processed events
const unsubEvent = onEvent((event, context) => {
  console.log('Event processed:', event.id);
  console.log('Context:', context);
});

// Subscribe to health changes
const unsubHealth = onHealthChange((healthMap) => {
  healthMap.forEach((health, system) => {
    if (health.status !== 'healthy') {
      console.warn(`${system} is ${health.status}`);
    }
  });
});

// Subscribe to journey updates
const unsubJourney = onJourneyUpdate((journey) => {
  console.log(`Journey ${journey.mrn}: ${journey.status}`);
});

// Subscribe to predictions
const unsubPredictions = onPredictions((predictions) => {
  predictions.forEach(p => {
    console.log(`Prediction: ${p.type} - ${p.probability}%`);
  });
});

// Subscribe to alerts
const unsubAlert = onAlert((alert) => {
  console.log(`Alert ${alert.severity}: ${alert.title}`);
});

// Subscribe to toasts
const unsubToast = onToast((toast) => {
  // Display toast notification
  showNotification(toast);
});

// Cleanup on unmount
function cleanup() {
  unsubEvent();
  unsubHealth();
  unsubJourney();
  unsubPredictions();
  unsubAlert();
  unsubToast();
}
```

### Persona Mode Management

```typescript
import {
  setPersonaMode,
  getPersonaConfig,
  updatePersonaConfig
} from './partner/engine';

// Switch to surgeon mode (minimal alerts)
setPersonaMode('surgeon');

// Switch to IT admin mode (full debug)
setPersonaMode('admin');

// Custom configuration
updatePersonaConfig({
  audioEnabled: false,
  thresholdMultiplier: 0.5 // Earlier warnings
});

// Get current config
const config = getPersonaConfig();
console.log('Current mode:', config.mode);
console.log('Verbosity:', config.verbosity);
```

---

## 4. React Integration

### Using the usePartner Hook

```tsx
import React from 'react';
import { usePartner } from './hooks/usePartner';

function Dashboard() {
  const {
    isRunning,
    persona,
    events,
    alerts,
    journeys,
    predictions,
    systemHealth,
    currentProcedure,
    actions
  } = usePartner();

  return (
    <div className="dashboard">
      {/* Status Bar */}
      <header className="flex items-center gap-4 p-4">
        <span className={isRunning ? 'text-green-500' : 'text-red-500'}>
          {isRunning ? '● Running' : '○ Stopped'}
        </span>
        <span>Mode: {persona.mode}</span>
        <span>Events: {events.length}</span>
        
        <button onClick={actions.start}>Start</button>
        <button onClick={actions.stop}>Stop</button>
      </header>

      {/* System Health */}
      <section className="grid grid-cols-3 gap-4 p-4">
        {systemHealth.map(health => (
          <div key={health.system} className="card">
            <h3>{health.system}</h3>
            <div className={`status-${health.status}`}>
              {health.status}
            </div>
            <span>Latency: {health.latency}ms</span>
          </div>
        ))}
      </section>

      {/* Active Alerts */}
      <section className="p-4">
        <h2>Alerts ({alerts.length})</h2>
        {alerts.map(alert => (
          <div key={alert.id} className={`alert-${alert.severity}`}>
            <strong>{alert.title}</strong>
            <p>{alert.message}</p>
            {!alert.acknowledged && (
              <button onClick={() => actions.acknowledgeAlert(alert.id)}>
                Acknowledge
              </button>
            )}
            <button onClick={() => actions.dismissAlert(alert.id)}>
              Dismiss
            </button>
          </div>
        ))}
      </section>

      {/* Predictions */}
      <section className="p-4">
        <h2>Predictions ({predictions.length})</h2>
        {predictions.map(pred => (
          <div key={pred.id} className="prediction">
            <span className="type">{pred.type}</span>
            <span className="probability">{pred.probability}%</span>
            <p>{pred.reason}</p>
            <p className="remediation">{pred.remediation}</p>
          </div>
        ))}
      </section>

      {/* Current Procedure */}
      {currentProcedure && (
        <aside className="procedure-sidebar">
          <h2>Active Procedure</h2>
          <p>Patient: {currentProcedure.patientName || currentProcedure.mrn}</p>
          <p>Type: {currentProcedure.procedureType}</p>
          <p>Status: {currentProcedure.status}</p>
          <p>Risk Score: {currentProcedure.riskScore}</p>
        </aside>
      )}
    </div>
  );
}
```

### Component Composition

```tsx
import { ToastStack } from './components/ToastStack';
import { ProcedureSidebar } from './components/ProcedureSidebar';
import { EventLog } from './components/EventLog';
import { JourneyVisualization } from './components/JourneyVisualization';
import { PredictionBanner } from './components/PredictionBanner';
import { AdminDebugPanel } from './components/AdminDebugPanel';

function App() {
  const { persona } = usePartner();

  return (
    <div className="app-container">
      <PredictionBanner />
      
      <main className="flex">
        <ProcedureSidebar />
        
        <div className="flex-1">
          <JourneyVisualization />
          <EventLog />
        </div>
      </main>

      {persona.mode === 'admin' && (
        <AdminDebugPanel />
      )}

      <ToastStack />
    </div>
  );
}
```

---

## 5. State Management

### Zustand Store Overview

```typescript
import { usePartnerStore, partnerActions } from './store/partnerStore';

// Using the store directly
const state = usePartnerStore.getState();
console.log('Event count:', state.eventCount);
console.log('Active alerts:', state.alerts.size);

// Using selector hooks
function AlertCount() {
  const alerts = useAlerts();
  return <span>{alerts.length} alerts</span>;
}

function PersonaBadge() {
  const persona = usePersona();
  return <span className={`badge-${persona.mode}`}>{persona.mode}</span>;
}
```

### Subscribing to Changes

```typescript
import {
  subscribeToCriticalAlerts,
  subscribeToHealthChanges,
  subscribeToCurrentProcedure
} from './store/partnerStore';

// Subscribe to critical alerts for immediate action
const unsubCritical = subscribeToCriticalAlerts((alerts) => {
  if (alerts.length > 0) {
    playAlarmSound();
    sendEmergencyNotification(alerts);
  }
});

// Subscribe to health changes for monitoring
const unsubHealth = subscribeToHealthChanges((health) => {
  updateDashboard(health);
});

// Subscribe to procedure changes for UI updates
const unsubProcedure = subscribeToCurrentProcedure((procedure) => {
  if (procedure) {
    enterFocusMode();
  } else {
    exitFocusMode();
  }
});
```

### External API Actions

```typescript
import { partnerActions } from './store/partnerStore';

// These can be called from anywhere (not just React)
partnerActions.start();
partnerActions.processEvent(event);
partnerActions.addAlert(alert);
partnerActions.setMode('admin');
partnerActions.updateSystemHealth('athena-scraper', healthUpdate);
```

---

## 6. External Integrations

### Slack Setup

1. Create a Slack App at https://api.slack.com/apps
2. Enable Incoming Webhooks
3. Add to your workspace
4. Copy the webhook URL

```typescript
import {
  configureSlack,
  sendSlackAlert,
  testSlackIntegration
} from './partner/integrations';

// Configure
configureSlack({
  webhookUrl: process.env.VITE_SLACK_WEBHOOK_URL!,
  channel: '#scc-alerts',
  username: 'SCC Partner',
  iconEmoji: ':hospital:'
});

// Test connection
const success = await testSlackIntegration();
console.log('Slack configured:', success);

// Send alert manually
await sendSlackAlert({
  severity: 'ERROR',
  title: 'High Latency Detected',
  message: 'Athena EMR response time exceeded 2000ms',
  system: 'athena-scraper',
  correlationId: 'corr-123'
});
```

### PagerDuty Setup

1. Create a Service in PagerDuty
2. Add an Integration (Events API v2)
3. Copy the Integration Key

```typescript
import {
  configurePagerDuty,
  sendPagerDutyAlert,
  acknowledgePagerDutyAlert,
  resolvePagerDutyAlert
} from './partner/integrations';

// Configure
configurePagerDuty({
  integrationKey: process.env.VITE_PAGERDUTY_INTEGRATION_KEY!,
  serviceId: 'PXXXXXX'
});

// Trigger incident
await sendPagerDutyAlert({
  severity: 'CRITICAL',
  title: 'System Down',
  message: 'Plaud AI backend is not responding',
  dedupKey: 'plaud-down-001'
});

// Acknowledge incident
await acknowledgePagerDutyAlert('plaud-down-001');

// Resolve incident
await resolvePagerDutyAlert('plaud-down-001');
```

### Twilio SMS Setup

1. Create a Twilio account
2. Get a phone number
3. Copy Account SID and Auth Token

```typescript
import {
  configureTwilio,
  sendSmsAlert
} from './partner/integrations';

// Configure
configureTwilio({
  accountSid: process.env.VITE_TWILIO_ACCOUNT_SID!,
  authToken: process.env.VITE_TWILIO_AUTH_TOKEN!,
  fromNumber: '+15551234567',
  toNumbers: ['+15559876543', '+15551112222']
});

// Send SMS (for Level 4 escalation)
await sendSmsAlert({
  severity: 'CRITICAL',
  title: 'URGENT: Patient Data at Risk',
  message: 'Procedure abandonment detected with unsaved data'
});
```

### Automatic Escalation

```typescript
import { handleEscalation } from './partner/integrations';

// Called automatically by the alert system
// Level 2+ → Slack
// Level 3+ → PagerDuty
// Level 4  → SMS

const alert = {
  id: 'alert-001',
  level: 3,
  severity: 'CRITICAL',
  title: 'Cascade Failure',
  message: 'Multiple systems unresponsive',
  system: 'scc',
  correlationId: 'corr-999'
};

await handleEscalation(alert);
```

---

## 7. WebSocket Server

### Server Setup

```typescript
import { WebSocketServer } from 'ws';
import {
  handleConnection,
  broadcastEvent,
  broadcastAlert
} from './partner/api-server';

// Create WebSocket server
const wss = new WebSocketServer({ port: 3001 });

wss.on('connection', (ws, req) => {
  handleConnection(ws, req);
});

// Broadcast to all connected clients
broadcastEvent(event);
broadcastAlert(alert);
```

### Client Connection

```typescript
class PartnerClient {
  private ws: WebSocket;
  private reconnectAttempts = 0;

  constructor(url: string) {
    this.connect(url);
  }

  private connect(url: string) {
    this.ws = new WebSocket(url);

    this.ws.onopen = () => {
      console.log('Connected to Partner Server');
      this.reconnectAttempts = 0;
      this.subscribe(['events', 'alerts', 'predictions']);
    };

    this.ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      this.handleMessage(message);
    };

    this.ws.onclose = () => {
      this.reconnect(url);
    };
  }

  private subscribe(topics: string[]) {
    this.ws.send(JSON.stringify({
      type: 'subscribe',
      topics
    }));
  }

  private handleMessage(message: any) {
    switch (message.type) {
      case 'event':
        console.log('Event:', message.payload);
        break;
      case 'batch_events':
        console.log('Batch:', message.payload.length, 'events');
        break;
      case 'alert':
        console.log('Alert:', message.payload.title);
        break;
      case 'prediction':
        console.log('Prediction:', message.payload.type);
        break;
      case 'heartbeat':
        this.ws.send(JSON.stringify({ type: 'heartbeat' }));
        break;
    }
  }

  private reconnect(url: string) {
    if (this.reconnectAttempts < 5) {
      this.reconnectAttempts++;
      setTimeout(() => this.connect(url), 1000 * this.reconnectAttempts);
    }
  }
}
```

### REST API Usage

```typescript
// Get status
const status = await fetch('/api/partner/status').then(r => r.json());

// Get active alerts
const alerts = await fetch('/api/partner/alerts').then(r => r.json());

// Acknowledge alert
await fetch('/api/partner/alerts/alert-001/ack', { method: 'POST' });

// Dismiss alert
await fetch('/api/partner/alerts/alert-001', { method: 'DELETE' });

// Submit event
await fetch('/api/partner/events', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(event)
});
```

---

## 8. Chrome Extension

### Building the Extension

```bash
npm run build:extension
```

### Loading in Chrome

1. Open `chrome://extensions`
2. Enable "Developer mode"
3. Click "Load unpacked"
4. Select the `dist` folder

### Service Worker Integration

The extension's service worker (`background/service-worker.js`) handles:

- Intercepting network requests from clinical sites
- Processing events from content scripts
- Managing extension state
- Communicating with the Partner Engine

```javascript
// In content script
chrome.runtime.sendMessage({
  type: 'CLINICAL_EVENT',
  payload: {
    system: 'athena',
    action: 'patient_lookup',
    mrn: '12345',
    latency: 150
  }
});

// In service worker
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'CLINICAL_EVENT') {
    processEvent(createDebugEvent(message.payload));
    sendResponse({ received: true });
  }
});
```

---

## 9. Testing

### Running Tests

```bash
# Run all tests
npm test

# Run with coverage
npm run test:coverage

# Run in watch mode
npm run test:watch

# Run with UI
npm run test:ui
```

### Test Structure

```typescript
// __tests__/partner.test.ts

describe('Correlation Engine', () => {
  it('should create journey on first event', () => {
    const event = createTestEvent({
      system: MedicalSystem.ATHENA,
      stage: 1,
      correlation: { correlationId: 'test-001', mrn: '12345' }
    });
    
    const journey = processJourneyEvent(event);
    
    expect(journey).toBeDefined();
    expect(journey.mrn).toBe('12345');
    expect(journey.stages.length).toBe(1);
  });
});

describe('Pattern Detection', () => {
  it('should detect latency spike', () => {
    // Add baseline events
    for (let i = 0; i < 10; i++) {
      addLatencyEvent(100);
    }
    
    // Add spike
    const patterns = detectPatterns(createTestEvent({ latency: 500 }));
    
    expect(patterns).toContainEqual(
      expect.objectContaining({ type: 'latency_spike' })
    );
  });
});
```

### Mocking

The test setup (`test/setup.ts`) provides mocks for:

- `WebSocket`
- `fetch`
- `localStorage`
- `AudioContext`
- `matchMedia`
- `ResizeObserver`
- `IntersectionObserver`
- Chrome Extension APIs

---

## 10. Production Deployment

### Build for Production

```bash
# Full production build
npm run build

# Type check only
npm run typecheck
```

### Docker Deployment

```dockerfile
# Dockerfile
FROM node:18-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/nginx.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
```

### Nginx Configuration

```nginx
# nginx.conf
server {
    listen 80;
    root /usr/share/nginx/html;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/partner {
        proxy_pass http://partner-api:3002;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }

    location /ws/partner {
        proxy_pass http://partner-ws:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

### Environment Configuration

```bash
# Production environment
NODE_ENV=production
VITE_API_URL=https://api.scc.internal
VITE_WS_URL=wss://ws.scc.internal
VITE_ENABLE_TELEMETRY=true
```

---

## 11. Troubleshooting

### Common Issues

#### Events Not Processing

```typescript
// Check if engine is running
const status = getPartnerStatus();
console.log('Engine running:', status.isRunning);

// Ensure engine is started
import { start } from './partner/engine';
start();
```

#### Alerts Not Showing

```typescript
// Check persona mode
const config = getPersonaConfig();
console.log('Mode:', config.mode);
console.log('Verbosity:', config.verbosity);

// Surgeon mode filters WARNING alerts
// Switch to clinical or admin mode to see all alerts
setPersonaMode('clinical');
```

#### WebSocket Connection Failing

```typescript
// Check server is running
// Verify port is not in use
// Check CORS settings

const ws = new WebSocket('ws://localhost:3001/partner');
ws.onerror = (error) => {
  console.error('WebSocket error:', error);
};
```

#### Integrations Not Working

```typescript
// Test each integration
import {
  testSlackIntegration,
  getIntegrationStatus
} from './partner/integrations';

const status = getIntegrationStatus();
console.log('Slack configured:', status.slack);
console.log('PagerDuty configured:', status.pagerDuty);
console.log('Twilio configured:', status.twilio);

// Test Slack
const slackOk = await testSlackIntegration();
console.log('Slack working:', slackOk);
```

#### Performance Issues

```typescript
// Check event count
const status = getPartnerStatus();
console.log('Events processed:', status.eventCount);

// If > 10000 events, consider clearing old data
import { reset } from './partner/engine';
reset();

// Or use the store's built-in cleanup
usePartnerStore.getState().events.slice(-500);
```

### Debug Mode

Enable verbose logging:

```typescript
// Set admin mode for full debug output
setPersonaMode('admin');

// The AdminDebugPanel component provides:
// - Raw event viewer
// - Correlation explorer
// - Performance metrics
// - System diagnostics
```

### Health Check Endpoint

```typescript
// Implement a health check for monitoring
app.get('/health', (req, res) => {
  const status = getPartnerStatus();
  const health = getSystemHealthArray();
  
  const allHealthy = health.every(h => h.status === 'healthy');
  
  res.status(allHealthy ? 200 : 503).json({
    status: allHealthy ? 'healthy' : 'degraded',
    engine: status,
    systems: health
  });
});
```

---

## Appendix: Event Format

### DebugEvent Schema

```typescript
interface DebugEvent {
  id: string;                    // Unique event ID
  timestamp: number;             // Unix timestamp (ms)
  type: LogType;                 // API, WS, FHIR, DRAGON, etc.
  system: MedicalSystem;         // athena, plaud, scc
  source: string;                // Component/service name
  payload: any;                  // Event-specific data
  status: number | string;       // HTTP status or SUCCESS/FAILURE
  latency?: number;              // Response time (ms)
  integrity_hash?: string;       // Data integrity hash
  correlation?: {
    correlationId: string;       // Journey tracking ID
    mrn?: string;                // Patient MRN
    sessionId?: string;          // User session
    procedureId?: string;        // Procedure ID
    parentCorrelationId?: string; // Parent correlation
  };
  stage?: number;                // Stage number (1-based)
  stageName?: string;            // Human-readable stage name
}
```

### Example Events

```typescript
// Athena Patient Lookup
{
  id: 'evt-001',
  timestamp: 1704067200000,
  type: LogType.API,
  system: MedicalSystem.ATHENA,
  source: 'PatientService',
  payload: { mrn: '12345', action: 'lookup' },
  status: 200,
  latency: 145,
  correlation: { correlationId: 'corr-001', mrn: '12345' },
  stage: 1,
  stageName: 'Patient Lookup'
}

// Dragon AI Transcription
{
  id: 'evt-042',
  timestamp: 1704067500000,
  type: LogType.DRAGON,
  system: MedicalSystem.SCC,
  source: 'DragonAI',
  payload: { 
    text: 'Patient presents with...',
    confidence: 0.94,
    duration: 5.2 
  },
  status: 'SUCCESS',
  latency: 320,
  correlation: { correlationId: 'corr-001', procedureId: 'proc-001' },
  stage: 5,
  stageName: 'Live Transcribe'
}

// Error Event
{
  id: 'evt-099',
  timestamp: 1704068000000,
  type: LogType.ERROR,
  system: MedicalSystem.PLAUD,
  source: 'UploadQueue',
  payload: { 
    error: 'Connection timeout',
    retryCount: 3 
  },
  status: 'FAILURE',
  latency: 30000,
  correlation: { correlationId: 'corr-001' },
  stage: 2,
  stageName: 'Upload Queue'
}
```

---

## Version History

| Version | Date | Changes |
|---------|------|---------|
| 2.0.0 | 2026-01-10 | Production release with integrations |
| 1.0.0 | 2026-01-09 | Initial core engine |

---

*Document generated for SCC Perfect Browser Partner v2.0*
