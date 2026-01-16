/**
 * Perfect Browser Partner - Background Service Worker
 * 
 * Handles:
 * - Real-time event capture from content scripts
 * - WebSocket connection to observer server
 * - Cross-tab message routing
 * - Alert management and escalation
 * - Session tracking
 * - External service health monitoring
 */

// ============================================================================
// Configuration
// ============================================================================

const CONFIG = {
  // Observer server endpoints
  observerServer: {
    ws: 'ws://localhost:3000/partner',
    http: 'http://localhost:3000/api',
    healthCheck: 'http://localhost:3000/health'
  },
  
  // External services to monitor
  externalServices: {
    dragonAI: 'http://100.101.184.20:5005/health',
    ultraLinq: 'https://app.ultralinq.net/api/health',
    plaudBackend: 'http://100.75.237.36:8001/health'
  },
  
  // Health check intervals (ms)
  intervals: {
    observerHealth: 30000,     // 30 seconds
    externalHealth: 60000,     // 60 seconds
    sessionRefresh: 300000,    // 5 minutes
    alertEscalation: 60000     // 1 minute check
  },
  
  // Session timeout warnings
  sessionTimeouts: {
    ultraLinq: 30 * 60 * 1000,   // 30 minutes
    athena: 15 * 60 * 1000       // 15 minutes
  },
  
  // Storage keys
  storageKeys: {
    personaMode: 'partner_persona_mode',
    verbosity: 'partner_verbosity',
    alerts: 'partner_active_alerts',
    sessions: 'partner_sessions',
    preferences: 'partner_preferences'
  }
};

// ============================================================================
// State Management
// ============================================================================

/** @type {WebSocket | null} */
let wsConnection = null;

/** @type {Map<string, any>} */
const activeSessions = new Map();

/** @type {Map<string, any>} */
const activeAlerts = new Map();

/** @type {Map<string, number>} */
const healthStatus = new Map();

/** @type {'surgeon' | 'clinical' | 'admin'} */
let currentPersonaMode = 'clinical';

/** @type {'concise' | 'standard' | 'verbose'} */
let currentVerbosity = 'standard';

/** @type {boolean} */
let isInitialized = false;

// ============================================================================
// Initialization
// ============================================================================

// Initialize on service worker startup
self.addEventListener('activate', async () => {
  console.log('[Partner] Service worker activated');
  await initialize();
});

async function initialize() {
  if (isInitialized) return;
  
  try {
    // Load stored preferences
    await loadPreferences();
    
    // Connect to observer server
    await connectWebSocket();
    
    // Set up health check alarms
    setupAlarms();
    
    // Check external services
    await checkExternalServices();
    
    isInitialized = true;
    console.log('[Partner] Initialization complete');
    
    // Notify all tabs
    broadcastMessage({ type: 'PARTNER_READY', personaMode: currentPersonaMode, verbosity: currentVerbosity });
    
  } catch (error) {
    console.error('[Partner] Initialization failed:', error);
    // Retry after delay
    setTimeout(initialize, 5000);
  }
}

async function loadPreferences() {
  const result = await chrome.storage.local.get([
    CONFIG.storageKeys.personaMode,
    CONFIG.storageKeys.verbosity,
    CONFIG.storageKeys.preferences
  ]);
  
  currentPersonaMode = result[CONFIG.storageKeys.personaMode] || 'clinical';
  currentVerbosity = result[CONFIG.storageKeys.verbosity] || 'standard';
  
  console.log('[Partner] Loaded preferences:', { personaMode: currentPersonaMode, verbosity: currentVerbosity });
}

// ============================================================================
// WebSocket Connection
// ============================================================================

async function connectWebSocket() {
  if (wsConnection?.readyState === WebSocket.OPEN) {
    return;
  }
  
  return new Promise((resolve, reject) => {
    console.log('[Partner] Connecting to observer server...');
    
    wsConnection = new WebSocket(CONFIG.observerServer.ws);
    
    wsConnection.onopen = () => {
      console.log('[Partner] WebSocket connected');
      healthStatus.set('observer', Date.now());
      
      // Subscribe to events
      wsConnection.send(JSON.stringify({
        type: 'subscribe',
        channels: ['events', 'alerts', 'predictions', 'journeys']
      }));
      
      resolve();
    };
    
    wsConnection.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        handleServerMessage(data);
      } catch (error) {
        console.error('[Partner] Failed to parse server message:', error);
      }
    };
    
    wsConnection.onerror = (error) => {
      console.error('[Partner] WebSocket error:', error);
      healthStatus.delete('observer');
    };
    
    wsConnection.onclose = (event) => {
      console.log('[Partner] WebSocket closed:', event.code, event.reason);
      healthStatus.delete('observer');
      wsConnection = null;
      
      // Reconnect after delay
      setTimeout(connectWebSocket, 3000);
    };
    
    // Timeout
    setTimeout(() => {
      if (wsConnection?.readyState !== WebSocket.OPEN) {
        reject(new Error('WebSocket connection timeout'));
      }
    }, 10000);
  });
}

