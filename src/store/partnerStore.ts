// ═══════════════════════════════════════════════════════════════════════════════
// STATE MANAGEMENT - The Source of Truth
// ═══════════════════════════════════════════════════════════════════════════════
// ARCHITECTURAL NOTE:
// We use Zustand for its ability to handle transient updates (like high-frequency
// telemetry) without triggering unnecessary React renders. The store acts as a
// deterministic database for the frontend.
//
// DATA STRUCTURES:
// - Journeys are stored in a Map to ensure O(1) access by Correlation ID.
// - Alerts are arrays sorted by timestamp priority.
// - Events use a circular buffer pattern (maxEvents) to prevent memory leaks.
//
// ATOMIC UPDATE PATTERN:
// All mutations use Zustand's `set()` with callback form to ensure atomic updates.
// This prevents race conditions when multiple events arrive in rapid succession.
// ═══════════════════════════════════════════════════════════════════════════════

import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import {
  DebugEvent,
  Alert,
  Toast,
  Prediction,
  PatientJourney,
  SystemHealth,
  PersonaConfig,
  PersonaMode,
  MedicalSystem,
  Severity,
  PERSONA_DEFAULTS,
  HealthStatus
} from '../shared/types';

// ─────────────────────────────────────────────────────────────────────────────
// Store State Type
// ─────────────────────────────────────────────────────────────────────────────

interface PartnerState {
  // Engine State
  isRunning: boolean;
  eventCount: number;
  lastEventTimestamp: number;

  // Persona
  persona: PersonaConfig;
  surgeonModeAutoActive: boolean;

  // Events & Telemetry
  events: DebugEvent[];
  maxEvents: number;

  // Alerts & Notifications
  alerts: Alert[];
  toasts: Toast[];

  // Predictions
  predictions: Prediction[];

  // Journeys
  journeys: Map<string, PatientJourney>;
  currentProcedure: PatientJourney | null;

  // System Health
  systemHealth: Map<MedicalSystem, SystemHealth>;

  // Actions
  start: () => void;
  stop: () => void;
  
  // Event Actions
  processEvent: (event: DebugEvent) => void;
  clearEvents: () => void;
  
  // Alert Actions
  addAlert: (alert: Omit<Alert, 'id' | 'timestamp'>) => string;
  acknowledgeAlert: (id: string) => void;
  dismissAlert: (id: string) => void;
  clearAlerts: () => void;
  
  // Toast Actions
  addToast: (toast: Omit<Toast, 'id'>) => string;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
  
  // Prediction Actions
  addPrediction: (prediction: Prediction) => void;
  removePrediction: (id: string) => void;
  clearExpiredPredictions: () => void;
  
  // Journey Actions
  updateJourney: (journey: PatientJourney) => void;
  setCurrentProcedure: (journey: PatientJourney | null) => void;
  clearCompletedJourneys: () => void;
  
  // Health Actions
  updateSystemHealth: (system: MedicalSystem, health: Partial<SystemHealth>) => void;
  
  // Persona Actions
  setMode: (mode: PersonaMode) => void;
  updatePersonaConfig: (config: Partial<PersonaConfig>) => void;
  setSurgeonModeAuto: (active: boolean) => void;
  
  // Computed Selectors
  getActiveAlerts: () => Alert[];
  getCriticalAlerts: () => Alert[];
  getHighRiskPredictions: () => Prediction[];
  getActiveJourneys: () => PatientJourney[];
  getGlobalHealth: () => HealthStatus;
  getGlobalSeverity: () => Severity;
}

// ─────────────────────────────────────────────────────────────────────────────
// Store Implementation
// ─────────────────────────────────────────────────────────────────────────────

