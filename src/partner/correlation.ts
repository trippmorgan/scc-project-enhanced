// ═══════════════════════════════════════════════════════════════════════════════
// CORRELATION ENGINE - Cross-System Patient Journey Tracking
// ═══════════════════════════════════════════════════════════════════════════════

import {
  DebugEvent,
  MedicalSystem,
  PatientJourney,
  JourneyStage,
  JourneyStageStatus,
  SYSTEM_STAGES,
  CorrelationMetadata,
  Prediction
} from '../shared/types';

// ─────────────────────────────────────────────────────────────────────────────
// Journey Store
// ─────────────────────────────────────────────────────────────────────────────

interface JourneyStore {
  journeys: Map<string, PatientJourney>;
  mrnIndex: Map<string, string[]>; // MRN -> correlationIds
  activeJourneys: Set<string>;
}

const store: JourneyStore = {
  journeys: new Map(),
  mrnIndex: new Map(),
  activeJourneys: new Set()
};

// ─────────────────────────────────────────────────────────────────────────────
// Journey Initialization
// ─────────────────────────────────────────────────────────────────────────────

export function initializeJourney(
  correlationId: string, 
  mrn: string, 
  metadata?: Partial<PatientJourney>
): PatientJourney {
  const now = Date.now();
  
  // Initialize all stages as pending
  const stages: JourneyStage[] = [];
  
  Object.entries(SYSTEM_STAGES).forEach(([system, config]) => {
    config.names.forEach((name, index) => {
      stages.push({
        system: system as MedicalSystem,
        stage: index + 1,
        stageName: name,
        status: 'pending'
      });
    });
  });

  const journey: PatientJourney = {
    mrn,
    correlationId,
    startTime: now,
    lastUpdate: now,
    stages,
    currentStage: null,
    status: 'in_progress',
    riskScore: 0,
    predictions: [],
    ...metadata
  };

  store.journeys.set(correlationId, journey);
  store.activeJourneys.add(correlationId);

  // Update MRN index
  const existingCorrelations = store.mrnIndex.get(mrn) || [];
  existingCorrelations.push(correlationId);
  store.mrnIndex.set(mrn, existingCorrelations);

  return journey;
}

// ─────────────────────────────────────────────────────────────────────────────
// Event Processing
// ─────────────────────────────────────────────────────────────────────────────

