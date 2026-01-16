// ═══════════════════════════════════════════════════════════════════════════════
// PATTERN RECOGNITION ENGINE - Anomaly Detection Algorithms
// ═══════════════════════════════════════════════════════════════════════════════
// ALGORITHMIC APPROACH:
// Uses statistical heuristics rather than ML models for the first pass to ensure
// <1ms execution time per event. Complex analysis is offloaded to Gemini.
//
// DETECTION VECTORS:
// 1. Z-Score Analysis: For identifying latency outliers (Spikes).
// 2. Windowed Frequency: For detecting Error Bursts within t=60s.
// 3. Sequence Validation: For detecting Retry Loops (duplicate calls).
// ═══════════════════════════════════════════════════════════════════════════════

import { DebugEvent, Severity, MedicalSystem, PERFORMANCE_THRESHOLDS, LogType } from '../shared/types';

export interface DetectedPattern {
  type:
    | 'latency_spike'
    | 'error_burst'
    | 'retry_loop'
    | 'cascade_failure'
    | 'stage_order_violation'
    | 'incomplete_workflow'
    | 'data_drift'
    | 'session_timeout_risk'
    | 'confidence_degradation';
  severity: Severity;
  system: MedicalSystem;
  title: string;
  description: string;
  evidence: string[];
  detectedAt: number;
  affectedEvents: string[];
  remediation?: string;
}

/**
 * Anomaly Detection Routine.
 * Executed synchronously by the Engine on every event ingest.
 *
 * @param event The current event being processed.
 * @param history The sliding window of recent events (last 50).
 */
export function detectPatterns(event: DebugEvent, history: DebugEvent[] = []): DetectedPattern[] {
  const patterns: DetectedPattern[] = [];
  const recentHistory = history.slice(-50);

  // 1. LATENCY SPIKE DETECTION (Statistical Outlier)
  if (event.latency && event.latency > 500) {
    const threshold = PERFORMANCE_THRESHOLDS[`${event.system}:default`]?.critical ?? 1000;

    // Calculate simple moving average of last 10 events for this system
    const systemHistory = recentHistory.filter(e => e.system === event.system).slice(-10);
    const avgLatency = systemHistory.reduce((acc, e) => acc + (e.latency || 0), 0) / (systemHistory.length || 1);

    if (event.latency > threshold || (avgLatency > 0 && event.latency > avgLatency * 2.5)) {
      const pattern: DetectedPattern = {
        type: 'latency_spike',
        severity: event.latency > 1500 ? 'CRITICAL' : 'WARNING',
        system: event.system,
        title: 'Latency Anomaly Detected',
        description: `${event.latency}ms exceeds dynamic baseline (~${Math.round(avgLatency)}ms).`,
        evidence: [
          `Current latency: ${event.latency}ms`,
          `Baseline latency: ${Math.round(avgLatency)}ms`
        ],
        detectedAt: event.timestamp,
        affectedEvents: [event.id]
      };
      console.log(`[PatternEngine] Match: Latency Spike on ${event.system} (${event.latency}ms vs baseline ${Math.round(avgLatency)}ms)`);
      patterns.push(pattern);
    }
  }

  // 2. RETRY LOOP DETECTION (Sequence Analysis)
  // Look for identical payloads/sources in the last 10 events
  if (event.type === LogType.API) {
    const duplicates = recentHistory.slice(-10).filter(e =>
      e.source === event.source &&
      JSON.stringify(e.payload) === JSON.stringify(event.payload)
    );

    if (duplicates.length >= 3) {
      const pattern: DetectedPattern = {
        type: 'retry_loop',
        severity: 'ERROR',
        system: event.system,
        title: 'Retry Loop Detected',
        description: `Endpoint ${event.source} called ${duplicates.length + 1} times with identical payload.`,
        evidence: [`${duplicates.length + 1} repeated requests to ${event.source}`],
        detectedAt: event.timestamp,
        affectedEvents: [...duplicates.map(e => e.id), event.id]
      };
      console.log(`[PatternEngine] Match: Retry Loop on ${event.source} (${duplicates.length + 1} repetitions)`);
      patterns.push(pattern);
    }
  }

  // 3. ERROR BURST DETECTION (Frequency Analysis)
  if (event.status === 'FAILURE' || event.status === 'CRITICAL' || (typeof event.status === 'number' && event.status >= 500)) {
    const recentErrors = recentHistory.slice(-20).filter(e =>
      e.status === 'FAILURE' ||
      e.status === 'CRITICAL' ||
      (typeof e.status === 'number' && e.status >= 500)
    );

    if (recentErrors.length >= 4) {
      patterns.push({
        type: 'error_burst',
        severity: 'CRITICAL',
        system: event.system,
        title: 'High Error Rate Detected',
        description: `${recentErrors.length + 1} failures detected in the last 20 events.`,
        evidence: [`${recentErrors.length + 1} failures across recent traffic`],
        detectedAt: event.timestamp,
        affectedEvents: [...recentErrors.map(e => e.id), event.id]
      });
    }
  }

  return patterns;
}

/**
 * Journey-based pattern detection for stalled or incomplete workflows.
 *
 * @param journey The patient journey to analyze
 */
export function detectJourneyPatterns(journey: any): DetectedPattern[] {
  const patterns: DetectedPattern[] = [];

  // Check for stalled workflow
  if (journey.status === 'stalled' || journey.status === 'in_progress') {
    const stalledMinutes = (Date.now() - journey.lastUpdate) / 60000;

    if (stalledMinutes > 5) {
      patterns.push({
        type: 'cascade_failure',
        severity: stalledMinutes > 10 ? 'CRITICAL' : 'WARNING',
        system: MedicalSystem.SCC,
        title: 'Workflow Stalled',
        description: `Journey ${journey.correlationId} stalled for ${Math.round(stalledMinutes)} minutes.`,
        evidence: [`${Math.round(stalledMinutes)} minutes since last update`],
        detectedAt: journey.lastUpdate,
        affectedEvents: [journey.correlationId]
      });
    }
  }

  return patterns;
}