function handleServerMessage(data) {
  switch (data.type) {
    case 'event':
      handleIncomingEvent(data.payload);
      break;
      
    case 'alert':
      handleAlert(data.payload);
      break;
      
    case 'prediction':
      handlePrediction(data.payload);
      break;
      
    case 'journey_update':
      handleJourneyUpdate(data.payload);
      break;
      
    case 'health':
      handleHealthUpdate(data.payload);
      break;
      
    default:
      console.log('[Partner] Unknown message type:', data.type);
  }
}

// ============================================================================
// Message Handlers
// ============================================================================

// Listen for messages from content scripts and popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse).catch(error => {
    console.error('[Partner] Message handler error:', error);
    sendResponse({ error: error.message });
  });
  return true; // Keep channel open for async response
});

async function handleMessage(message, sender) {
  const { type, payload } = message;
  
  switch (type) {
    // Event from content script
    case 'TELEMETRY_EVENT':
      return handleIncomingEvent(payload, sender.tab?.id);
      
    // Mode changes
    case 'SET_PERSONA_MODE':
      return setPersonaMode(payload.mode);
      
    case 'SET_VERBOSITY':
      return setVerbosity(payload.verbosity);
      
    // Alert actions
    case 'ACKNOWLEDGE_ALERT':
      return acknowledgeAlert(payload.alertId);
      
    case 'DISMISS_ALERT':
      return dismissAlert(payload.alertId);
      
    // Session tracking
    case 'SESSION_START':
      return trackSession(payload.system, 'start');
      
    case 'SESSION_END':
      return trackSession(payload.system, 'end');
      
    case 'SESSION_ACTIVITY':
      return trackSession(payload.system, 'activity');
      
    // Query state
    case 'GET_STATE':
      return getState();
      
    case 'GET_ALERTS':
      return Array.from(activeAlerts.values());
      
    case 'GET_HEALTH':
      return Object.fromEntries(healthStatus);
      
    // Procedure actions
    case 'PROCEDURE_START':
      return handleProcedureStart(payload);
      
    case 'PROCEDURE_END':
      return handleProcedureEnd(payload);
      
    default:
      console.log('[Partner] Unknown message type:', type);
      return { error: 'Unknown message type' };
  }
}

// ============================================================================
// Event Processing
// ============================================================================

function handleIncomingEvent(event, tabId) {
  // Validate event
  if (!event || !event.system || !event.stage) {
    console.warn('[Partner] Invalid event:', event);
    return { success: false, error: 'Invalid event' };
  }

  // Log event if in Admin mode
  if (currentPersonaMode === 'admin') {
    console.log('[Partner Background] Received event:', event);
  }
  
  // Add metadata
  event.timestamp = event.timestamp || new Date().toISOString();
  event.tabId = tabId;
  
  // Forward to server
  if (wsConnection?.readyState === WebSocket.OPEN) {
    wsConnection.send(JSON.stringify({
      type: 'event',
      payload: event
    }));
  }
  
  // Broadcast to UI
  broadcastMessage({
    type: 'EVENT',
    payload: event
  });
  
  // Update session activity
  if (event.system) {
    trackSession(event.system, 'activity');
  }
  
  return { success: true };
}

// ============================================================================
// Alert Management
// ============================================================================

function handleAlert(alert) {
  const existingAlert = activeAlerts.get(alert.id);
  
  if (existingAlert) {
    // Update existing alert
    activeAlerts.set(alert.id, { ...existingAlert, ...alert });
  } else {
    // New alert
    activeAlerts.set(alert.id, {
      ...alert,
      createdAt: Date.now(),
      acknowledged: false
    });
    
    // Show notification based on severity and persona
    showNotification(alert);
  }
  
  // Broadcast to UI
  broadcastMessage({
    type: 'ALERT',
    payload: alert
  });
  
  // Store for persistence
  saveAlerts();
}

