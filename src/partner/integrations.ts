// ═══════════════════════════════════════════════════════════════════════════════
// PARTNER INTEGRATIONS - External Alerting Services
// Slack, PagerDuty, SMS, and Webhook integrations
// ═══════════════════════════════════════════════════════════════════════════════

import { Alert, Severity, MedicalSystem, Prediction, PatientJourney } from '../shared/types';

// ─────────────────────────────────────────────────────────────────────────────
// Configuration Types
// ─────────────────────────────────────────────────────────────────────────────

export interface SlackConfig {
  webhookUrl: string;
  channel?: string;
  username?: string;
  iconEmoji?: string;
  enabled: boolean;
}

export interface PagerDutyConfig {
  integrationKey: string;
  serviceId?: string;
  enabled: boolean;
}

export interface TwilioConfig {
  accountSid: string;
  authToken: string;
  fromNumber: string;
  toNumbers: string[];
  enabled: boolean;
}

export interface WebhookConfig {
  url: string;
  headers?: Record<string, string>;
  method?: 'POST' | 'PUT';
  enabled: boolean;
}

export interface IntegrationConfigs {
  slack: SlackConfig;
  pagerDuty: PagerDutyConfig;
  twilio: TwilioConfig;
  customWebhooks: WebhookConfig[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Default Configurations (loaded from environment/settings)
// ─────────────────────────────────────────────────────────────────────────────

let configs: IntegrationConfigs = {
  slack: {
    webhookUrl: '',
    channel: '#scc-alerts',
    username: 'SCC Sentinel',
    iconEmoji: ':stethoscope:',
    enabled: false
  },
  pagerDuty: {
    integrationKey: '',
    enabled: false
  },
  twilio: {
    accountSid: '',
    authToken: '',
    fromNumber: '',
    toNumbers: [],
    enabled: false
  },
  customWebhooks: []
};

// Load configs from storage
export function loadConfigs(newConfigs: Partial<IntegrationConfigs>): void {
  configs = { ...configs, ...newConfigs };
}

// ─────────────────────────────────────────────────────────────────────────────
// Slack Integration
// ─────────────────────────────────────────────────────────────────────────────

interface SlackMessage {
  channel?: string;
  username?: string;
  icon_emoji?: string;
  text: string;
  attachments?: SlackAttachment[];
  blocks?: SlackBlock[];
}

interface SlackAttachment {
  color: string;
  title: string;
  text: string;
  fields?: { title: string; value: string; short?: boolean }[];
  footer?: string;
  ts?: number;
}

interface SlackBlock {
  type: string;
  text?: { type: string; text: string; emoji?: boolean };
  elements?: any[];
  accessory?: any;
}

function getSeverityColor(severity: Severity): string {
  switch (severity) {
    case 'CRITICAL': return '#dc2626'; // rose-600
    case 'ERROR': return '#ea580c';    // orange-600
    case 'WARNING': return '#f59e0b';  // amber-500
    default: return '#10b981';          // emerald-500
  }
}

function getSeverityEmoji(severity: Severity): string {
  switch (severity) {
    case 'CRITICAL': return '🚨';
    case 'ERROR': return '❌';
    case 'WARNING': return '⚠️';
    default: return '✅';
  }
}

export async function sendSlackNotification(alert: Alert): Promise<boolean> {
  if (!configs.slack.enabled || !configs.slack.webhookUrl) {
    console.log('[Integrations] Slack not configured, skipping notification');
    return false;
  }

  const message: SlackMessage = {
    channel: configs.slack.channel,
    username: configs.slack.username,
    icon_emoji: configs.slack.iconEmoji,
    text: `${getSeverityEmoji(alert.severity)} *${alert.title}*`,
    attachments: [{
      color: getSeverityColor(alert.severity),
      title: alert.title,
      text: alert.messageVerbose || alert.message,
      fields: [
        { title: 'Severity', value: alert.severity, short: true },
        { title: 'System', value: alert.system, short: true },
        { title: 'Alert Level', value: String(alert.level), short: true },
        { title: 'Time', value: new Date(alert.timestamp).toISOString(), short: true }
      ],
      footer: 'SCC Sentinel',
      ts: Math.floor(alert.timestamp / 1000)
    }]
  };

  if (alert.remediation) {
    message.attachments![0].fields!.push({
      title: 'Recommended Action',
      value: alert.remediation,
      short: false
    });
  }

  try {
    const response = await fetch(configs.slack.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(message)
    });

    if (!response.ok) {
      console.error('[Integrations] Slack error:', response.status, await response.text());
      return false;
    }

    console.log('[Integrations] Slack notification sent:', alert.id);
    return true;
  } catch (error) {
    console.error('[Integrations] Slack send failed:', error);
    return false;
  }
}

// Rich Slack message for journey updates
export async function sendSlackJourneyUpdate(journey: PatientJourney): Promise<boolean> {
  if (!configs.slack.enabled || !configs.slack.webhookUrl) return false;

  const completedStages = journey.stages.filter(s => s.status === 'complete').length;
  const errorStages = journey.stages.filter(s => s.status === 'error');
  
  const blocks: SlackBlock[] = [
    {
      type: 'header',
      text: { type: 'plain_text', text: `🏥 Patient Journey Update: ${journey.mrn}`, emoji: true }
    },
    {
      type: 'section',
      text: { 
        type: 'mrkdwn', 
        text: `*Status:* ${journey.status.toUpperCase()}\n*Progress:* ${completedStages}/${journey.stages.length} stages\n*Risk Score:* ${journey.riskScore}%`
      }
    }
  ];

  if (errorStages.length > 0) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*❌ Failed Stages:*\n${errorStages.map(s => `• ${s.stageName}: ${s.error || 'Unknown error'}`).join('\n')}`
      }
    });
  }

  const message: SlackMessage = {
    channel: configs.slack.channel,
    username: configs.slack.username,
    icon_emoji: configs.slack.iconEmoji,
    text: `Journey update for MRN ${journey.mrn}`,
    blocks
  };

  try {
    const response = await fetch(configs.slack.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(message)
    });
    return response.ok;
  } catch (error) {
    console.error('[Integrations] Slack journey update failed:', error);
    return false;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// PagerDuty Integration
// ─────────────────────────────────────────────────────────────────────────────

interface PagerDutyEvent {
  routing_key: string;
  event_action: 'trigger' | 'acknowledge' | 'resolve';
  dedup_key?: string;
  payload?: {
    summary: string;
    source: string;
    severity: 'critical' | 'error' | 'warning' | 'info';
    timestamp?: string;
    component?: string;
    group?: string;
    class?: string;
    custom_details?: Record<string, any>;
  };
  links?: { href: string; text: string }[];
  images?: { src: string; href?: string; alt?: string }[];
}

function mapToPagerDutySeverity(severity: Severity): 'critical' | 'error' | 'warning' | 'info' {
  switch (severity) {
    case 'CRITICAL': return 'critical';
    case 'ERROR': return 'error';
    case 'WARNING': return 'warning';
    default: return 'info';
  }
}

export async function sendPagerDutyAlert(alert: Alert): Promise<boolean> {
  if (!configs.pagerDuty.enabled || !configs.pagerDuty.integrationKey) {
    console.log('[Integrations] PagerDuty not configured, skipping');
    return false;
  }

  const event: PagerDutyEvent = {
    routing_key: configs.pagerDuty.integrationKey,
    event_action: 'trigger',
    dedup_key: alert.id,
    payload: {
      summary: `[SCC Sentinel] ${alert.title}: ${alert.messageConcise || alert.message}`,
      source: 'scc-sentinel',
      severity: mapToPagerDutySeverity(alert.severity),
      timestamp: new Date(alert.timestamp).toISOString(),
      component: alert.system,
      group: 'medical-systems',
      class: alert.type,
      custom_details: {
        alert_id: alert.id,
        system: alert.system,
        level: alert.level,
        message_full: alert.messageVerbose,
        remediation: alert.remediation,
        correlation_id: alert.correlationId
      }
    }
  };

  try {
    const response = await fetch('https://events.pagerduty.com/v2/enqueue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event)
    });

    if (!response.ok) {
      console.error('[Integrations] PagerDuty error:', response.status, await response.text());
      return false;
    }

    const result = await response.json();
    console.log('[Integrations] PagerDuty incident created:', result.dedup_key);
    return true;
  } catch (error) {
    console.error('[Integrations] PagerDuty send failed:', error);
    return false;
  }
}

export async function acknowledgePagerDutyAlert(alertId: string): Promise<boolean> {
  if (!configs.pagerDuty.enabled || !configs.pagerDuty.integrationKey) return false;

  const event: PagerDutyEvent = {
    routing_key: configs.pagerDuty.integrationKey,
    event_action: 'acknowledge',
    dedup_key: alertId
  };

  try {
    const response = await fetch('https://events.pagerduty.com/v2/enqueue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event)
    });
    return response.ok;
  } catch (error) {
    console.error('[Integrations] PagerDuty acknowledge failed:', error);
    return false;
  }
}

export async function resolvePagerDutyAlert(alertId: string): Promise<boolean> {
  if (!configs.pagerDuty.enabled || !configs.pagerDuty.integrationKey) return false;

  const event: PagerDutyEvent = {
    routing_key: configs.pagerDuty.integrationKey,
    event_action: 'resolve',
    dedup_key: alertId
  };

  try {
    const response = await fetch('https://events.pagerduty.com/v2/enqueue', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(event)
    });
    return response.ok;
  } catch (error) {
    console.error('[Integrations] PagerDuty resolve failed:', error);
    return false;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// SMS Integration (via Twilio)
// ─────────────────────────────────────────────────────────────────────────────

export async function sendSMSAlert(alert: Alert): Promise<boolean> {
  if (!configs.twilio.enabled || !configs.twilio.accountSid) {
    console.log('[Integrations] Twilio not configured, skipping SMS');
    return false;
  }

  const message = `[SCC ${alert.severity}] ${alert.title}: ${alert.messageConcise || alert.message}`;

  const auth = btoa(`${configs.twilio.accountSid}:${configs.twilio.authToken}`);
  const url = `https://api.twilio.com/2010-04-01/Accounts/${configs.twilio.accountSid}/Messages.json`;

  const results = await Promise.all(
    configs.twilio.toNumbers.map(async (toNumber) => {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Authorization': `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: new URLSearchParams({
            To: toNumber,
            From: configs.twilio.fromNumber,
            Body: message
          })
        });