export function processEvent(event: DebugEvent): PatientJourney | null {
  const correlationId = event.correlation?.correlationId;
  const mrn = event.correlation?.mrn || event.payload?.mrn;

  if (!correlationId && !mrn) return null;

  // Find or create journey
  let journey: PatientJourney | undefined;

  if (correlationId) {
    journey = store.journeys.get(correlationId);
  }

  if (!journey && mrn) {
    const correlations = store.mrnIndex.get(mrn);
    if (correlations?.length) {
      // Get the most recent active journey for this MRN
      const activeCorrelation = correlations.find(c => store.activeJourneys.has(c));
      if (activeCorrelation) {
        journey = store.journeys.get(activeCorrelation);
      }
    }
  }

  // Initialize new journey if needed
  if (!journey && mrn) {
    const newCorrelationId = correlationId || `journey-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    journey = initializeJourney(newCorrelationId, mrn, {
      patientName: event.payload?.patientName,
      procedureType: event.payload?.procedureType,
      physician: event.payload?.physician
    });
  }

  if (!journey) return null;

  // Update journey with event data
  updateJourneyStage(journey, event);
  journey.lastUpdate = Date.now();

  // Calculate risk score
  journey.riskScore = calculateRiskScore(journey);

  // Check for stalled/failed states
  updateJourneyStatus(journey);

  return journey;
}

// ─────────────────────────────────────────────────────────────────────────────
// Stage Updates
// ─────────────────────────────────────────────────────────────────────────────

function updateJourneyStage(journey: PatientJourney, event: DebugEvent): void {
  const stageNum = event.stage || event.payload?.stage;
  if (!stageNum) return;

  const stageIndex = journey.stages.findIndex(
    s => s.system === event.system && s.stage === stageNum
  );

  if (stageIndex === -1) return;

  const stage = journey.stages[stageIndex];
  const oldStatus = stage.status;
  
  // Determine status based on event
  let status: JourneyStageStatus = 'active';
  
  if (event.status === 'CRITICAL' || event.status === 'FAILURE') {
    status = 'error';
  } else if (event.status === 200 || event.status === 'SUCCESS') {
    status = 'complete';
  } else if (typeof event.status === 'number' && event.status >= 400) {
    status = 'error';
  } else if (event.latency && isLatencyWarning(event.system, stageNum, event.latency)) {
    status = 'warning';
  }

  // LOG TRANSITION
  if (status !== oldStatus) {
    console.log(`[Correlation] Journey ${journey.mrn} Stage ${stageNum} (${event.system}): ${oldStatus} -> ${status}`);
  }

  stage.status = status;
  stage.timestamp = event.timestamp;
  stage.latency = event.latency;

  if (status === 'error') {
    stage.error = event.payload?.error || `Error at ${event.source}`;
  }

  // Update current stage pointer
  if (status === 'active' || status === 'warning') {
    journey.currentStage = { system: event.system, stage: stageNum };
  }
}

function isLatencyWarning(system: MedicalSystem, stage: number, latency: number): boolean {
  const key = `${system}:stage${stage}`;
  
  // Use general thresholds based on system
  if (system === MedicalSystem.SCC) {
    return latency > 500;
  }
  return latency > 100;
}

// ─────────────────────────────────────────────────────────────────────────────
// Risk Scoring
// ─────────────────────────────────────────────────────────────────────────────

function calculateRiskScore(journey: PatientJourney): number {
  let score = 0;

  // Factor 1: Error stages
  const errorStages = journey.stages.filter(s => s.status === 'error').length;
  score += errorStages * 25;

  // Factor 2: Warning stages
  const warningStages = journey.stages.filter(s => s.status === 'warning').length;
  score += warningStages * 10;

  // Factor 3: Stalled progress (no update in 30 seconds during active procedure)
  const timeSinceUpdate = Date.now() - journey.lastUpdate;
  if (journey.status === 'in_progress' && timeSinceUpdate > 30000) {
    score += Math.min(30, Math.floor(timeSinceUpdate / 10000) * 5);
  }

  // Factor 4: Out of order stages
  const orderViolations = detectOrderViolations(journey);
  score += orderViolations * 15;

  // Factor 5: High latency stages
  const highLatencyStages = journey.stages.filter(s => s.latency && s.latency > 1000).length;
  score += highLatencyStages * 10;

  return Math.min(100, score);
}

function detectOrderViolations(journey: PatientJourney): number {
  let violations = 0;
  const systemOrder = [MedicalSystem.ATHENA, MedicalSystem.PLAUD, MedicalSystem.SCC];

  // Check if later system stages complete before earlier systems
  for (let i = 0; i < systemOrder.length - 1; i++) {
    const currentSystemStages = journey.stages.filter(s => s.system === systemOrder[i]);
    const nextSystemStages = journey.stages.filter(s => s.system === systemOrder[i + 1]);

    const currentComplete = currentSystemStages.every(s => s.status === 'complete');
    const nextHasActivity = nextSystemStages.some(s => s.status === 'complete' || s.status === 'active');

    if (!currentComplete && nextHasActivity) {
      violations++;
    }
  }

  return violations;
}

// ─────────────────────────────────────────────────────────────────────────────
// Status Updates
// ─────────────────────────────────────────────────────────────────────────────

function updateJourneyStatus(journey: PatientJourney): void {
  const completedStages = journey.stages.filter(s => s.status === 'complete').length;
  const errorStages = journey.stages.filter(s => s.status === 'error').length;
  const totalStages = journey.stages.length;
  const timeSinceUpdate = Date.now() - journey.lastUpdate;

  if (completedStages === totalStages) {
    journey.status = 'complete';
    store.activeJourneys.delete(journey.correlationId);
  } else if (errorStages > 3 || journey.riskScore > 75) {
    journey.status = 'failed';
  } else if (timeSinceUpdate > 120000 && journey.status === 'in_progress') {
    journey.status = 'stalled';
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Query Functions
// ─────────────────────────────────────────────────────────────────────────────

export function getJourney(correlationId: string): PatientJourney | undefined {
  return store.journeys.get(correlationId);
}

export function getJourneysByMRN(mrn: string): PatientJourney[] {
  const correlations = store.mrnIndex.get(mrn) || [];
  return correlations
    .map(c => store.journeys.get(c))
    .filter((j): j is PatientJourney => j !== undefined);
}

export function getActiveJourneys(): PatientJourney[] {
  return Array.from(store.activeJourneys)
    .map(c => store.journeys.get(c))
    .filter((j): j is PatientJourney => j !== undefined);
}

export function getIncompleteJourneys(): PatientJourney[] {
  return Array.from(store.journeys.values()).filter(
    j => j.status === 'stalled' || j.status === 'failed' || 
    (j.status === 'in_progress' && Date.now() - j.lastUpdate > 60000)
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Journey Analysis
// ─────────────────────────────────────────────────────────────────────────────

export interface JourneyAnalysis {
  totalJourneys: number;
  activeJourneys: number;
  completedJourneys: number;
  stalledJourneys: number;
  failedJourneys: number;
  averageCompletionTime: number;
  commonFailurePoints: Array<{ system: MedicalSystem; stage: number; count: number }>;
}

export function analyzeJourneys(): JourneyAnalysis {
  const journeys = Array.from(store.journeys.values());
  
  const completedJourneys = journeys.filter(j => j.status === 'complete');
  const avgTime = completedJourneys.length > 0
    ? completedJourneys.reduce((sum, j) => sum + (j.lastUpdate - j.startTime), 0) / completedJourneys.length
    : 0;

  // Find common failure points
  const failureMap = new Map<string, number>();
  journeys.forEach(journey => {
    journey.stages.filter(s => s.status === 'error').forEach(stage => {
      const key = `${stage.system}:${stage.stage}`;
      failureMap.set(key, (failureMap.get(key) || 0) + 1);
    });
  });

  const commonFailures = Array.from(failureMap.entries())
    .map(([key, count]) => {
      const [system, stage] = key.split(':');
      return { system: system as MedicalSystem, stage: parseInt(stage), count };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  return {
    totalJourneys: journeys.length,
    activeJourneys: store.activeJourneys.size,
    completedJourneys: completedJourneys.length,
    stalledJourneys: journeys.filter(j => j.status === 'stalled').length,
    failedJourneys: journeys.filter(j => j.status === 'failed').length,
    averageCompletionTime: avgTime,
    commonFailurePoints: commonFailures
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Export Store for Testing/Debug
// ─────────────────────────────────────────────────────────────────────────────

export function clearStore(): void {
  store.journeys.clear();
  store.mrnIndex.clear();
  store.activeJourneys.clear();
}

export function getStoreSnapshot() {
  return {
    journeyCount: store.journeys.size,
    activeCount: store.activeJourneys.size,
    mrnCount: store.mrnIndex.size
  };
}