function acknowledgeAlert(alertId) {
  const alert = activeAlerts.get(alertId);
  if (alert) {
    alert.acknowledged = true;
    alert.acknowledgedAt = Date.now();
    activeAlerts.set(alertId, alert);
    
    broadcastMessage({
      type: 'ALERT_ACKNOWLEDGED',
      payload: { alertId }
    });
    
    saveAlerts();
  }
  return { success: true };
}

function dismissAlert(alertId) {
  activeAlerts.delete(alertId);
  
  broadcastMessage({
    type: 'ALERT_DISMISSED',
    payload: { alertId }
  });
  
  saveAlerts();
  return { success: true };
}

async function saveAlerts() {
  await chrome.storage.local.set({
    [CONFIG.storageKeys.alerts]: Array.from(activeAlerts.entries())
  });
}

function showNotification(alert) {
  // Respect surgeon mode - only critical notifications
  if (currentPersonaMode === 'surgeon' && alert.severity !== 'critical') {
    return;
  }
  
  // Clinical mode - warning and above
  if (currentPersonaMode === 'clinical' && 
      !['warning', 'error', 'critical'].includes(alert.severity)) {
    return;
  }
  
  // Create system notification
  chrome.notifications.create(alert.id, {
    type: 'basic',
    iconUrl: getAlertIcon(alert.severity),
    title: getAlertTitle(alert),
    message: getAlertMessage(alert, currentVerbosity),
    priority: alert.severity === 'critical' ? 2 : alert.severity === 'error' ? 1 : 0,
    requireInteraction: alert.severity === 'critical' || alert.severity === 'error'
  });
}

function getAlertIcon(severity) {
  const icons = {
    info: 'icons/alert-info.png',
    warning: 'icons/alert-warning.png',
    error: 'icons/alert-error.png',
    critical: 'icons/alert-critical.png'
  };
  return icons[severity] || icons.info;
}

function getAlertTitle(alert) {
  if (currentVerbosity === 'concise') {
    return alert.stage?.split(':')[1]?.toUpperCase() || 'ALERT';
  }
  return `${alert.severity.toUpperCase()}: ${alert.system || 'System'}`;
}

function getAlertMessage(alert, verbosity) {
  if (verbosity === 'concise') {
    return alert.shortMessage || alert.message?.slice(0, 50) || 'Action required';
  }
  if (verbosity === 'verbose') {
    return `${alert.message}\n\nSystem: ${alert.system}\nStage: ${alert.stage}\nTime: ${new Date(alert.timestamp).toISOString()}`;
  }
  return alert.message || 'Check system status';
}

// ============================================================================
// Prediction Handling
// ============================================================================

function handlePrediction(prediction) {
  broadcastMessage({
    type: 'PREDICTION',
    payload: prediction
  });
  
  // High-probability predictions get notifications
  if (prediction.probability >= 0.8) {
    showNotification({
      id: `pred-${prediction.id}`,
      severity: prediction.probability >= 0.9 ? 'critical' : 'warning',
      message: prediction.message,
      system: prediction.affectedSystems?.[0],
      stage: prediction.type,
      timestamp: Date.now()
    });
  }
}

// ============================================================================
// Journey Tracking
// ============================================================================

function handleJourneyUpdate(journey) {
  broadcastMessage({
    type: 'JOURNEY_UPDATE',
    payload: journey
  });
}

// ============================================================================
// Session Management
// ============================================================================

function trackSession(system, action) {
  const now = Date.now();
  const session = activeSessions.get(system) || { 
    system, 
    startedAt: now, 
    lastActivity: now,
    activityCount: 0 
  };
  
  switch (action) {
    case 'start':
      session.startedAt = now;
      session.lastActivity = now;
      session.activityCount = 0;
      break;
      
    case 'end':
      activeSessions.delete(system);
      broadcastMessage({ type: 'SESSION_ENDED', payload: { system } });
      return { success: true };
      
    case 'activity':
      session.lastActivity = now;
      session.activityCount++;
      break;
  }
  
  activeSessions.set(system, session);
  
  // Check for session expiry warnings
  checkSessionExpiry(system, session);
  
  return { success: true };
}

function checkSessionExpiry(system, session) {
  const timeout = CONFIG.sessionTimeouts[system];
  if (!timeout) return;
  
  const elapsed = Date.now() - session.lastActivity;
  const remaining = timeout - elapsed;
  const warningThreshold = timeout * 0.8; // Warn at 80%
  
  if (elapsed >= warningThreshold && remaining > 0) {
    handleAlert({
      id: `session-expiry-${system}`,
      severity: 'warning',
      system,
      stage: 'session',
      message: `${system} session expires in ${Math.round(remaining / 60000)} minutes`,
      shortMessage: `${Math.round(remaining / 60000)}m left`,
      timestamp: Date.now()
    });
  }
}

