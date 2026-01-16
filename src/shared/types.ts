// ═══════════════════════════════════════════════════════════════════════════════
// SCC SENTINEL - Enhanced Type Definitions
// Perfect Browser Partner Implementation
// ═══════════════════════════════════════════════════════════════════════════════

export enum MedicalSystem {
  ATHENA = 'athena-scraper',
  PLAUD = 'plaud-ai',
  SCC = 'surgical-command-center'
}

export enum LogType {
  API = 'API_CORE',
  WS = 'WEBSOCKET_REALTIME',
  FHIR = 'FHIR_CONVERSION',
  DRAGON = 'DRAGON_VOICE_AI',
  PACS = 'ULTRALINQ_PACS',
  ERROR = 'CRITICAL_EXCEPTION',
  HELP_REQUEST = 'SERVER_SOS',
  TELEMETRY = 'TELEMETRY_STAGE'
}

export type Severity = 'INFO' | 'WARNING' | 'ERROR' | 'CRITICAL';
export type AlertLevel = 0 | 1 | 2 | 3 | 4;
export type PersonaMode = 'surgeon' | 'clinical' | 'admin';
export type VerbosityMode = 'concise' | 'standard' | 'verbose';

// Type aliases for component compatibility (Source A naming) - Part 1
export type EventSeverity = Severity;
export type SystemName = MedicalSystem;
export type VerbosityLevel = VerbosityMode;

// ─────────────────────────────────────────────────────────────────────────────
// CORRELATION & JOURNEY TRACKING
// ─────────────────────────────────────────────────────────────────────────────

export interface CorrelationMetadata {
  correlationId: string;
  mrn?: string;
  sessionId?: string;
  procedureId?: string;
  parentCorrelationId?: string;
}

export interface DebugEvent {
  id: string;
  timestamp: number;
  type: LogType;
  system: MedicalSystem;
  source: string;
  payload: any;
  status: number | 'SUCCESS' | 'FAILURE' | 'PENDING' | 'CRITICAL';
  latency?: number;
  latencyMs?: number;  // Alias for component compatibility
  severity?: Severity;  // For component compatibility
  metadata?: Record<string, any>;  // For component compatibility
  integrity_hash?: string;
  correlation?: CorrelationMetadata;
  stage?: number;
  stageName?: string;
}