        if (!response.ok) {
          console.error('[Integrations] Twilio error:', response.status);
          return false;
        }

        console.log('[Integrations] SMS sent to:', toNumber);
        return true;
      } catch (error) {
        console.error('[Integrations] Twilio send failed:', error);
        return false;
      }
    })
  );

  return results.some(r => r);
}

// ─────────────────────────────────────────────────────────────────────────────
// Custom Webhook Integration
// ─────────────────────────────────────────────────────────────────────────────

export async function sendWebhookNotification(
  alert: Alert | Prediction | PatientJourney,
  type: 'alert' | 'prediction' | 'journey'
): Promise<boolean[]> {
  const enabledWebhooks = configs.customWebhooks.filter(w => w.enabled);
  
  if (enabledWebhooks.length === 0) return [];

  const payload = {
    type,
    timestamp: Date.now(),
    source: 'scc-sentinel',
    data: alert
  };

  const results = await Promise.all(
    enabledWebhooks.map(async (webhook) => {
      try {
        const response = await fetch(webhook.url, {
          method: webhook.method || 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...webhook.headers
          },
          body: JSON.stringify(payload)
        });
        return response.ok;
      } catch (error) {
        console.error('[Integrations] Webhook failed:', webhook.url, error);
        return false;
      }
    })
  );

  return results;
}

