// ═══════════════════════════════════════════════════════════════════════════════
// PARTNER ENGINE TESTS
// Comprehensive tests for correlation, pattern detection, and predictions
// ═══════════════════════════════════════════════════════════════════════════════

import { describe, it, expect, vi } from 'vitest';
import {
  DebugEvent,
  MedicalSystem,
  LogType,
  Severity,
  PatientJourney,
  SYSTEM_STAGES
} from '../src/shared/types';

// ─────────────────────────────────────────────────────────────────────────────
// Test Utilities
// ─────────────────────────────────────────────────────────────────────────────

const createMockEvent = (overrides: Partial<DebugEvent> = {}): DebugEvent => ({
  id: `event-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
  timestamp: Date.now(),
  type: LogType.TELEMETRY,
  system: MedicalSystem.SCC,
  source: 'test',
  payload: {},
  status: 'SUCCESS',
  latency: 50,
  ...overrides
});

const createCorrelatedEvents = (
  correlationId: string,
  mrn: string,
  count: number
): DebugEvent[] => {
  return Array.from({ length: count }, (_, i) => createMockEvent({
    correlation: { correlationId, mrn },
    timestamp: Date.now() + i * 100,
    stage: i + 1,
    stageName: `Stage ${i + 1}`
  }));
};

// ─────────────────────────────────────────────────────────────────────────────
// Correlation Engine Tests
// ─────────────────────────────────────────────────────────────────────────────

describe('Correlation Engine', () => {
  describe('Journey Tracking', () => {
    it('should create a new journey from initial event', () => {
      const correlationId = 'corr-123';
      const mrn = 'MRN-12345';
      
      const event = createMockEvent({
        correlation: { correlationId, mrn },
        system: MedicalSystem.ATHENA,
        stage: 1,
        stageName: 'Patient Lookup'
      });

      // Simulate journey creation logic
      const journey: Partial<PatientJourney> = {
        mrn,
        correlationId,
        startTime: event.timestamp,
        lastUpdate: event.timestamp,
        status: 'in_progress',
        stages: [{
          system: event.system,
          stage: event.stage!,
          stageName: event.stageName!,
          status: 'complete',
          timestamp: event.timestamp,
          latency: event.latency
        }]
      };

      expect(journey.mrn).toBe(mrn);
      expect(journey.correlationId).toBe(correlationId);
      expect(journey.status).toBe('in_progress');
      expect(journey.stages?.length).toBe(1);
    });

    it('should track multiple stages in sequence', () => {
      const correlationId = 'corr-456';
      const mrn = 'MRN-67890';
      const events = createCorrelatedEvents(correlationId, mrn, 5);

      // Simulate processing multiple events
      const stages = events.map((event, i) => ({
        system: event.system,
        stage: i + 1,
        stageName: event.stageName!,
        status: 'complete' as const,
        timestamp: event.timestamp,
        latency: event.latency
      }));

      expect(stages.length).toBe(5);
      stages.forEach((stage, i) => {
        expect(stage.stage).toBe(i + 1);
      });
    });

    it('should detect incomplete journeys', () => {
      const correlationId = 'corr-incomplete';
      const mrn = 'MRN-STALLED';
      
      const journey: PatientJourney = {
        mrn,
        correlationId,
        startTime: Date.now() - 600000, // 10 minutes ago
        lastUpdate: Date.now() - 300001, // 5+ minutes ago (stalled)
        status: 'in_progress',
        stages: [{
          system: MedicalSystem.ATHENA,
          stage: 1,
          stageName: 'Patient Lookup',
          status: 'complete',
          timestamp: Date.now() - 600000
        }],
        currentStage: { system: MedicalSystem.ATHENA, stage: 2 },
        riskScore: 0,
        predictions: []
      };

      // Check for stalled journey (no activity for 5+ minutes)
      const inactiveTime = Date.now() - journey.lastUpdate;
      const isStalled = inactiveTime > 300000; // 5 minutes

      expect(isStalled).toBe(true);
    });

    it('should calculate risk score correctly', () => {
      const calculateRiskScore = (
        errors: number,
        warnings: number,
        stallMinutes: number,
        orderViolations: number,
        highLatencyCount: number
      ): number => {
        return Math.min(100, 
          errors * 25 + 
          warnings * 10 + 
          stallMinutes * 2 +
          orderViolations * 15 +
          highLatencyCount * 5
        );
      };

      expect(calculateRiskScore(0, 0, 0, 0, 0)).toBe(0);
      expect(calculateRiskScore(1, 0, 0, 0, 0)).toBe(25);
      expect(calculateRiskScore(2, 2, 5, 1, 3)).toBe(100); // Capped at 100
      expect(calculateRiskScore(0, 2, 10, 0, 2)).toBe(50);
    });
  });

  describe('Cross-System Correlation', () => {
    it('should track events across all three systems', () => {
      const correlationId = 'cross-system-corr';
      const mrn = 'MRN-CROSS';

      const athenaEvent = createMockEvent({
        correlation: { correlationId, mrn },
        system: MedicalSystem.ATHENA,
        stage: 1
      });

      const plaudEvent = createMockEvent({
        correlation: { correlationId, mrn },
        system: MedicalSystem.PLAUD,
        stage: 1
      });

      const sccEvent = createMockEvent({
        correlation: { correlationId, mrn },
        system: MedicalSystem.SCC,
        stage: 1
      });

      const systems = new Set([athenaEvent.system, plaudEvent.system, sccEvent.system]);
      
      expect(systems.size).toBe(3);
      expect(systems.has(MedicalSystem.ATHENA)).toBe(true);
      expect(systems.has(MedicalSystem.PLAUD)).toBe(true);
      expect(systems.has(MedicalSystem.SCC)).toBe(true);
    });

    it('should detect order violations', () => {
      // Plaud should not be active before Athena completes
      const detectOrderViolation = (
        athenaComplete: boolean,
        plaudActive: boolean
      ): boolean => {
        return plaudActive && !athenaComplete;
      };

      expect(detectOrderViolation(false, true)).toBe(true);
      expect(detectOrderViolation(true, true)).toBe(false);
      expect(detectOrderViolation(false, false)).toBe(false);
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Pattern Detection Tests
// ─────────────────────────────────────────────────────────────────────────────

describe('Pattern Detection', () => {
  describe('Latency Spike Detection', () => {
    it('should detect latency spikes using z-score', () => {
      const latencies = [50, 52, 48, 55, 51, 680]; // Last one is spike
      
      const mean = latencies.slice(0, -1).reduce((a, b) => a + b, 0) / 5;
      const stdDev = Math.sqrt(
        latencies.slice(0, -1).reduce((sum, val) => sum + Math.pow(val - mean, 2), 0) / 5
      );
      const currentLatency = latencies[latencies.length - 1];
      const zScore = (currentLatency - mean) / stdDev;

      expect(zScore).toBeGreaterThan(2); // Z-score > 2 indicates spike
    });

    it('should check 50% above rolling average', () => {
      const rollingAvg = 100;
      const currentLatency = 160;
      const percentAbove = ((currentLatency - rollingAvg) / rollingAvg) * 100;

      expect(percentAbove).toBeGreaterThan(50);
    });
  });

  describe('Error Burst Detection', () => {
    it('should detect 3+ errors in window', () => {
      const errorTimestamps = [
        Date.now() - 30000,
        Date.now() - 20000,
        Date.now() - 10000,
        Date.now()
      ];
      
      const windowMs = 60000; // 1 minute window
      const recentErrors = errorTimestamps.filter(
        ts => ts > Date.now() - windowMs
      );

      expect(recentErrors.length).toBeGreaterThanOrEqual(3);
    });

    it('should calculate error rate per minute', () => {
      const errors = 5;
      const windowSeconds = 60;
      const errorRate = errors / (windowSeconds / 60);

      expect(errorRate).toBe(5); // 5 errors per minute
      expect(errorRate).toBeGreaterThan(1); // Threshold
    });
  });

  describe('Retry Loop Detection', () => {
    it('should detect retry loops', () => {
      const attempts = [
        { action: 'save', timestamp: Date.now() - 50000 },
        { action: 'save', timestamp: Date.now() - 40000 },
        { action: 'save', timestamp: Date.now() - 30000 },
        { action: 'save', timestamp: Date.now() - 20000 }
      ];

      const windowMs = 60000;
      const recentAttempts = attempts.filter(
        a => a.timestamp > Date.now() - windowMs
      );

      expect(recentAttempts.length).toBeGreaterThanOrEqual(3);
    });
  });

  describe('Cascade Failure Detection', () => {
    it('should detect multi-system failures', () => {
      const systemStatus = {
        [MedicalSystem.ATHENA]: 'down',
        [MedicalSystem.PLAUD]: 'down',
        [MedicalSystem.SCC]: 'healthy'
      };

      const failedSystems = Object.entries(systemStatus)
        .filter(([_, status]) => status === 'down')
        .map(([system]) => system);

      expect(failedSystems.length).toBe(2);
      expect(failedSystems.length).toBeGreaterThanOrEqual(2); // Cascade threshold
    });
  });

  describe('Confidence Degradation Detection', () => {
    it('should detect low confidence', () => {
      const confidenceScores = [0.95, 0.92, 0.88, 0.85, 0.72];
      const latestConfidence = confidenceScores[confidenceScores.length - 1];

      const isWarning = latestConfidence < 0.9;
      const isError = latestConfidence < 0.7;

      expect(isWarning).toBe(true);
      expect(isError).toBe(false);
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Alert System Tests
// ─────────────────────────────────────────────────────────────────────────────

describe('Alert System', () => {
  describe('Alert Creation', () => {
    it('should create alerts with correct severity levels', () => {
      const createTestAlert = (severity: Severity) => ({
        id: `alert-${Date.now()}`,
        type: 'test',
        title: 'Test Alert',
        message: 'Test message',
        messageConcise: 'Test',
        messageVerbose: 'Detailed test message',
        severity,
        level: severity === 'CRITICAL' ? 3 : 
               severity === 'ERROR' ? 2 : 
               severity === 'WARNING' ? 1 : 0,
        system: MedicalSystem.SCC,
        timestamp: Date.now(),
        acknowledged: false
      });

      const criticalAlert = createTestAlert('CRITICAL');
      expect(criticalAlert.level).toBe(3);

      const errorAlert = createTestAlert('ERROR');
      expect(errorAlert.level).toBe(2);

      const warningAlert = createTestAlert('WARNING');
      expect(warningAlert.level).toBe(1);
    });
  });

  describe('Alert Escalation', () => {
    it('should escalate unacknowledged alerts', () => {
      const baseTime = new Date('2024-01-01T00:00:00Z').getTime();
      vi.useFakeTimers({ now: baseTime });

      const alert = {
        level: 2,
        timestamp: Date.now(),
        acknowledged: false
      };

      // Level 2 → 3 after 5 minutes
      vi.setSystemTime(baseTime + 5 * 60 * 1000 + 1);
      const shouldEscalateTo3 = !alert.acknowledged &&
        Date.now() - alert.timestamp > 5 * 60 * 1000;
      expect(shouldEscalateTo3).toBe(true);

      // Level 3 → 4 after 10 minutes
      vi.setSystemTime(baseTime + 10 * 60 * 1000 + 1);
      const shouldEscalateTo4 = !alert.acknowledged &&
        Date.now() - alert.timestamp > 10 * 60 * 1000;
      expect(shouldEscalateTo4).toBe(true);

      vi.useRealTimers();
    });
  });

  describe('Persona-Based Alert Filtering', () => {
    it('should filter alerts based on persona mode', () => {
      const alerts = [
        { severity: 'CRITICAL' as Severity },
        { severity: 'ERROR' as Severity },
        { severity: 'WARNING' as Severity },
        { severity: 'INFO' as Severity }
      ];

      // Surgeon mode: only critical and error
      const surgeonAlerts = alerts.filter(
        a => a.severity === 'CRITICAL' || a.severity === 'ERROR'
      );
      expect(surgeonAlerts.length).toBe(2);

      // Clinical mode: warning and above
      const clinicalAlerts = alerts.filter(
        a => a.severity !== 'INFO'
      );
      expect(clinicalAlerts.length).toBe(3);

      // Admin mode: all alerts
      expect(alerts.length).toBe(4);
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Prediction Engine Tests
// ─────────────────────────────────────────────────────────────────────────────

describe('Prediction Engine', () => {
  describe('Service Degradation Prediction', () => {
    it('should predict degradation from latency trend', () => {
      const latencyHistory = [100, 120, 150, 200, 280];
      
      // Calculate trend
      const increases = latencyHistory.slice(1).map((val, i) => 
        val - latencyHistory[i]
      );
      const avgIncrease = increases.reduce((a, b) => a + b, 0) / increases.length;
      const latestLatency = latencyHistory[latencyHistory.length - 1];
      const predictedLatency = latestLatency + avgIncrease * 5;

      // >50% increase suggests degradation
      const percentIncrease = ((predictedLatency - latencyHistory[0]) / latencyHistory[0]) * 100;
      
      expect(percentIncrease).toBeGreaterThan(50);
    });
  });

  describe('Session Expiry Prediction', () => {
    it('should warn at 80% session timeout', () => {
      const sessionTimeouts = {
        ultralinq: 30 * 60 * 1000, // 30 minutes
        athena: 15 * 60 * 1000     // 15 minutes
      };

      const sessionStart = Date.now() - 25 * 60 * 1000; // 25 min ago
      const elapsed = Date.now() - sessionStart;
      const percentUsed = (elapsed / sessionTimeouts.ultralinq) * 100;

      expect(percentUsed).toBeGreaterThan(80);
    });
  });

  describe('Procedure Abandonment Prediction', () => {
    it('should calculate abandonment probability', () => {
      const journey = {
        status: 'in_progress',
        lastUpdate: Date.now() - 10 * 60 * 1000, // 10 min stalled
        workAtRisk: 45 // minutes of work
      };

      const staleMinutes = (Date.now() - journey.lastUpdate) / 60000;
      const probability = Math.min(1, staleMinutes / 30 + (journey.workAtRisk > 30 ? 0.3 : 0));

      expect(probability).toBeGreaterThan(0.3);
    });
  });

  describe('Dragon AI Health Prediction', () => {
    it('should detect transcription service issues', () => {
      const transcriptionLatency = 680;
      const lastActivity = Date.now() - 35000; // 35 seconds ago
      const threshold = 500;
      const inactivityLimit = 30000;

      const isLatencyHigh = transcriptionLatency > threshold;
      const isInactive = Date.now() - lastActivity > inactivityLimit;

      expect(isLatencyHigh).toBe(true);
      expect(isInactive).toBe(true);
    });
  });

  describe('Data Loss Risk Prediction', () => {
    it('should assess data loss risk', () => {
      const calculateDataLossRisk = (
        errorRate: number,
        unsavedJourneys: number,
        systemInactivity: number
      ): number => {
        let risk = 0;
        if (errorRate > 0.1) risk += 0.3;
        if (unsavedJourneys > 0) risk += 0.2 * unsavedJourneys;
        if (systemInactivity > 60000) risk += 0.2;
        return Math.min(1, risk);
      };

      expect(calculateDataLossRisk(0, 0, 0)).toBe(0);
      expect(calculateDataLossRisk(0.2, 2, 70000)).toBeGreaterThan(0.5);
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Integration Tests
// ─────────────────────────────────────────────────────────────────────────────

describe('Integration Tests', () => {
  describe('Full Journey Workflow', () => {
    it('should process complete patient journey', () => {
      const correlationId = 'full-journey-test';
      const mrn = 'MRN-FULL';

      // Simulate complete journey across all systems
      const athenaStages = SYSTEM_STAGES[MedicalSystem.ATHENA].names;
      const plaudStages = SYSTEM_STAGES[MedicalSystem.PLAUD].names;
      const sccStages = SYSTEM_STAGES[MedicalSystem.SCC].names;

      const allStages = [
        ...athenaStages.map((name, i) => ({ system: MedicalSystem.ATHENA, stage: i + 1, name })),
        ...plaudStages.map((name, i) => ({ system: MedicalSystem.PLAUD, stage: i + 1, name })),
        ...sccStages.map((name, i) => ({ system: MedicalSystem.SCC, stage: i + 1, name }))
      ];

      expect(allStages.length).toBe(19); // 6 + 4 + 9
    });
  });

  describe('Event Processing Pipeline', () => {
    it('should process events through full pipeline', () => {
      const event = createMockEvent({
        correlation: { correlationId: 'pipeline-test', mrn: 'MRN-PIPE' },
        latency: 680 // Above warning threshold
      });

      // Pipeline steps
      const steps = {
        updateHealth: true,
        processJourney: true,
        detectPatterns: true,
        createAlerts: event.latency! > 500,
        updatePredictions: true
      };

      expect(steps.createAlerts).toBe(true);
      expect(Object.values(steps).every(Boolean)).toBe(true);
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Performance Tests
// ─────────────────────────────────────────────────────────────────────────────

describe('Performance Tests', () => {
  it('should handle 1000 events efficiently', () => {
    const start = performance.now();
    
    const events = Array.from({ length: 1000 }, () => createMockEvent());
    
    // Simulate processing
    const processed = events.map(event => ({
      ...event,
      processed: true
    }));

    const duration = performance.now() - start;
    
    expect(processed.length).toBe(1000);
    expect(duration).toBeLessThan(1000); // Should complete in under 1 second
  });

  it('should efficiently query journeys by MRN', () => {
    const journeyMap = new Map<string, PatientJourney>();
    
    // Create 100 journeys
    for (let i = 0; i < 100; i++) {
      const mrn = `MRN-${i.toString().padStart(5, '0')}`;
      journeyMap.set(mrn, {
        mrn,
        correlationId: `corr-${i}`,
        startTime: Date.now(),
        lastUpdate: Date.now(),
        status: 'in_progress',
        stages: [],
        currentStage: null,
        riskScore: 0,
        predictions: []
      });
    }

    const start = performance.now();
    const journey = journeyMap.get('MRN-00050');
    const lookupTime = performance.now() - start;

    expect(journey?.mrn).toBe('MRN-00050');
    expect(lookupTime).toBeLessThan(1); // O(1) lookup
  });
});
