// ═══════════════════════════════════════════════════════════════════════════════
// React Hooks for Partner Engine
// ═══════════════════════════════════════════════════════════════════════════════

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  DebugEvent,
  MedicalSystem,
  SystemHealth,
  PatientJourney,
  Prediction,
  Alert,
  Toast,
  PersonaMode,
  PersonaConfig
} from '../shared/types';
import * as PartnerEngine from '../partner/engine';
import { getActiveAlerts, acknowledgeAlert, dismissAlert, getToastQueue, dismissToast } from '../partner/alerts';
import { getActivePredictions } from '../partner/predictions';
import { getActiveJourneys, getJourney, analyzeJourneys } from '../partner/correlation';

// ─────────────────────────────────────────────────────────────────────────────
// usePartnerEngine - Main hook for Partner Engine state
// ─────────────────────────────────────────────────────────────────────────────

export function usePartnerEngine() {
  const [systemHealth, setSystemHealth] = useState<SystemHealth[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [currentProcedure, setCurrentProcedure] = useState<PatientJourney | null>(null);
  const [persona, setPersona] = useState<PersonaConfig>(PartnerEngine.getPersonaConfig());
  const [eventCount, setEventCount] = useState(0);

  useEffect(() => {
    // Subscribe to health changes
    const unsubHealth = PartnerEngine.onHealthChange((health) => {
      setSystemHealth(Array.from(health.values()));
    });

    // Subscribe to alerts
    const unsubAlert = PartnerEngine.onAlert((alert) => {
      setAlerts(getActiveAlerts());
    });

    // Subscribe to toasts
    const unsubToast = PartnerEngine.onToast((toast) => {
      setToasts(getToastQueue());
    });

    // Subscribe to predictions
    const unsubPred = PartnerEngine.onPredictions((preds) => {
      setPredictions(preds);
    });

    // Subscribe to journey updates
    const unsubJourney = PartnerEngine.onJourneyUpdate((journey) => {
      const current = PartnerEngine.getCurrentProcedure();
      setCurrentProcedure(current);
    });

    // Subscribe to events for count
    const unsubEvent = PartnerEngine.onEvent(() => {
      setEventCount(c => c + 1);
    });

    // Start engine
    PartnerEngine.start();

    // Initial state
    setSystemHealth(PartnerEngine.getSystemHealthArray());
    setAlerts(getActiveAlerts());
    setToasts(getToastQueue());
    setPredictions(getActivePredictions());
    setCurrentProcedure(PartnerEngine.getCurrentProcedure());

    return () => {
      unsubHealth();
      unsubAlert();
      unsubToast();
      unsubPred();
      unsubJourney();
      unsubEvent();
      PartnerEngine.stop();
    };
  }, []);

  const changeMode = useCallback((mode: PersonaMode) => {
    PartnerEngine.setPersonaMode(mode);
    setPersona(PartnerEngine.getPersonaConfig());
  }, []);

  const ackAlert = useCallback((alertId: string) => {
    acknowledgeAlert(alertId);
    setAlerts(getActiveAlerts());
  }, []);

  const dismissAlertById = useCallback((alertId: string) => {
    dismissAlert(alertId);
    setAlerts(getActiveAlerts());
  }, []);

  const dismissToastById = useCallback((toastId: string) => {
    dismissToast(toastId);
    setToasts(getToastQueue());
  }, []);

  return {
    systemHealth,
    alerts,
    toasts,
    predictions,
    currentProcedure,
    persona,
    eventCount,
    changeMode,
    acknowledgeAlert: ackAlert,
    dismissAlert: dismissAlertById,
    dismissToast: dismissToastById,
    processEvent: PartnerEngine.processEvent
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// useSystemHealth - Focused hook for system health monitoring
// ─────────────────────────────────────────────────────────────────────────────

export function useSystemHealth() {
  const [health, setHealth] = useState<Map<MedicalSystem, SystemHealth>>(new Map());

  useEffect(() => {
    const unsub = PartnerEngine.onHealthChange(setHealth);
    setHealth(PartnerEngine.getSystemHealth());
    return unsub;
  }, []);

  const getSystemStatus = useCallback((system: MedicalSystem) => {
    return health.get(system);
  }, [health]);

  const getGlobalStatus = useCallback(() => {
    const statuses = Array.from(health.values());
    if (statuses.some(s => s.status === 'down')) return 'down';
    if (statuses.some(s => s.status === 'degraded')) return 'degraded';
    if (statuses.some(s => s.status === 'monitoring')) return 'monitoring';
    return 'healthy';
  }, [health]);

  return {
    health,
    healthArray: Array.from(health.values()),
    getSystemStatus,
    getGlobalStatus
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// useAlerts - Focused hook for alert management
// ─────────────────────────────────────────────────────────────────────────────

export function useAlerts() {
  const [alerts, setAlerts] = useState<Alert[]>([]);

  useEffect(() => {
    const unsub = PartnerEngine.onAlert(() => {
      setAlerts(getActiveAlerts());
    });
    setAlerts(getActiveAlerts());
    return unsub;
  }, []);

  const criticalAlerts = alerts.filter(a => a.severity === 'CRITICAL' && !a.acknowledged);
  const errorAlerts = alerts.filter(a => a.severity === 'ERROR' && !a.acknowledged);
  const warningAlerts = alerts.filter(a => a.severity === 'WARNING' && !a.acknowledged);
  const unacknowledged = alerts.filter(a => !a.acknowledged);

  return {
    alerts,
    criticalAlerts,
    errorAlerts,
    warningAlerts,
    unacknowledged,
    hasCritical: criticalAlerts.length > 0,
    acknowledge: acknowledgeAlert,
    dismiss: dismissAlert
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// useToasts - Focused hook for toast notifications
// ─────────────────────────────────────────────────────────────────────────────

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    const unsub = PartnerEngine.onToast(() => {
      setToasts(getToastQueue());
    });
    setToasts(getToastQueue());
    return unsub;
  }, []);

  // Auto-dismiss non-persistent toasts
  useEffect(() => {
    toasts.forEach(toast => {
      if (!toast.persistent && toast.duration) {
        const timer = setTimeout(() => {
          dismissToast(toast.id);
          setToasts(getToastQueue());
        }, toast.duration);
        return () => clearTimeout(timer);
      }
    });
  }, [toasts]);

  return {
    toasts,
    dismiss: (id: string) => {
      dismissToast(id);
      setToasts(getToastQueue());
    }
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// usePredictions - Focused hook for predictive analytics
// ─────────────────────────────────────────────────────────────────────────────

export function usePredictions() {
  const [predictions, setPredictions] = useState<Prediction[]>([]);

  useEffect(() => {
    const unsub = PartnerEngine.onPredictions(setPredictions);
    setPredictions(getActivePredictions());
    return unsub;
  }, []);

  const highRisk = predictions.filter(p => p.probability >= 0.7);
  const moderate = predictions.filter(p => p.probability >= 0.5 && p.probability < 0.7);

  return {
    predictions,
    highRisk,
    moderate,
    hasHighRisk: highRisk.length > 0,
    topPrediction: predictions.length > 0 ? predictions[0] : null
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// useJourneys - Focused hook for patient journey tracking
// ─────────────────────────────────────────────────────────────────────────────

export function useJourneys() {
  const [activeJourneys, setActiveJourneys] = useState<PatientJourney[]>([]);
  const [analysis, setAnalysis] = useState(() => analyzeJourneys());

  useEffect(() => {
    const unsub = PartnerEngine.onJourneyUpdate(() => {
      setActiveJourneys(getActiveJourneys());
      setAnalysis(analyzeJourneys());
    });
    setActiveJourneys(getActiveJourneys());
    return unsub;
  }, []);

  return {
    activeJourneys,
    analysis,
    getJourney,
    stalled: activeJourneys.filter(j => j.status === 'stalled'),
    failed: activeJourneys.filter(j => j.status === 'failed'),
    inProgress: activeJourneys.filter(j => j.status === 'in_progress')
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// useCurrentProcedure - Focused hook for active surgical procedure
// ─────────────────────────────────────────────────────────────────────────────

export function useCurrentProcedure() {
  const [procedure, setProcedure] = useState<PatientJourney | null>(null);

  useEffect(() => {
    const unsub = PartnerEngine.onJourneyUpdate(() => {
      setProcedure(PartnerEngine.getCurrentProcedure());
    });
    setProcedure(PartnerEngine.getCurrentProcedure());
    return unsub;
  }, []);

  return {
    procedure,
    isActive: procedure !== null && procedure.status === 'in_progress',
    mrn: procedure?.mrn,
    patientName: procedure?.patientName,
    status: procedure?.status,
    riskScore: procedure?.riskScore ?? 0,
    completedStages: procedure?.stages.filter(s => s.status === 'complete').length ?? 0,
    totalStages: procedure?.stages.length ?? 0
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// usePersona - Focused hook for persona mode management
// ─────────────────────────────────────────────────────────────────────────────

export function usePersona() {
  const [persona, setPersona] = useState<PersonaConfig>(PartnerEngine.getPersonaConfig());

  const changeMode = useCallback((mode: PersonaMode) => {
    PartnerEngine.setPersonaMode(mode);
    setPersona(PartnerEngine.getPersonaConfig());
  }, []);

  const updateConfig = useCallback((updates: Partial<PersonaConfig>) => {
    PartnerEngine.updatePersonaConfig(updates);
    setPersona(PartnerEngine.getPersonaConfig());
  }, []);

  return {
    persona,
    mode: persona.mode,
    verbosity: persona.verbosity,
    audioEnabled: persona.audioEnabled,
    changeMode,
    updateConfig,
    isSurgeonMode: persona.mode === 'surgeon',
    isClinicalMode: persona.mode === 'clinical',
    isAdminMode: persona.mode === 'admin'
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// useEventSimulator - Development/Testing hook for simulating events
// ─────────────────────────────────────────────────────────────────────────────

export function useEventSimulator() {
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isRunning, setIsRunning] = useState(false);

  const generateEvent = useCallback((): DebugEvent => {
    const systems = Object.values(MedicalSystem);
    const system = systems[Math.floor(Math.random() * systems.length)];
    const rand = Math.random();
    
    let type: any = 'API_CORE';
    let status: any = 200;
    let latency = Math.floor(Math.random() * 200);
    const maxStages = system === MedicalSystem.ATHENA ? 6 : system === MedicalSystem.PLAUD ? 4 : 9;
    const stage = Math.floor(Math.random() * maxStages) + 1;

    if (rand > 0.98) {
      type = 'SERVER_SOS';
      status = 'CRITICAL';
      latency = 2000;
    } else if (rand > 0.90) {
      type = 'CRITICAL_EXCEPTION';
      status = 500;
      latency = 1200;
    } else if (rand > 0.80) {
      type = 'DRAGON_VOICE_AI';
      latency = 600;
    } else if (rand > 0.70) {
      type = 'FHIR_CONVERSION';
      latency = 150;
    }

    return {
      id: `evt-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      timestamp: Date.now(),
      system,
      type,
      source: `/api/v1/telemetry/stage/${stage}`,
      payload: { 
        stage, 
        status: 'OK', 
        mrn: 'PT-9942',
        confidence: Math.floor(Math.random() * 30) + 70
      },
      status,
      latency,
      stage,
      correlation: {
        correlationId: `corr-${Date.now().toString(36)}`,
        mrn: 'PT-9942',
        sessionId: `sess-${Date.now().toString(36)}`
      }
    };
  }, []);

  const start = useCallback((intervalMs = 3000) => {
    if (intervalRef.current) return;
    setIsRunning(true);
    intervalRef.current = setInterval(() => {
      const event = generateEvent();
      PartnerEngine.processEvent(event);
    }, intervalMs);
  }, [generateEvent]);

  const stop = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    setIsRunning(false);
  }, []);

  const sendSingle = useCallback(() => {
    const event = generateEvent();
    PartnerEngine.processEvent(event);
    return event;
  }, [generateEvent]);

  useEffect(() => {
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
      }
    };
  }, []);

  return {
    isRunning,
    start,
    stop,
    sendSingle,
    generateEvent
  };
}