export const usePartnerStore = create<PartnerState>()(
  subscribeWithSelector((set, get) => ({
    // Initial State
    isRunning: false,
    eventCount: 0,
    lastEventTimestamp: 0,
    persona: { ...PERSONA_DEFAULTS.clinical },
    surgeonModeAutoActive: false,
    events: [],
    maxEvents: 500,
    alerts: [],
    toasts: [],
    predictions: [],
    journeys: new Map(),
    currentProcedure: null,
    systemHealth: new Map([
      [MedicalSystem.ATHENA, createDefaultHealth(MedicalSystem.ATHENA)],
      [MedicalSystem.PLAUD, createDefaultHealth(MedicalSystem.PLAUD)],
      [MedicalSystem.SCC, createDefaultHealth(MedicalSystem.SCC)]
    ]),

    // Engine Controls
    start: () => set({ isRunning: true }),
    stop: () => set({ isRunning: false }),

    // ─────────────────────────────────────────────────────────────────────────
    // ATOMIC UPDATE: Processing Event
    // This action mutates multiple slices of state (Event Log + Counters)
    // in a single transaction to minimize render cycles.
    // ─────────────────────────────────────────────────────────────────────────
    processEvent: (event) => set((state) => {
      const events = [event, ...state.events].slice(0, state.maxEvents);
      return {
        events,
        eventCount: state.eventCount + 1,
        lastEventTimestamp: event.timestamp
      };
    }),

    clearEvents: () => set({ events: [], eventCount: 0 }),

    // Alert Management
    addAlert: (alertData) => {
      const id = `alert-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      const alert: Alert = {
        ...alertData,
        id,
        timestamp: Date.now()
      };
      set((state) => ({ alerts: [alert, ...state.alerts] }));
      return id;
    },

    acknowledgeAlert: (id) => set((state) => ({
      alerts: state.alerts.map((alert) =>
        alert.id === id
          ? { ...alert, acknowledged: true, acknowledgedAt: Date.now() }
          : alert
      )
    })),

    dismissAlert: (id) => set((state) => ({
      alerts: state.alerts.filter((alert) => alert.id !== id)
    })),

    clearAlerts: () => set({ alerts: [] }),

    // Toast Management
    addToast: (toastData) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
      const toast: Toast = { ...toastData, id };
      set((state) => ({ toasts: [...state.toasts, toast] }));

      // Auto-dismiss non-persistent toasts
      if (!toast.persistent && toast.duration) {
        setTimeout(() => {
          get().dismissToast(id);
        }, toast.duration);
      }

      return id;
    },

    dismissToast: (id) => set((state) => ({
      toasts: state.toasts.filter((toast) => toast.id !== id)
    })),

    clearToasts: () => set({ toasts: [] }),

    // Prediction Management
    addPrediction: (prediction) => set((state) => {
      // Remove existing prediction of same type if present
      const filtered = state.predictions.filter(p => p.type !== prediction.type);
      return { predictions: [...filtered, prediction] };
    }),

    removePrediction: (id) => set((state) => ({
      predictions: state.predictions.filter((p) => p.id !== id)
    })),

    clearExpiredPredictions: () => set((state) => ({
      predictions: state.predictions.filter(
        (p) => !p.expiresAt || p.expiresAt > Date.now()
      )
    })),

    // Journey Management
    updateJourney: (journey) => set((state) => {
      const journeys = new Map(state.journeys);
      journeys.set(journey.mrn, journey);
      return { journeys };
    }),

    setCurrentProcedure: (journey) => set({ currentProcedure: journey }),

    clearCompletedJourneys: () => set((state) => {
      const journeys = new Map(state.journeys);
      journeys.forEach((journey, mrn) => {
        if (journey.status === 'complete') {
          journeys.delete(mrn);
        }
      });
      return { journeys };
    }),

    // Health Updates
    updateSystemHealth: (system, healthUpdate) => set((state) => {
      const systemHealth = new Map(state.systemHealth);
      const current = systemHealth.get(system) || createDefaultHealth(system);
      systemHealth.set(system, { ...current, ...healthUpdate });
      return { systemHealth };
    }),

    // ─────────────────────────────────────────────────────────────────────────
    // PERSONA CONTEXT SWITCHING
    // Changes the "Lens" through which the user sees the data.
    // Surgeon = High Criticality / Low Noise.
    // Admin = High Verbosity / High Noise.
    // ─────────────────────────────────────────────────────────────────────────
    setMode: (mode) => set((state) => ({
      persona: { ...PERSONA_DEFAULTS[mode] }
    })),

    updatePersonaConfig: (config) => set((state) => ({
      persona: { ...state.persona, ...config }
    })),

    setSurgeonModeAuto: (active) => set({ surgeonModeAutoActive: active }),

    // Computed Selectors
    getActiveAlerts: () => {
      const state = get();
      return state.alerts.filter((a) => !a.acknowledged);
    },

    getCriticalAlerts: () => {
      const state = get();
      return state.alerts.filter(
        (a) => a.severity === 'CRITICAL' && !a.acknowledged
      );
    },

    getHighRiskPredictions: () => {
      const state = get();
      return state.predictions.filter((p) => p.probability >= 0.7);
    },

    getActiveJourneys: () => {
      const state = get();
      return Array.from(state.journeys.values()).filter(
        (j) => j.status === 'in_progress'
      );
    },

    getGlobalHealth: () => {
      const state = get();
      const healths = Array.from(state.systemHealth.values());
      if (healths.some((h) => h.status === 'down')) return 'down';
      if (healths.some((h) => h.status === 'degraded')) return 'degraded';
      if (healths.some((h) => h.status === 'monitoring')) return 'monitoring';
      return 'healthy';
    },

    getGlobalSeverity: () => {
      const state = get();
      const criticalAlerts = state.alerts.filter(
        (a) => a.severity === 'CRITICAL' && !a.acknowledged
      );
      if (criticalAlerts.length > 0) return 'CRITICAL';
      if (state.alerts.some((a) => a.severity === 'ERROR' && !a.acknowledged)) {
        return 'ERROR';
      }
      if (state.predictions.some((p) => p.probability >= 0.7)) return 'WARNING';
      return 'INFO';
    }
  }))
);

// ─────────────────────────────────────────────────────────────────────────────
// Helper Functions
// ─────────────────────────────────────────────────────────────────────────────

function createDefaultHealth(system: MedicalSystem): SystemHealth {
  return {
    system,
    status: 'healthy',
    latency: 0,
    avgLatency5m: 0,
    errorCount: 0,
    lastHeartbeat: Date.now(),
    latencyTrend: 'stable'
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Selector Hooks (for optimized re-renders)
// ─────────────────────────────────────────────────────────────────────────────

export const useAlerts = () => usePartnerStore((state) => state.alerts);
export const useToasts = () => usePartnerStore((state) => state.toasts);
export const usePredictions = () => usePartnerStore((state) => state.predictions);
export const useCurrentProcedure = () => usePartnerStore((state) => state.currentProcedure);
export const usePersona = () => usePartnerStore((state) => state.persona);
export const useIsRunning = () => usePartnerStore((state) => state.isRunning);
export const useEventCount = () => usePartnerStore((state) => state.eventCount);

export const useSystemHealthList = () => {
  return usePartnerStore((state) => 
    Array.from(state.systemHealth.values())
  );
};

export const useJourneyList = () => {
  return usePartnerStore((state) => 
    Array.from(state.journeys.values())
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// Store Subscriptions (for side effects)
// ─────────────────────────────────────────────────────────────────────────────

// Subscribe to critical alerts for external notifications
export function subscribeToCriticalAlerts(
  callback: (alerts: Alert[]) => void
): () => void {
  return usePartnerStore.subscribe(
    (state) => state.alerts.filter(a => a.severity === 'CRITICAL' && !a.acknowledged),
    callback,
    { equalityFn: (a, b) => a.length === b.length && a.every((alert, i) => alert.id === b[i]?.id) }
  );
}

// Subscribe to health changes
export function subscribeToHealthChanges(
  callback: (health: HealthStatus) => void
): () => void {
  return usePartnerStore.subscribe(
    (state) => state.getGlobalHealth(),
    callback
  );
}

// Subscribe to active procedure changes
export function subscribeToCurrentProcedure(
  callback: (procedure: PatientJourney | null) => void
): () => void {
  return usePartnerStore.subscribe(
    (state) => state.currentProcedure,
    callback
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Store Actions (for external use)
// ─────────────────────────────────────────────────────────────────────────────

export const partnerActions = {
  start: () => usePartnerStore.getState().start(),
  stop: () => usePartnerStore.getState().stop(),
  processEvent: (event: DebugEvent) => usePartnerStore.getState().processEvent(event),
  addAlert: (alert: Omit<Alert, 'id' | 'timestamp'>) => usePartnerStore.getState().addAlert(alert),
  acknowledgeAlert: (id: string) => usePartnerStore.getState().acknowledgeAlert(id),
  dismissAlert: (id: string) => usePartnerStore.getState().dismissAlert(id),
  addToast: (toast: Omit<Toast, 'id'>) => usePartnerStore.getState().addToast(toast),
  dismissToast: (id: string) => usePartnerStore.getState().dismissToast(id),
  setMode: (mode: PersonaMode) => usePartnerStore.getState().setMode(mode),
  updateJourney: (journey: PatientJourney) => usePartnerStore.getState().updateJourney(journey),
  setCurrentProcedure: (journey: PatientJourney | null) => usePartnerStore.getState().setCurrentProcedure(journey),
  updateSystemHealth: (system: MedicalSystem, health: Partial<SystemHealth>) => 
    usePartnerStore.getState().updateSystemHealth(system, health)
};

export default usePartnerStore;
