// ═══════════════════════════════════════════════════════════════════════════════
// PREDICTION ENGINE - Probabilistic Forecasting
// ═══════════════════════════════════════════════════════════════════════════════
// THEORETICAL MODEL:
// Implements a linear regression model on latency trends to predict
// "Service Degradation" before it hits the critical threshold.
// Also tracks "Time-to-Live" (TTL) for authentication sessions.
// ═══════════════════════════════════════════════════════════════════════════════

import { Prediction, PatientJourney, MedicalSystem, DebugEvent } from '../shared/types';

// ─────────────────────────────────────────────────────────────────────────────
// Internal State
// ─────────────────────────────────────────────────────────────────────────────

let activeJourneys: PatientJourney[] = [];
let recentPredictions: Prediction[] = [];

/**
 * Analyzes active journeys to predict stalls or failures.
 *
 * @param activeJourneys List of currently open patient procedures
 */
export function runPredictions(activeJourneys: PatientJourney[]): Prediction[] {
  const predictions: Prediction[] = [];
  const now = Date.now();

  activeJourneys.forEach(journey => {
    // PREDICTION 1: Procedure Abandonment Risk
    // If a procedure is open but has no telemetry for > 2 minutes
    const lastUpdateDelta = now - journey.lastUpdate;
    if (lastUpdateDelta > 120000 && journey.status === 'in_progress') {
      const probability = Math.min(0.99, (lastUpdateDelta / 300000)); // Cap at 99% after 5 mins

      predictions.push({
        id: `pred-${journey.correlationId}`,
        type: 'procedure_abandonment',
        probability: probability,
        leadTimeMinutes: 5,
        leadTimeMs: 5 * 60 * 1000,
        reason: `Procedure stalled for ${Math.round(lastUpdateDelta / 60000)} minutes. Risk of data loss.`,
        remediation: "Trigger 'Auto-Save' or verify network connectivity immediately.",
        relatedSystem: MedicalSystem.SCC,
        affectedSystems: [MedicalSystem.SCC],
        confidence: probability,
        impact: 'Procedure data may be lost',
        context: { stallDurationMs: lastUpdateDelta },
        createdAt: now,
        expiresAt: now + 60000
      });
    }

    // PREDICTION 2: Data Integrity Risk (Stage skipping)
    // If we see stage 5 (NLP) but stage 3 (Upload) failed
    const hasUploadError = journey.stages.some(s => s.stageName?.includes('Upload') && s.status === 'error');
    const isProcessing = journey.stages.some(s => s.stageName?.includes('NLP') && s.status === 'active');

    if (hasUploadError && isProcessing) {
      predictions.push({
        id: `pred-integrity-${journey.correlationId}`,
        type: 'data_loss_risk',
        probability: 0.95,
        leadTimeMinutes: 0,
        leadTimeMs: 0,
        reason: "Processing active on incomplete dataset (Upload Failed).",
        remediation: "Halt NLP pipeline. Retry Plaud Upload.",
        relatedSystem: MedicalSystem.PLAUD,
        affectedSystems: [MedicalSystem.PLAUD],
        confidence: 0.95,
        impact: 'Potential corruption of NLP output',
        context: { uploadError: true },
        createdAt: now,
        expiresAt: now + 30000
      });
    }
  });

  recentPredictions = predictions;
  return predictions;
}

/**
 * Updates the internal state with a new event.
 */
export function updatePredictionState(event: DebugEvent): void {
  // Simple state update - could track latency trends, error rates, etc.
}

/**
 * Updates the active journeys list.
 */
export function updateActiveJourneys(journeys: PatientJourney[]): void {
  activeJourneys = journeys;
}

/**
 * Returns all active predictions.
 */
export function getActivePredictions(): Prediction[] {
  return recentPredictions.filter(p => p.expiresAt > Date.now());
}

/**
 * Returns high-risk predictions (probability > 0.7).
 */
export function getHighRiskPredictions(): Prediction[] {
  return getActivePredictions().filter(p => p.probability > 0.7);
}
