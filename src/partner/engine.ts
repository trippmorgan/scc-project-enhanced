// ═══════════════════════════════════════════════════════════════════════════════
// PARTNER ENGINE - Core Real-Time Analysis Orchestrator
// Perfect Browser Partner - Main Controller
// ═══════════════════════════════════════════════════════════════════════════════

import {
  DebugEvent,
  MedicalSystem,
  LogType,
  Severity,
  PersonaMode,
  PersonaConfig,
  PERSONA_DEFAULTS,
  PatientJourney,
  Alert,
  Prediction,
  SystemHealth,
  HealthStatus,
  ExternalServiceHealth,
  EXTERNAL_SERVICES,
  SYSTEM_STAGES
} from '../shared/types';

import {
  processEvent as processJourneyEvent,
  getJourney,
  getActiveJourneys,
  getIncompleteJourneys,
  analyzeJourneys,
  JourneyAnalysis
} from './correlation';

import {
  detectPatterns,
  detectJourneyPatterns,
  DetectedPattern
} from './patterns';

import {
  createAlert,
  acknowledgeAlert,
  getActiveAlerts,
  getCriticalAlerts,
  getAlertsSummary,
  onAlert,
  onToast
} from './alerts';

import {
  updatePredictionState,
  updateActiveJourneys,
  runPredictions,
  getActivePredictions,
  getHighRiskPredictions
} from './predictions';

import { geminiAgent, GeminiDiagnosis } from '../services/geminiService';

// ─────────────────────────────────────────────────────────────────────────────
// Partner Engine State
// ─────────────────────────────────────────────────────────────────────────────

interface PartnerState {
  isRunning: boolean;
  persona: PersonaConfig;
  systemHealth: Map<MedicalSystem, SystemHealth>;
  externalServices: Map<string, ExternalServiceHealth>;
  currentProcedure: PatientJourney | null;
  surgeonModeAutoActive: boolean;
  lastEventTimestamp: number;
  eventCount: number;
  recentEvents: DebugEvent[];  // For Gemini context
  latencyHistory: Map<MedicalSystem, number[]>;  // For optimization suggestions
  lastGeminiAnalysis: number;  // Rate limit AI calls
}

const state: PartnerState = {
  isRunning: true,  // <-- Default to TRUE: Always Listening for Live Monitoring
  persona: { ...PERSONA_DEFAULTS.clinical },
  systemHealth: new Map(),
  externalServices: new Map(),
  currentProcedure: null,
  surgeonModeAutoActive: false,
  lastEventTimestamp: Date.now(),  // Initialize with current time
  eventCount: 0,
  recentEvents: [],
  latencyHistory: new Map(),
  lastGeminiAnalysis: 0
};

// Initialize latency history for each system
Object.values(MedicalSystem).forEach(system => {
  state.latencyHistory.set(system, []);
});