// ─────────────────────────────────────────────────────────────────────────────
// Escalation Handler
// ─────────────────────────────────────────────────────────────────────────────

export interface EscalationResult {
  slack: boolean;
  pagerDuty: boolean;
  sms: boolean;
  webhooks: boolean[];
}

export async function escalateAlert(alert: Alert): Promise<EscalationResult> {
  const result: EscalationResult = {
    slack: false,
    pagerDuty: false,
    sms: false,
    webhooks: []
  };

  // Level 2+: Slack notification
  if (alert.level >= 2) {
    result.slack = await sendSlackNotification(alert);
  }

  // Level 3+: PagerDuty alert
  if (alert.level >= 3) {
    result.pagerDuty = await sendPagerDutyAlert(alert);
  }

  // Level 4: SMS/Phone
  if (alert.level >= 4) {
    result.sms = await sendSMSAlert(alert);
  }

  // Always send to configured webhooks for ERROR+ severity
  if (alert.severity === 'ERROR' || alert.severity === 'CRITICAL') {
    result.webhooks = await sendWebhookNotification(alert, 'alert');
  }

  return result;
}

// ─────────────────────────────────────────────────────────────────────────────
// Integration Status Check
// ─────────────────────────────────────────────────────────────────────────────

export interface IntegrationStatus {
  slack: { enabled: boolean; configured: boolean };
  pagerDuty: { enabled: boolean; configured: boolean };
  twilio: { enabled: boolean; configured: boolean };
  webhooks: { count: number; enabled: number };
}

export function getIntegrationStatus(): IntegrationStatus {
  return {
    slack: {
      enabled: configs.slack.enabled,
      configured: !!configs.slack.webhookUrl
    },
    pagerDuty: {
      enabled: configs.pagerDuty.enabled,
      configured: !!configs.pagerDuty.integrationKey
    },
    twilio: {
      enabled: configs.twilio.enabled,
      configured: !!configs.twilio.accountSid && !!configs.twilio.authToken
    },
    webhooks: {
      count: configs.customWebhooks.length,
      enabled: configs.customWebhooks.filter(w => w.enabled).length
    }
  };
}

// Test integrations
export async function testIntegrations(): Promise<Record<string, boolean>> {
  const testAlert: Alert = {
    id: 'test-' + Date.now(),
    type: 'test',
    title: 'Integration Test',
    message: 'This is a test alert from SCC Sentinel',
    messageConcise: 'Test alert',
    messageVerbose: 'This is a test alert to verify integration connectivity.',
    severity: 'INFO',
    level: 2,
    system: MedicalSystem.SCC,
    timestamp: Date.now(),
    acknowledged: false,
    remediation: 'No action needed - this is a test.'
  };

  const results: Record<string, boolean> = {};

  if (configs.slack.enabled) {
    results.slack = await sendSlackNotification(testAlert);
  }

  // Note: Don't test PagerDuty or SMS to avoid real incidents/costs
  results.pagerDuty = configs.pagerDuty.enabled && !!configs.pagerDuty.integrationKey;
  results.twilio = configs.twilio.enabled && !!configs.twilio.accountSid;

  return results;
}