// Stage definitions per system from spec
export const SYSTEM_STAGES: Record<MedicalSystem, { total: number; names: string[] }> = {
  [MedicalSystem.ATHENA]: {
    total: 6,
    names: ['Patient Lookup', 'Context Load', 'Session Init', 'Workflow Fetch', 'Data Extract', 'FHIR Convert']
  },
  [MedicalSystem.PLAUD]: {
    total: 4,
    names: ['Audio Capture', 'Upload Queue', 'Backend Sync', 'Confirmation']
  },
  [MedicalSystem.SCC]: {
    total: 9,
    names: ['Procedure Create', 'Patient Load', 'Transcription Init', 'Dragon AI Connect', 'Live Transcribe', 'NLP Extract', 'Validation', 'Save Procedure', 'Audit Log']
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// PATIENT JOURNEY
// ─────────────────────────────────────────────────────────────────────────────

export type JourneyStageStatus = 'pending' | 'active' | 'complete' | 'error' | 'warning';

export interface JourneyStage {
  system: MedicalSystem;
  stage: number;
  stageName: string;
  status: JourneyStageStatus;
  timestamp?: number;
  latency?: number;
  latencyMs?: number;  // Alias for component compatibility
  error?: string;
}

// Type aliases for component compatibility (Source A naming) - Part 2
export type StageStatus = JourneyStageStatus;
export type SystemStage = JourneyStage;

export interface PatientJourney {
  mrn: string;
  patientName?: string;
  correlationId: string;
  procedureType?: string;
  physician?: string;
  startTime: number;
  lastUpdate: number;
  stages: JourneyStage[];
  currentStage: { system: MedicalSystem; stage: number } | null;
  status: 'in_progress' | 'complete' | 'stalled' | 'failed';
  riskScore: number;
  predictions: Prediction[];
}

// ─────────────────────────────────────────────────────────────────────────────
// ALERTS & NOTIFICATIONS
// ─────────────────────────────────────────────────────────────────────────────

export interface Alert {
  id: string;
  type: string;
  timestamp: number;
  severity: Severity;
  level: AlertLevel;
  system: MedicalSystem;
  title: string;
  message: string;
  messageVerbose?: string;
  messageConcise?: string;
  acknowledged: boolean;
  acknowledgedAt?: number;
  escalatedAt?: number;
  correlationId?: string;
  relatedCorrelationId?: string;
  actionRequired?: boolean;
  remediation?: string;
}

export interface Toast {
  id: string;
  message: string;
  severity: Severity;
  system?: MedicalSystem;
  duration?: number;
  persistent?: boolean;
  position?: 'top-right' | 'top-center' | 'bottom-right';
  soundEnabled?: boolean;
}

// ─────────────────────────────────────────────────────────────────────────────
// PREDICTIONS & ANALYTICS
// ─────────────────────────────────────────────────────────────────────────────

export type PredictionType = 
  | 'service_degradation' 
  | 'session_expiry' 
  | 'procedure_abandonment' 
  | 'dragon_ai_failure'
  | 'data_loss_risk';

export interface Prediction {
  id: string;
  type: PredictionType;
  probability: number;
  leadTimeMinutes: number;
  leadTimeMs?: number;
  reason: string;
  remediation: string;
  relatedSystem?: MedicalSystem;
  affectedSystems?: MedicalSystem[];
  confidence?: number;
  impact?: string;
  context?: Record<string, any>;
  message?: string;
  createdAt: number;
  expiresAt: number;
}

// ─────────────────────────────────────────────────────────────────────────────
// SYSTEM HEALTH
// ─────────────────────────────────────────────────────────────────────────────

export type HealthStatus = 'healthy' | 'monitoring' | 'degraded' | 'down';

export interface SystemHealth {
  system: MedicalSystem;
  status: HealthStatus;
  latency: number;
  latencyTrend: 'stable' | 'rising' | 'falling';
  avgLatency5m: number;
  errorCount: number;
  errorRate?: number;
  lastHeartbeat: number;
  stageProgress?: number;
  totalStages?: number;
}

export interface ExternalServiceHealth {
  name: string;
  host: string;
  status: HealthStatus;
  lastCheck: number;
  responseTime?: number;
}

export const EXTERNAL_SERVICES = {
  DRAGON_AI: { name: 'Dragon AI', host: '100.101.184.20:5005' },
  ULTRALINQ: { name: 'UltraLinq PACS', host: 'app.ultralinq.net' },
  PLAUD_BACKEND: { name: 'Plaud Backend', host: '100.75.237.36:8001' }
} as const;

// ─────────────────────────────────────────────────────────────────────────────
// PERFORMANCE THRESHOLDS (from spec)
// ─────────────────────────────────────────────────────────────────────────────

export interface PerformanceThreshold {
  target: number;
  warning: number;
  critical: number;
}

export const PERFORMANCE_THRESHOLDS: Record<string, PerformanceThreshold> = {
  'scc:transcription': { target: 500, warning: 500, critical: 1500 },
  'athena:plaud-fetch': { target: 100, warning: 100, critical: 500 },
  'athena:plaud-export': { target: 100, warning: 100, critical: 500 },
  'plaud:upload': { target: 2000, warning: 2000, critical: 5000 },
  'scc:nlp-extract': { target: 300, warning: 500, critical: 1000 },
  'scc:save-procedure': { target: 200, warning: 400, critical: 800 }
};

// ─────────────────────────────────────────────────────────────────────────────
// PERSONA CONFIGURATION
// ─────────────────────────────────────────────────────────────────────────────

export interface PersonaConfig {
  mode: PersonaMode;
  verbosity: VerbosityMode;
  audioEnabled: boolean;
  audioCriticalOnly: boolean;
  autoActivate: boolean;
  thresholdMultiplier: number; // IT Admin uses 0.8x for earlier warnings
}

export const PERSONA_DEFAULTS: Record<PersonaMode, PersonaConfig> = {
  surgeon: {
    mode: 'surgeon',
    verbosity: 'concise',
    audioEnabled: false,
    audioCriticalOnly: true,
    autoActivate: true,
    thresholdMultiplier: 1.0
  },
  clinical: {
    mode: 'clinical',
    verbosity: 'standard',
    audioEnabled: true,
    audioCriticalOnly: false,
    autoActivate: false,
    thresholdMultiplier: 1.0
  },
  admin: {
    mode: 'admin',
    verbosity: 'verbose',
    audioEnabled: true,
    audioCriticalOnly: false,
    autoActivate: false,
    thresholdMultiplier: 0.8
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// AI ANALYSIS RESULTS
// ─────────────────────────────────────────────────────────────────────────────

export interface IntegrityAuditResult {
  integrityScore: number;
  summary: string;
  anomalies: string[];
  recommendation: string;
  fhirCompliance: number;
  crossSystemCorrelation: number;
  dataQuality: number;
  timestamp: number;
}

export interface AISuggestion {
  title: string;
  description: string;
  codeSnippet?: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  relayed?: boolean;
  system?: MedicalSystem;
}

// ─────────────────────────────────────────────────────────────────────────────
// ESCALATION MATRIX (from spec)
// ─────────────────────────────────────────────────────────────────────────────

export interface EscalationRule {
  level: AlertLevel;
  channels: ('badge' | 'toast' | 'audio' | 'slack' | 'pagerduty' | 'sms')[];
  trigger: string;
  autoAcknowledgeTimeout?: number;
}

export const ESCALATION_MATRIX: EscalationRule[] = [
  { level: 0, channels: ['badge', 'toast'], trigger: 'Info/Success' },
  { level: 1, channels: ['badge', 'toast', 'audio'], trigger: 'Warning' },
  { level: 2, channels: ['badge', 'toast', 'audio', 'slack'], trigger: '3+ warnings OR error' },
  { level: 3, channels: ['badge', 'toast', 'audio', 'slack', 'pagerduty'], trigger: 'Error unack\'d 5min OR critical' },
  { level: 4, channels: ['badge', 'toast', 'audio', 'slack', 'pagerduty', 'sms'], trigger: 'Critical unack\'d 10min' }
];