// Initialize system health
Object.values(MedicalSystem).forEach(system => {
  state.systemHealth.set(system, {
    system,
    status: 'healthy',
    latency: 0,
    latencyTrend: 'stable',
    avgLatency5m: 0,
    errorCount: 0,
    errorRate: 0,
    lastHeartbeat: Date.now(),
    stageProgress: 0,
    totalStages: SYSTEM_STAGES[system].total
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Event Listeners
// ─────────────────────────────────────────────────────────────────────────────

type EventCallback = (event: DebugEvent, context: ProcessingContext) => void;
type HealthCallback = (health: Map<MedicalSystem, SystemHealth>) => void;
type JourneyCallback = (journey: PatientJourney) => void;
type PredictionCallback = (predictions: Prediction[]) => void;
type DiagnosisCallback = (diagnosis: GeminiDiagnosis) => void;

interface ProcessingContext {
  journey: PatientJourney | null;
  patterns: DetectedPattern[];
  alerts: Alert[];
  predictions: Prediction[];
}

const eventListeners: Set<EventCallback> = new Set();
const healthListeners: Set<HealthCallback> = new Set();
const journeyListeners: Set<JourneyCallback> = new Set();
const predictionListeners: Set<PredictionCallback> = new Set();
const diagnosisListeners: Set<DiagnosisCallback> = new Set();

// ─────────────────────────────────────────────────────────────────────────────
// Main Event Processing Pipeline
// ─────────────────────────────────────────────────────────────────────────────

export function processEvent(event: DebugEvent): ProcessingContext {
  if (state.persona.mode === 'admin') {
    console.log(`[Partner Engine] Processing event: ${event.type} from ${event.system}`, event);
  }

  state.eventCount++;
  state.lastEventTimestamp = event.timestamp;

  // Store recent events for AI context (keep last 50)
  state.recentEvents.push(event);
  if (state.recentEvents.length > 50) {
    state.recentEvents.shift();
  }

  // Track latency history for optimization suggestions
  if (event.latency) {
    const history = state.latencyHistory.get(event.system) || [];
    history.push(event.latency);
    if (history.length > 100) history.shift();
    state.latencyHistory.set(event.system, history);
  }

  const context: ProcessingContext = {
    journey: null,
    patterns: [],
    alerts: [],
    predictions: []
  };

  // Step 1: Update system health
  updateSystemHealth(event);

  // Step 2: Process correlation / patient journey
  context.journey = processJourneyEvent(event);
  if (context.journey) {
    journeyListeners.forEach(cb => cb(context.journey!));

    // Check for surgeon mode auto-activation
    checkSurgeonModeActivation(event, context.journey);
  }

  // Step 3: Detect patterns
  context.patterns = detectPatterns(event, [...state.recentEvents]);
  if (context.journey) {
    context.patterns.push(...detectJourneyPatterns(context.journey));
  }

  // Step 4: Create alerts AND trigger AI if Critical/Error
  context.patterns.forEach(async (pattern) => {
    if (shouldAlert(pattern)) {
      const alert = createAlert(pattern, state.persona);
      context.alerts.push(alert);

      // HYBRID FEATURE: If Critical/Error, ask Gemini for help
      if (pattern.severity === 'CRITICAL' || pattern.severity === 'ERROR') {
        const diagnosis = await geminiAgent.analyzeFailure(state.recentEvents, pattern);

        if (diagnosis) {
          // Enhance the alert with AI findings
          if (alert.messageVerbose) {
            alert.messageVerbose += `\n\n🤖 AI Diagnosis: ${diagnosis.diagnosis}`;
          }
          (alert as any).remediation = diagnosis.technical_fix;

          // AUTO-RELAY: Communicate with Parent Program
          await relayToParent(alert, diagnosis);

          // Notify diagnosis listeners
          diagnosisListeners.forEach(cb => cb(diagnosis));
        }
      }
    }
  });

  // Step 5: Update prediction state
  updatePredictionState(event);

  // Step 7: Run predictions periodically (every 10 events)
  if (state.eventCount % 10 === 0) {
    const activeJourneys = getActiveJourneys();
    updateActiveJourneys(activeJourneys);
    context.predictions = runPredictions(activeJourneys);
    if (context.predictions.length > 0) {
      predictionListeners.forEach(cb => cb(context.predictions));
    }
  }

  // Notify event listeners
  eventListeners.forEach(cb => cb(event, context));

  return context;
}

// ─────────────────────────────────────────────────────────────────────────────
// Gemini AI Integration - Parent Relay
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Relay AI remediation to Parent App (localhost:3001)
 */
async function relayToParent(alert: any, diagnosis: any): Promise<void> {
  try {
    await fetch('http://localhost:3001/api/debug/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'AI_REMEDIATION',
        system: alert.system,
        issue: alert.title,
        fix: diagnosis.code_snippet,
        diagnosis: diagnosis.diagnosis,
        priority: diagnosis.priority,
        timestamp: Date.now()
      })
    });
    console.log("⚡ Remediations sent to Parent App");
  } catch (e) {
    console.error("Failed to contact Parent App:", e);
  }
}

/**
 * Request AI-powered optimization suggestions for a specific system
 */
export async function requestOptimizationSuggestion(system: MedicalSystem): Promise<void> {
  const latencyHistory = state.latencyHistory.get(system) || [];
  if (latencyHistory.length < 10) {
    console.log('[Partner Engine] Not enough latency data for optimization suggestion');
    return;
  }

  const suggestion = await geminiAgent.generateOptimizationSuggestion(latencyHistory, system);
  if (suggestion) {
    console.log(`[Partner Engine] Optimization suggestion for ${system}:`, suggestion);

    // Relay optimization to parent
    try {
      await fetch('http://localhost:3001/api/debug/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'OPTIMIZATION_SUGGESTION',
          system,
          technique: suggestion.technique,
          description: suggestion.description,
          expectedImprovement: suggestion.expectedImprovement,
          implementation: suggestion.implementation,
          timestamp: Date.now()
        })
      });
      console.log("⚡ Optimization suggestion sent to Parent App");
    } catch (e) {
      console.error("Failed to send optimization to Parent App:", e);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// System Health Management
// ─────────────────────────────────────────────────────────────────────────────

function updateSystemHealth(event: DebugEvent): void {
  const health = state.systemHealth.get(event.system);
  if (!health) return;

  // Normalize missing counters
  health.errorRate = health.errorRate ?? 0;
  health.errorCount = health.errorCount ?? 0;

  // Update latency
  if (event.latency) {
    const prevLatency = health.latency;
    health.latency = event.latency;
    
    // Calculate trend
    if (event.latency > prevLatency * 1.2) {
      health.latencyTrend = 'rising';
    } else if (event.latency < prevLatency * 0.8) {
      health.latencyTrend = 'falling';
    } else {
      health.latencyTrend = 'stable';
    }

    // Update 5-minute average (simplified rolling average)
    health.avgLatency5m = health.avgLatency5m * 0.9 + event.latency * 0.1;
  }

  // Update heartbeat
  health.lastHeartbeat = event.timestamp;

  // Update status based on conditions
  health.status = determineHealthStatus(event, health);

  // Update error rate
  if (isError(event)) {
    health.errorRate = Math.min(100, (health.errorRate ?? 0) + 5);
    health.errorCount = (health.errorCount ?? 0) + 1;
  } else {
    health.errorRate = Math.max(0, (health.errorRate ?? 0) - 1);
  }

  // Update stage progress
  if (typeof event.stage === 'number') {
    const currentProgress = health.stageProgress ?? 0;
    health.stageProgress = Math.max(currentProgress, event.stage);
  }

  // Notify health listeners
  healthListeners.forEach(cb => cb(state.systemHealth));
}

function determineHealthStatus(event: DebugEvent, health: SystemHealth): HealthStatus {
  const errorRate = health.errorRate ?? 0;

  // Critical conditions
  if (isError(event) && errorRate > 50) return 'down';
  if (health.latency > 2000) return 'down';
  
  // Degraded conditions
  if (errorRate > 20) return 'degraded';
  if (health.latency > 1000) return 'degraded';
  if (health.latencyTrend === 'rising' && health.latency > 500) return 'degraded';

  // Monitoring (active procedure)
  if (state.currentProcedure && state.currentProcedure.status === 'in_progress') {
    return 'monitoring';
  }

  return 'healthy';
}

function isError(event: DebugEvent): boolean {
  return event.status === 'CRITICAL' || 
         event.status === 'FAILURE' ||
         event.type === LogType.ERROR ||
         (typeof event.status === 'number' && event.status >= 500);
}

// ─────────────────────────────────────────────────────────────────────────────
// Surgeon Mode Auto-Activation
// ─────────────────────────────────────────────────────────────────────────────

function checkSurgeonModeActivation(event: DebugEvent, journey: PatientJourney): void {
  // Auto-activate on procedure_create
  if (event.stageName?.toLowerCase().includes('procedure') && 
      event.stageName?.toLowerCase().includes('create')) {
    if (state.persona.autoActivate && !state.surgeonModeAutoActive) {
      activateSurgeonMode();
    }
    state.currentProcedure = journey;
  }

  // Auto-deactivate on procedure_save
  if (event.stageName?.toLowerCase().includes('save') ||
      journey.status === 'complete') {
    if (state.surgeonModeAutoActive) {
      deactivateSurgeonMode();
    }
    if (journey.status === 'complete') {
      state.currentProcedure = null;
    }
  }
}

function activateSurgeonMode(): void {
  state.surgeonModeAutoActive = true;
  state.persona = { ...PERSONA_DEFAULTS.surgeon };
  console.log('[Partner] Surgeon Mode auto-activated');
}

function deactivateSurgeonMode(): void {
  state.surgeonModeAutoActive = false;
  state.persona = { ...PERSONA_DEFAULTS.clinical };
  console.log('[Partner] Surgeon Mode deactivated');
}

// ─────────────────────────────────────────────────────────────────────────────
// Alert Filtering
// ─────────────────────────────────────────────────────────────────────────────

function shouldAlert(pattern: DetectedPattern): boolean {
  // Always alert on critical
  if (pattern.severity === 'CRITICAL') return true;

  // In surgeon mode, only alert on critical/error
  if (state.persona.mode === 'surgeon') {
    return pattern.severity === 'ERROR';
  }

  // In clinical mode, alert on warning+
  if (state.persona.mode === 'clinical') {
    return pattern.severity === 'WARNING' || pattern.severity === 'ERROR';
  }

  // IT Admin mode alerts on everything
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// Persona Management
// ─────────────────────────────────────────────────────────────────────────────

export function setPersonaMode(mode: PersonaMode): void {
  state.persona = { ...PERSONA_DEFAULTS[mode] };
  state.surgeonModeAutoActive = false;
  console.log(`[Partner] Mode changed to: ${mode}`);
}

export function getPersonaConfig(): PersonaConfig {
  return { ...state.persona };
}

export function updatePersonaConfig(updates: Partial<PersonaConfig>): void {
  state.persona = { ...state.persona, ...updates };
}

// ─────────────────────────────────────────────────────────────────────────────
// External Service Health Checks
// ─────────────────────────────────────────────────────────────────────────────

export async function checkExternalServices(): Promise<Map<string, ExternalServiceHealth>> {
  const checks = Object.entries(EXTERNAL_SERVICES).map(async ([key, service]) => {
    try {
      const start = Date.now();
      // In browser context, we'd use a health check endpoint
      // This is a simplified simulation
      const health: ExternalServiceHealth = {
        name: service.name,
        host: service.host,
        status: 'healthy',
        lastCheck: Date.now(),
        responseTime: Date.now() - start
      };
      state.externalServices.set(key, health);
      return [key, health] as const;
    } catch (error) {
      const health: ExternalServiceHealth = {
        name: service.name,
        host: service.host,
        status: 'down',
        lastCheck: Date.now()
      };
      state.externalServices.set(key, health);
      return [key, health] as const;
    }
  });

  await Promise.all(checks);
  return state.externalServices;
}

// ─────────────────────────────────────────────────────────────────────────────
// Query Functions
// ─────────────────────────────────────────────────────────────────────────────

export function getSystemHealth(): Map<MedicalSystem, SystemHealth> {
  return new Map(state.systemHealth);
}

export function getSystemHealthArray(): SystemHealth[] {
  return Array.from(state.systemHealth.values());
}

export function getCurrentProcedure(): PatientJourney | null {
  return state.currentProcedure;
}

export function getPartnerStatus(): {
  isRunning: boolean;
  mode: PersonaMode;
  eventCount: number;
  lastEventTime: number;
  activeAlerts: number;
  activePredictions: number;
  activeJourneys: number;
} {
  return {
    isRunning: state.isRunning,
    mode: state.persona.mode,
    eventCount: state.eventCount,
    lastEventTime: state.lastEventTimestamp,
    activeAlerts: getActiveAlerts().length,
    activePredictions: getActivePredictions().length,
    activeJourneys: getActiveJourneys().length
  };
}

export function getDashboardData(): {
  health: SystemHealth[];
  alerts: Alert[];
  predictions: Prediction[];
  journeyAnalysis: JourneyAnalysis;
  currentProcedure: PatientJourney | null;
  persona: PersonaConfig;
} {
  return {
    health: getSystemHealthArray(),
    alerts: getActiveAlerts(),
    predictions: getActivePredictions(),
    journeyAnalysis: analyzeJourneys(),
    currentProcedure: state.currentProcedure,
    persona: state.persona
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Listener Registration
// ─────────────────────────────────────────────────────────────────────────────

export function onEvent(callback: EventCallback): () => void {
  eventListeners.add(callback);
  return () => eventListeners.delete(callback);
}

export function onHealthChange(callback: HealthCallback): () => void {
  healthListeners.add(callback);
  return () => healthListeners.delete(callback);
}

export function onJourneyUpdate(callback: JourneyCallback): () => void {
  journeyListeners.add(callback);
  return () => journeyListeners.delete(callback);
}

export function onPredictions(callback: PredictionCallback): () => void {
  predictionListeners.add(callback);
  return () => predictionListeners.delete(callback);
}

export function onDiagnosis(callback: DiagnosisCallback): () => void {
  diagnosisListeners.add(callback);
  return () => diagnosisListeners.delete(callback);
}

// Re-export alert listeners
export { onAlert, onToast };

// ─────────────────────────────────────────────────────────────────────────────
// Engine Control
// ─────────────────────────────────────────────────────────────────────────────

export function start(): void {
  state.isRunning = true;
  console.log('[Partner Engine] Started');
}

export function stop(): void {
  state.isRunning = false;
  console.log('[Partner Engine] Stopped');
}

export function reset(): void {
  state.eventCount = 0;
  state.lastEventTimestamp = 0;
  state.currentProcedure = null;
  state.surgeonModeAutoActive = false;
  
  // Reset system health
  state.systemHealth.forEach(health => {
    health.status = 'healthy';
    health.latency = 0;
    health.latencyTrend = 'stable';
    health.avgLatency5m = 0;
    health.errorCount = 0;
    health.errorRate = 0;
    health.stageProgress = 0;
  });

  console.log('[Partner Engine] Reset');
}

// ─────────────────────────────────────────────────────────────────────────────
// Export Types
// ─────────────────────────────────────────────────────────────────────────────

export type { ProcessingContext, EventCallback, HealthCallback, JourneyCallback, PredictionCallback, DiagnosisCallback };
