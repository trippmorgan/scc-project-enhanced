# CLAUDE.md - Context & Architectural Axioms

## 1. Abstract
The SCC Perfect Browser Partner (v2.1 Hybrid) is a **distributed observability sidecar** designed for high-stakes clinical environments. It functions as a deterministic state machine (The Engine) augmented by a probabilistic reasoning layer (Gemini AI) to monitor, diagnose, and remediate faults in a multi-system medical data pipeline (Athena EMR -> Plaud AI -> Surgical Command Center).

## 2. Architectural Invariants
1.  **Non-Invasive Observation:** The `content/interceptor.js` must never block or mutate the parent application's network traffic unless explicitly executing a remediation command.
2.  **State Determinism:** The `partner/correlation.ts` engine must remain purely deterministic. AI inference (`geminiService`) is treated as an asynchronous advisor, not a state mutator.
3.  **Latency Budget:** Telemetry processing overhead must remain < 5ms per event to prevent UI thread blocking (React Fiber starvation).
4.  **Data Sovereignty:** No PII/PHI (Patient Health Information) is sent to external AI endpoints. Only anonymized stack traces and error codes are transmitted.

## 3. Tech Stack & Pattern Dictionary
*   **Runtime:** React 18 + Vite (ESModules)
*   **State Management:** Zustand (Publish/Subscribe pattern) with strict selector memoization.
*   **Styling:** Tailwind CSS with a semantic "Medical-Safe" color palette (avoiding 1000Hz/2000Hz strobe patterns).
*   **AI Integration:** `@google/genai` (Gemini 2.0 Flash) via few-shot prompting.
*   **Inter-Process Communication:** `window.postMessage` (Bridge) -> `chrome.runtime` (Background) -> `WebSocket` (Server).

## 4. Development Workflow
*   **Build:** `npm run build` (Outputs to `/dist`)
*   **Test:** `npm test` (Vitest unit/integration suites)
*   **Lint:** `npm run lint` (ESLint + Prettier strict mode)
*   **Simulation:** `useEventSimulator` hook enables chaos engineering without a live backend.

## 5. Domain Terminology
*   **Journey:** The temporal lifecycle of a patient procedure (Correlation ID linked).
*   **Stage:** A discrete step in the 19-step clinical pipeline.
*   **Entropy:** The measure of data degradation between systems (e.g., JSON truncation).
*   **Feedback Loop:** The mechanism of sending AI-generated patches back to the parent `localhost:3001` server.

## 6. Key Files

| File | Purpose |
|------|---------|
| `src/partner/engine.ts` | Core event processing pipeline + Gemini integration |
| `src/partner/correlation.ts` | Patient journey state machine (deterministic) |
| `src/partner/patterns.ts` | Anomaly detection (latency spikes, error bursts) |
| `src/services/geminiService.ts` | AI diagnosis + optimization suggestions |
| `src/services/sanitizationService.ts` | HIPAA-compliant PHI/PII scrubbing for AI context |
| `src/content/athena-interceptor.js` | Fetch bridge (injects into parent app) |
| `src/App.tsx` | Hybrid UI (Source A style + Source B logic) |
| `src/store/partnerStore.ts` | Zustand global state |
| `src/hooks/usePartner.ts` | React hooks for engine integration |

## 7. Data Flow

```
┌─────────────────────────────────────────────────────────────────┐
│  PARENT APP (localhost:3001)                                    │
│  ┌─────────────────────────────────────────────────────────┐   │
│  │  athena-interceptor.js                                   │   │
│  │  └── window.fetch() hook → postMessage('SCC_DEBUG_API') │   │
│  └─────────────────────────────────────────────────────────┘   │
└───────────────────────────┬─────────────────────────────────────┘
                            │ postMessage
                            ▼
┌───────────────────────────────────────────────────────────────────┐
│  SCC SENTINEL (localhost:3000)                                    │
│                                                                   │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │  partner/engine.ts :: processEvent()                        │ │
│  │  ├── correlation.ts → Track PatientJourney                  │ │
│  │  ├── patterns.ts → Detect anomalies                         │ │
│  │  ├── alerts.ts → Create alerts (severity-based)             │ │
│  │  └── IF CRITICAL/ERROR:                                     │ │
│  │      └── geminiAgent.analyzeFailure() → Get AI diagnosis    │ │
│  │          └── relayToParent() → POST /api/debug/feedback     │ │
│  └─────────────────────────────────────────────────────────────┘ │
│                            │                                      │
│                            ▼                                      │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │  App.tsx (Hybrid UI)                                        │ │
│  │  ├── MON tab: EventLog (real-time stream)                   │ │
│  │  ├── FLOW tab: JourneyVisualization (patient tracking)      │ │
│  │  └── INTEL tab: AI predictions + alerts with remediation    │ │
│  └─────────────────────────────────────────────────────────────┘ │
└───────────────────────────────────────────────────────────────────┘
```

## 8. Persona Modes

| Mode | Verbosity | Alert Filter | Use Case |
|------|-----------|--------------|----------|
| `surgeon` | Concise | CRITICAL only | During active procedures |
| `clinical` | Standard | WARNING+ | Default monitoring |
| `admin` | Verbose | ALL | IT debugging & analysis |

## 9. Alert Escalation Matrix

| Level | Channels | Trigger |
|-------|----------|---------|
| 0 | Badge, Toast | Info/Success |
| 1 | + Audio beep | Warning |
| 2 | + Slack webhook | 3+ warnings OR error |
| 3 | + PagerDuty | Error unack'd 5min OR critical |
| 4 | + SMS (Twilio) | Critical unack'd 10min |

## 10. Environment Variables

```bash
# .env
VITE_GEMINI_API_KEY=your-gemini-api-key
VITE_SLACK_WEBHOOK=https://hooks.slack.com/...
VITE_PAGERDUTY_KEY=your-pagerduty-key
VITE_TWILIO_SID=your-twilio-sid
VITE_TWILIO_AUTH=your-twilio-auth
```