// ============================================================================
// Procedure Tracking
// ============================================================================

function handleProcedureStart(payload) {
  // Auto-activate surgeon mode
  if (currentPersonaMode !== 'surgeon') {
    setPersonaMode('surgeon');
  }
  
  broadcastMessage({
    type: 'PROCEDURE_STARTED',
    payload
  });
  
  return { success: true };
}

function handleProcedureEnd(payload) {
  // Deactivate surgeon mode if it was auto-activated
  if (currentPersonaMode === 'surgeon') {
    setPersonaMode('clinical');
  }
  
  broadcastMessage({
    type: 'PROCEDURE_ENDED',
    payload
  });
  
  return { success: true };
}

// ============================================================================
// Persona Mode Management
// ============================================================================

async function setPersonaMode(mode) {
  currentPersonaMode = mode;
  
  // Update verbosity based on mode defaults
  const defaultVerbosity = {
    surgeon: 'concise',
    clinical: 'standard',
    admin: 'verbose'
  };
  currentVerbosity = defaultVerbosity[mode] || 'standard';
  
  // Persist
  await chrome.storage.local.set({
    [CONFIG.storageKeys.personaMode]: mode,
    [CONFIG.storageKeys.verbosity]: currentVerbosity
  });
  
  // Broadcast
  broadcastMessage({
    type: 'PERSONA_CHANGED',
    payload: { mode, verbosity: currentVerbosity }
  });
  
  console.log('[Partner] Persona mode changed:', mode);
  return { success: true, mode, verbosity: currentVerbosity };
}

async function setVerbosity(verbosity) {
  currentVerbosity = verbosity;
  
  await chrome.storage.local.set({
    [CONFIG.storageKeys.verbosity]: verbosity
  });
  
  broadcastMessage({
    type: 'VERBOSITY_CHANGED',
    payload: { verbosity }
  });
  
  return { success: true, verbosity };
}

// ============================================================================
// Health Monitoring
// ============================================================================

function setupAlarms() {
  // Observer health check
  chrome.alarms.create('observer-health', {
    periodInMinutes: CONFIG.intervals.observerHealth / 60000
  });
  
  // External services health check
  chrome.alarms.create('external-health', {
    periodInMinutes: CONFIG.intervals.externalHealth / 60000
  });
  
  // Alert escalation check
  chrome.alarms.create('alert-escalation', {
    periodInMinutes: CONFIG.intervals.alertEscalation / 60000
  });
}

chrome.alarms.onAlarm.addListener((alarm) => {
  switch (alarm.name) {
    case 'observer-health':
      checkObserverHealth();
      break;
    case 'external-health':
      checkExternalServices();
      break;
    case 'alert-escalation':
      checkAlertEscalation();
      break;
  }
});

async function checkObserverHealth() {
  try {
    const response = await fetch(CONFIG.observerServer.healthCheck, {
      method: 'GET',
      signal: AbortSignal.timeout(5000)
    });
    
    if (response.ok) {
      healthStatus.set('observer', Date.now());
    } else {
      throw new Error(`Health check failed: ${response.status}`);
    }
  } catch (error) {
    console.error('[Partner] Observer health check failed:', error);
    healthStatus.delete('observer');
    
    handleAlert({
      id: 'observer-health',
      severity: 'error',
      system: 'observer',
      stage: 'health-check',
      message: 'Observer server is unreachable',
      shortMessage: 'Server down',
      timestamp: Date.now()
    });
    
    // Try to reconnect WebSocket
    connectWebSocket().catch(console.error);
  }
}

async function checkExternalServices() {
  for (const [name, url] of Object.entries(CONFIG.externalServices)) {
    try {
      const response = await fetch(url, {
        method: 'GET',
        signal: AbortSignal.timeout(10000)
      });
      
      if (response.ok) {
        healthStatus.set(name, Date.now());
      } else {
        throw new Error(`Status: ${response.status}`);
      }
    } catch (error) {
      console.error(`[Partner] ${name} health check failed:`, error);
      
      const wasHealthy = healthStatus.has(name);
      healthStatus.delete(name);
      
      // Only alert if it was previously healthy (avoid spam on startup)
      if (wasHealthy) {
        handleAlert({
          id: `external-${name}`,
          severity: 'warning',
          system: name,
          stage: 'health-check',
          message: `${name} service is unreachable`,
          shortMessage: `${name} down`,
          timestamp: Date.now()
        });
      }
    }
  }
  
  broadcastMessage({
    type: 'HEALTH_UPDATE',
    payload: Object.fromEntries(healthStatus)
  });
}

