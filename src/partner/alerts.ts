// ═══════════════════════════════════════════════════════════════════════════════
// ALERT MANAGEMENT SYSTEM - Multi-Level Alerting with Escalation
// ═══════════════════════════════════════════════════════════════════════════════

import {
  Alert,
  AlertLevel,
  Severity,
  MedicalSystem,
  Toast,
  PersonaConfig,
  ESCALATION_MATRIX
} from '../shared/types';
import { DetectedPattern } from './patterns';

// ─────────────────────────────────────────────────────────────────────────────
// Alert Store
// ─────────────────────────────────────────────────────────────────────────────

interface AlertStore {
  alerts: Map<string, Alert>;
  activeAlerts: Alert[];
  acknowledgedAlerts: Alert[];
  escalationTimers: Map<string, NodeJS.Timeout>;
  toastQueue: Toast[];
}

const store: AlertStore = {
  alerts: new Map(),
  activeAlerts: [],
  acknowledgedAlerts: [],
  escalationTimers: new Map(),
  toastQueue: []
};

// Listeners for real-time updates
type AlertListener = (alert: Alert) => void;
type ToastListener = (toast: Toast) => void;

const alertListeners: Set<AlertListener> = new Set();
const toastListeners: Set<ToastListener> = new Set();

// ─────────────────────────────────────────────────────────────────────────────
// Alert Creation
// ─────────────────────────────────────────────────────────────────────────────

