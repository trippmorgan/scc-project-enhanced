# SCC Sentinel: Autonomous Clinical Observability Engine

Production-ready browser agent for tracing and healing complex clinical workflows with deterministic correlation plus Gemini 2.0 Flash inference.

## What This Is
- Distributed tracing for Athena EMR, Plaud AI, and SCC systems with O(1) correlation across 19 patient-journey stages.
- Deterministic engine flags anomalies; probabilistic layer drafts diagnoses and remediation guidance.
- Ships as a Vite/React Chrome extension with a lightweight injected interceptor.

## Quickstart
```bash
npm install                         # Dependencies
echo "VITE_GEMINI_API_KEY=your_key" > .env
npm run dev                         # Start dev server
```
- Build production bundle: `npm run build`
- Build extension bundle (if configured): `npm run build:extension`
- Run tests: `npm test`
- Type safety only: `npm run typecheck`

## MCP Servers (Claude Code Integration)

Build the MCP servers for Claude Code ↔ Chrome extension integration:

```bash
# Browser Bridge - Chrome extension automation
cd mcp-servers/browser-bridge && npm install && npm run build

# Athena Shadow - Clinical data + FHIR transformation
cd ../athena-shadow && npm install && npm run build
```

Register with Claude Code:
```bash
claude mcp add browser-bridge -- node ./mcp-servers/browser-bridge/dist/index.js
claude mcp add athena-shadow -- node ./mcp-servers/athena-shadow/dist/index.js
```

Or use the preconfigured `.mcp.json` in the project root.

## Configuration
Set environment variables in `.env` (or `.env.local`):
```
VITE_GEMINI_API_KEY=your-gemini-api-key          # Required for Gemini access
VITE_SLACK_WEBHOOK=https://hooks.slack.com/...   # Optional alerting
VITE_PAGERDUTY_KEY=your-pagerduty-key            # Optional paging
VITE_TWILIO_SID=your-twilio-sid                  # Optional SMS
VITE_TWILIO_AUTH=your-twilio-auth                # Optional SMS
```

## Architecture
Hybrid Observer Model with three layers:
- **Intercept (Injected)**: `src/content/athena-interceptor.js` wraps `window.fetch`/WebSocket, timestamps telemetry, and relays via `postMessage`.
- **Correlation Engine (Deterministic)**: `src/partner/correlation.ts` tracks patient journeys in a `Map<CorrelationID, Journey>` for O(1) associations across 19 stages.
- **Intelligence (Probabilistic)**: `src/services/geminiService.ts` crafts context-aware prompts when latency > 1500ms, HTTP 500s, or other critical states, then proposes remediation steps.

### Data Flow
```
INGEST → NORMALIZE → CORRELATE → ANALYZE → INFER (if anomalous) → REMEDIATE
interceptor.js   DebugEvent    PatientJourney   PatternDetection   Gemini     POST /api/debug/feedback
```

## Project Layout
```
public/                  # Extension manifest and static assets
src/
  partner/               # Engine, correlation, patterns, alerts, predictions
  services/              # Gemini integration
  content/               # Injected fetch/WebSocket interceptor
  components/            # UI (event log, journey visualization, sidebar, toasts)
  hooks/                 # React hooks for partner integration
  store/                 # Zustand state
  shared/                # Types and shared models
  App.tsx, main.tsx      # UI entrypoints
scripts/                 # Build/release helpers
```

## Key Features
- Real-time correlation across three systems with deterministic state tracking.
- Pattern detection: latency spikes (Z-score > 2 or 50%+), error bursts (3+/min), retry loops (3 in 60s), cascade failures (2+ systems), confidence degradation (<90% warn, <70% error).
- AI diagnosis pipeline: analyze → root-cause hypothesis → code-level fix suggestion → feedback to host.
- Persona modes:

| Mode | Verbosity | Alert Filter | Use Case |
|------|-----------|--------------|----------|
| Surgeon | Concise | CRITICAL only | Active procedures |
| Clinical | Standard | WARNING+ | Default monitoring |
| Admin | Verbose | ALL | IT debugging |

## API Surface (selected)
```typescript
processEvent(event: DebugEvent): ProcessingContext
requestOptimizationSuggestion(system: MedicalSystem): Promise<void>
setPersonaMode(mode: PersonaMode): void
getPersonaConfig(): PersonaConfig
onEvent(callback): () => void
onHealthChange(callback): () => void
onJourneyUpdate(callback): () => void
onPredictions(callback): () => void
onDiagnosis(callback): () => void

// Gemini service
geminiAgent.analyzeFailure(events, patternContext): Promise<GeminiDiagnosis | null>
geminiAgent.generateOptimizationSuggestion(latencyHistory, system): Promise<OptimizationSuggestion | null>
geminiAgent.sendFeedbackToParent(feedback): Promise<boolean>
```

## Development Notes
- Target Node.js 18+ (see `package.json#engines`).
- Prefer `npm run build:strict` before shipping; it runs `tsc` then `vite build`.
- Linting: `npm run lint` (ESLint, TypeScript, React hooks).
- Testing: `npm test` for Vitest, `npm run test:coverage` for coverage, `npm run test:ui` for interactive runner.

## License
Proprietary - Internal Use Only

Built with React 18, Vite, Zustand, Tailwind CSS, and Gemini 2.0 Flash.