function handleHealthUpdate(payload) {
  for (const [system, status] of Object.entries(payload)) {
    if (status.healthy) {
      healthStatus.set(system, Date.now());
    } else {
      healthStatus.delete(system);
    }
  }
  
  broadcastMessage({
    type: 'HEALTH_UPDATE',
    payload: Object.fromEntries(healthStatus)
  });
}

// ============================================================================
// Alert Escalation
// ============================================================================

function checkAlertEscalation() {
  const now = Date.now();
  
  for (const [id, alert] of activeAlerts.entries()) {
    if (alert.acknowledged) continue;
    
    const age = now - alert.createdAt;
    
    // Level 2 -> 3: 5 minutes unacknowledged
    if (age >= 5 * 60 * 1000 && alert.escalationLevel < 3) {
      escalateAlert(id, 3);
    }
    
    // Level 3 -> 4: 10 minutes unacknowledged
    if (age >= 10 * 60 * 1000 && alert.escalationLevel < 4) {
      escalateAlert(id, 4);
    }
  }
}

function escalateAlert(alertId, newLevel) {
  const alert = activeAlerts.get(alertId);
  if (!alert) return;
  
  alert.escalationLevel = newLevel;
  alert.escalatedAt = Date.now();
  activeAlerts.set(alertId, alert);
  
  console.log(`[Partner] Alert ${alertId} escalated to level ${newLevel}`);
  
  // External notifications based on level
  if (newLevel >= 3) {
    sendSlackNotification(alert);
  }
  
  if (newLevel >= 4) {
    sendPagerDutyAlert(alert);
  }
  
  broadcastMessage({
    type: 'ALERT_ESCALATED',
    payload: { alertId, level: newLevel }
  });
  
  saveAlerts();
}

// ============================================================================
// External Integrations (Stubs)
// ============================================================================

async function sendSlackNotification(alert) {
  // TODO: Implement Slack webhook integration
  console.log('[Partner] Would send Slack notification:', alert.message);
}

async function sendPagerDutyAlert(alert) {
  // TODO: Implement PagerDuty integration
  console.log('[Partner] Would send PagerDuty alert:', alert.message);
}

// ============================================================================
// Utilities
// ============================================================================

function getState() {
  return {
    personaMode: currentPersonaMode,
    verbosity: currentVerbosity,
    alerts: Array.from(activeAlerts.values()),
    sessions: Array.from(activeSessions.values()),
    health: Object.fromEntries(healthStatus),
    wsConnected: wsConnection?.readyState === WebSocket.OPEN
  };
}

async function broadcastMessage(message) {
  // Send to all tabs
  const tabs = await chrome.tabs.query({});
  
  for (const tab of tabs) {
    if (tab.id) {
      chrome.tabs.sendMessage(tab.id, message).catch(() => {
        // Tab might not have content script, ignore
      });
    }
  }
  
  // Send to popup if open
  chrome.runtime.sendMessage(message).catch(() => {
    // Popup might not be open, ignore
  });
}

// ============================================================================
// Keyboard Commands
// ============================================================================

chrome.commands.onCommand.addListener((command) => {
  switch (command) {
    case 'toggle-partner-panel':
      chrome.sidePanel.open({ windowId: chrome.windows.WINDOW_ID_CURRENT });
      break;
      
    case 'toggle-surgeon-mode':
      const newMode = currentPersonaMode === 'surgeon' ? 'clinical' : 'surgeon';
      setPersonaMode(newMode);
      break;
      
    case 'quick-save':
      broadcastMessage({ type: 'QUICK_SAVE' });
      break;
  }
});

// ============================================================================
// Notification Actions
// ============================================================================

chrome.notifications.onClicked.addListener((notificationId) => {
  // Acknowledge alert when notification is clicked
  if (activeAlerts.has(notificationId)) {
    acknowledgeAlert(notificationId);
  }
  
  // Clear notification
  chrome.notifications.clear(notificationId);
});

chrome.notifications.onClosed.addListener((notificationId) => {
  // Dismiss non-critical alerts when notification is closed
  const alert = activeAlerts.get(notificationId);
  if (alert && alert.severity !== 'critical' && alert.severity !== 'error') {
    dismissAlert(notificationId);
  }
});

// ============================================================================
// Startup
// ============================================================================

// Initialize immediately
initialize().catch(console.error);

console.log('[Partner] Background service worker loaded');