export function createAlert(
  pattern: DetectedPattern,
  config: PersonaConfig
): Alert {
  const level = determineAlertLevel(pattern.severity, config);
  
  const alert: Alert = {
    id: `alert-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    timestamp: Date.now(),
    type: pattern.type,
    severity: pattern.severity,
    level,
    system: pattern.system,
    title: getAlertTitle(pattern),
    message: formatMessage(pattern, config.verbosity === 'standard' ? 'standard' : config.verbosity),
    messageVerbose: formatMessage(pattern, 'verbose'),
    messageConcise: formatMessage(pattern, 'concise'),
    acknowledged: false,
    relatedCorrelationId: pattern.affectedEvents?.[0],
    actionRequired: pattern.severity === 'CRITICAL' || pattern.severity === 'ERROR',
    remediation: pattern.remediation
  };

  store.alerts.set(alert.id, alert);
  store.activeAlerts.unshift(alert);

  // Notify listeners
  alertListeners.forEach(listener => listener(alert));

  // Set up escalation timer
  setupEscalation(alert, config);

  // Create toast notification
  createToastFromAlert(alert, config);

  return alert;
}

function determineAlertLevel(severity: Severity, config: PersonaConfig): AlertLevel {
  const baseLevel = {
    'INFO': 0 as AlertLevel,
    'WARNING': 1 as AlertLevel,
    'ERROR': 2 as AlertLevel,
    'CRITICAL': 3 as AlertLevel
  }[severity];

  // IT Admin mode uses tighter thresholds
  if (config.mode === 'admin' && baseLevel < 3) {
    return Math.min(baseLevel + 1, 4) as AlertLevel;
  }

  return baseLevel;
}

function getAlertTitle(pattern: DetectedPattern): string {
  const titles: Record<string, string> = {
    'latency_spike': 'Performance Degradation',
    'error_burst': 'Error Surge Detected',
    'retry_loop': 'Retry Loop Active',
    'stage_order_violation': 'Workflow Sequence Error',
    'incomplete_workflow': 'Workflow Stalled',
    'data_drift': 'Data Consistency Issue',
    'cascade_failure': 'CASCADE FAILURE',
    'session_timeout_risk': 'Session Expiring',
    'confidence_degradation': 'Quality Degradation'
  };
  return titles[pattern.type] || 'System Alert';
}

// ─────────────────────────────────────────────────────────────────────────────
// Message Formatting (per verbosity mode)
// ─────────────────────────────────────────────────────────────────────────────

type VerbosityLevel = 'concise' | 'standard' | 'verbose';

function formatMessage(pattern: DetectedPattern, verbosity: VerbosityLevel): string {
  switch (verbosity) {
    case 'concise':
      // Surgeon mode: Maximum brevity
      return formatConcise(pattern);
    case 'verbose':
      // IT Admin mode: Full technical detail
      return formatVerbose(pattern);
    default:
      // Clinical staff mode: Balanced
      return formatStandard(pattern);
  }
}

function formatConcise(pattern: DetectedPattern): string {
  const evidence = pattern.evidence || [];
  switch (pattern.type) {
    case 'latency_spike':
      const latency = evidence.find(e => e.startsWith('Current'))?.split(': ')[1];
      return `Slow: ${latency}`;
    case 'error_burst':
      return evidence[0] || 'Errors detected';
    case 'cascade_failure':
      return 'MULTI-SYSTEM FAILURE';
    case 'session_timeout_risk':
      return 'Session expiring';
    case 'confidence_degradation':
      return 'Low quality';
    default:
      return pattern.description.split(':')[0];
  }
}

function formatStandard(pattern: DetectedPattern): string {
  let message = pattern.description;
  
  if (pattern.remediation) {
    message += `\n${pattern.remediation}`;
  }
  
  return message;
}

function formatVerbose(pattern: DetectedPattern): string {
  let message = `${pattern.system || 'SYSTEM'}:${pattern.type}\n`;
  message += `${pattern.description}\n`;
  message += `\nEvidence:\n`;
  (pattern.evidence || []).forEach(e => {
    message += `  • ${e}\n`;
  });
  
  if (pattern.remediation) {
    message += `\nRemediation: ${pattern.remediation}`;
  }
  
  message += `\nDetected: ${new Date(pattern.detectedAt).toISOString()}`;
  
  return message;
}

// ─────────────────────────────────────────────────────────────────────────────
// Toast Notifications
// ─────────────────────────────────────────────────────────────────────────────

function createToastFromAlert(alert: Alert, config: PersonaConfig): void {
  // Determine toast properties based on severity and persona
  const toast: Toast = {
    id: `toast-${alert.id}`,
    message: config.verbosity === 'concise' ? alert.messageConcise! : alert.message,
    severity: alert.severity,
    system: alert.system,
    soundEnabled: shouldPlaySound(alert.severity, config)
  };

  // Set duration and position based on severity
  switch (alert.severity) {
    case 'CRITICAL':
      toast.persistent = true;
      toast.position = 'top-center';
      break;
    case 'ERROR':
      toast.persistent = true;
      toast.position = 'top-center';
      break;
    case 'WARNING':
      toast.duration = 8000;
      toast.position = 'top-right';
      break;
    default:
      toast.duration = 3000;
      toast.position = 'bottom-right';
  }

  store.toastQueue.push(toast);
  toastListeners.forEach(listener => listener(toast));
}

function shouldPlaySound(severity: Severity, config: PersonaConfig): boolean {
  if (!config.audioEnabled) return false;
  if (config.audioCriticalOnly && severity !== 'CRITICAL') return false;
  return severity === 'WARNING' || severity === 'ERROR' || severity === 'CRITICAL';
}

// ─────────────────────────────────────────────────────────────────────────────
// Escalation System
// ─────────────────────────────────────────────────────────────────────────────

function setupEscalation(alert: Alert, config: PersonaConfig): void {
  if (alert.severity === 'INFO') return; // No escalation for info

  // Level 2 -> Level 3 escalation after 5 minutes unacknowledged
  if (alert.level >= 2) {
    const timer = setTimeout(() => {
      escalateAlert(alert.id, 3);
    }, 5 * 60 * 1000);
    
    store.escalationTimers.set(alert.id, timer);
  }

  // Level 3 -> Level 4 escalation after 10 minutes unacknowledged
  if (alert.level >= 3) {
    setTimeout(() => {
      if (!alert.acknowledged) {
        escalateAlert(alert.id, 4);
      }
    }, 10 * 60 * 1000);
  }
}

export function escalateAlert(alertId: string, newLevel: AlertLevel): void {
  const alert = store.alerts.get(alertId);
  if (!alert || alert.acknowledged) return;

  alert.level = newLevel;
  alert.escalatedAt = Date.now();

  // Trigger external integrations based on escalation level
  const rule = ESCALATION_MATRIX.find(r => r.level === newLevel);
  if (rule) {
    if (rule.channels.includes('slack')) {
      sendSlackNotification(alert);
    }
    if (rule.channels.includes('pagerduty')) {
      sendPagerDutyAlert(alert);
    }
    if (rule.channels.includes('sms')) {
      sendSMSAlert(alert);
    }
  }

  alertListeners.forEach(listener => listener(alert));
}

// ─────────────────────────────────────────────────────────────────────────────
// Alert Actions
// ─────────────────────────────────────────────────────────────────────────────

export function acknowledgeAlert(alertId: string): Alert | null {
  const alert = store.alerts.get(alertId);
  if (!alert) return null;

  alert.acknowledged = true;
  alert.acknowledgedAt = Date.now();

  // Clear escalation timer
  const timer = store.escalationTimers.get(alertId);
  if (timer) {
    clearTimeout(timer);
    store.escalationTimers.delete(alertId);
  }

  // Move to acknowledged list
  store.activeAlerts = store.activeAlerts.filter(a => a.id !== alertId);
  store.acknowledgedAlerts.unshift(alert);

  return alert;
}

export function dismissAlert(alertId: string): void {
  store.alerts.delete(alertId);
  store.activeAlerts = store.activeAlerts.filter(a => a.id !== alertId);
  store.acknowledgedAlerts = store.acknowledgedAlerts.filter(a => a.id !== alertId);
  
  const timer = store.escalationTimers.get(alertId);
  if (timer) {
    clearTimeout(timer);
    store.escalationTimers.delete(alertId);
  }
}

export function dismissToast(toastId: string): void {
  store.toastQueue = store.toastQueue.filter(t => t.id !== toastId);
}

// ─────────────────────────────────────────────────────────────────────────────
// External Integrations (Stubs)
// ─────────────────────────────────────────────────────────────────────────────

async function sendSlackNotification(alert: Alert): Promise<void> {
  console.log(`[ESCALATION] Slack notification for alert ${alert.id}`);
  // Implementation would use Slack webhook
}

async function sendPagerDutyAlert(alert: Alert): Promise<void> {
  console.log(`[ESCALATION] PagerDuty alert for ${alert.id}`);
  // Implementation would use PagerDuty API
}

async function sendSMSAlert(alert: Alert): Promise<void> {
  console.log(`[ESCALATION] SMS alert for ${alert.id}`);
  // Implementation would use Twilio or similar
}

// ─────────────────────────────────────────────────────────────────────────────
// Query Functions
// ─────────────────────────────────────────────────────────────────────────────

export function getActiveAlerts(): Alert[] {
  return store.activeAlerts;
}

export function getCriticalAlerts(): Alert[] {
  return store.activeAlerts.filter(a => a.severity === 'CRITICAL' && !a.acknowledged);
}

export function getAlertsBySystem(system: MedicalSystem): Alert[] {
  return store.activeAlerts.filter(a => a.system === system);
}

export function getAlertsSummary(): {
  total: number;
  critical: number;
  error: number;
  warning: number;
  unacknowledged: number;
} {
  return {
    total: store.activeAlerts.length,
    critical: store.activeAlerts.filter(a => a.severity === 'CRITICAL').length,
    error: store.activeAlerts.filter(a => a.severity === 'ERROR').length,
    warning: store.activeAlerts.filter(a => a.severity === 'WARNING').length,
    unacknowledged: store.activeAlerts.filter(a => !a.acknowledged).length
  };
}

export function getToastQueue(): Toast[] {
  return store.toastQueue;
}

// ─────────────────────────────────────────────────────────────────────────────
// Listeners
// ─────────────────────────────────────────────────────────────────────────────

export function onAlert(listener: AlertListener): () => void {
  alertListeners.add(listener);
  return () => alertListeners.delete(listener);
}

export function onToast(listener: ToastListener): () => void {
  toastListeners.add(listener);
  return () => toastListeners.delete(listener);
}

// ─────────────────────────────────────────────────────────────────────────────
// Cleanup
// ─────────────────────────────────────────────────────────────────────────────

export function clearAlerts(): void {
  store.escalationTimers.forEach(timer => clearTimeout(timer));
  store.alerts.clear();
  store.activeAlerts = [];
  store.acknowledgedAlerts = [];
  store.escalationTimers.clear();
  store.toastQueue = [];
}
