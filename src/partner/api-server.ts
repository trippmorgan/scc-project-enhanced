// ═══════════════════════════════════════════════════════════════════════════════
// PARTNER API SERVER - WebSocket & REST Endpoints
// Real-time event streaming and partner management API
// ═══════════════════════════════════════════════════════════════════════════════

import { 
  DebugEvent, 
  Alert, 
  Prediction, 
  PatientJourney, 
  PersonaMode,
  MedicalSystem,
  SystemHealth
} from '../shared/types';

// ─────────────────────────────────────────────────────────────────────────────
// WebSocket Message Types
// ─────────────────────────────────────────────────────────────────────────────

export type WSMessageType = 
  | 'event'           // New debug event
  | 'alert'           // Alert notification
  | 'alert_ack'       // Alert acknowledged
  | 'alert_dismiss'   // Alert dismissed
  | 'prediction'      // New prediction
  | 'journey_update'  // Journey status change
  | 'health_update'   // System health change
  | 'mode_change'     // Persona mode changed
  | 'heartbeat'       // Connection keepalive
  | 'subscribe'       // Subscribe to topics
  | 'unsubscribe'     // Unsubscribe from topics
  | 'batch_events';   // Batch of events

export interface WSMessage {
  type: WSMessageType;
  timestamp: number;
  payload: any;
  correlationId?: string;
}

export interface WSClient {
  id: string;
  ws: WebSocket;
  subscriptions: Set<string>;
  lastHeartbeat: number;
  persona: PersonaMode;
}

// ─────────────────────────────────────────────────────────────────────────────
// WebSocket Server Manager
// ─────────────────────────────────────────────────────────────────────────────

class PartnerWebSocketServer {
  private clients: Map<string, WSClient> = new Map();
  private heartbeatInterval: ReturnType<typeof setInterval> | null = null;
  private eventBuffer: WSMessage[] = [];
  private bufferFlushInterval: ReturnType<typeof setInterval> | null = null;
  private readonly HEARTBEAT_INTERVAL = 30000; // 30 seconds
  private readonly BUFFER_FLUSH_INTERVAL = 100; // 100ms batch window
  private readonly MAX_BUFFER_SIZE = 50;

  // Start the WebSocket server
  initialize(wss: any): void {
    console.log('[PartnerWS] Initializing WebSocket server');

    wss.on('connection', (ws: WebSocket, request: any) => {
      const clientId = this.generateClientId();
      const client: WSClient = {
        id: clientId,
        ws,
        subscriptions: new Set(['events', 'alerts', 'predictions']), // Default subscriptions
        lastHeartbeat: Date.now(),
        persona: 'clinical'
      };

      this.clients.set(clientId, client);
      console.log(`[PartnerWS] Client connected: ${clientId}`);

      // Send welcome message
      this.sendToClient(client, {
        type: 'heartbeat',
        timestamp: Date.now(),
        payload: { clientId, message: 'Connected to SCC Sentinel Partner' }
      });

      // Handle incoming messages
      ws.onmessage = (event: MessageEvent) => {
        try {
          const message: WSMessage = JSON.parse(event.data);
          this.handleClientMessage(client, message);
        } catch (error) {
          console.error('[PartnerWS] Invalid message:', error);
        }
      };

      ws.onclose = () => {
        this.clients.delete(clientId);
        console.log(`[PartnerWS] Client disconnected: ${clientId}`);
      };

      ws.onerror = (error: Event) => {
        console.error(`[PartnerWS] Client error ${clientId}:`, error);
        this.clients.delete(clientId);
      };
    });

    // Start heartbeat and buffer flush
    this.startHeartbeat();
    this.startBufferFlush();
  }

  private generateClientId(): string {
    return `client-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  private startHeartbeat(): void {
    this.heartbeatInterval = setInterval(() => {
      const now = Date.now();
      this.clients.forEach((client, id) => {
        if (now - client.lastHeartbeat > this.HEARTBEAT_INTERVAL * 2) {
          // Client hasn't responded, disconnect
          console.log(`[PartnerWS] Client timeout: ${id}`);
          client.ws.close();
          this.clients.delete(id);
        } else {
          this.sendToClient(client, {
            type: 'heartbeat',
            timestamp: now,
            payload: { connectedClients: this.clients.size }
          });
        }
      });
    }, this.HEARTBEAT_INTERVAL);
  }

  private startBufferFlush(): void {
    this.bufferFlushInterval = setInterval(() => {
      if (this.eventBuffer.length > 0) {
        const batch = this.eventBuffer.splice(0);
        this.broadcast({
          type: 'batch_events',
          timestamp: Date.now(),
          payload: batch
        }, 'events');
      }
    }, this.BUFFER_FLUSH_INTERVAL);
  }

  private handleClientMessage(client: WSClient, message: WSMessage): void {
    client.lastHeartbeat = Date.now();

    switch (message.type) {
      case 'heartbeat':
        // Just update lastHeartbeat, already done above
        break;

      case 'subscribe':
        const topicsToAdd = message.payload.topics as string[];
        topicsToAdd?.forEach(topic => client.subscriptions.add(topic));
        console.log(`[PartnerWS] ${client.id} subscribed to:`, topicsToAdd);
        break;

      case 'unsubscribe':
        const topicsToRemove = message.payload.topics as string[];
        topicsToRemove?.forEach(topic => client.subscriptions.delete(topic));
        console.log(`[PartnerWS] ${client.id} unsubscribed from:`, topicsToRemove);
        break;

      case 'mode_change':
        client.persona = message.payload.mode;
        console.log(`[PartnerWS] ${client.id} changed mode to:`, client.persona);
        break;

      case 'alert_ack':
        // Broadcast acknowledgment to all clients
        this.broadcast({
          type: 'alert_ack',
          timestamp: Date.now(),
          payload: { alertId: message.payload.alertId, by: client.id }
        }, 'alerts');
        break;

      default:
        console.log(`[PartnerWS] Unknown message type: ${message.type}`);
    }
  }

  private sendToClient(client: WSClient, message: WSMessage): void {
    try {
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.send(JSON.stringify(message));
      }
    } catch (error) {
      console.error(`[PartnerWS] Send failed to ${client.id}:`, error);
    }
  }

  // Broadcast to all clients subscribed to a topic
  broadcast(message: WSMessage, topic: string = 'all'): void {
    this.clients.forEach(client => {
      if (topic === 'all' || client.subscriptions.has(topic)) {
        this.sendToClient(client, message);
      }
    });
  }

  // Buffer event for batch sending
  bufferEvent(event: DebugEvent): void {
    this.eventBuffer.push({
      type: 'event',
      timestamp: Date.now(),
      payload: event,
      correlationId: event.correlation?.correlationId
    });

    // Flush immediately if buffer is full
    if (this.eventBuffer.length >= this.MAX_BUFFER_SIZE) {
      const batch = this.eventBuffer.splice(0);
      this.broadcast({
        type: 'batch_events',
        timestamp: Date.now(),
        payload: batch
      }, 'events');
    }
  }

  // Send immediate alert
  sendAlert(alert: Alert): void {
    this.broadcast({
      type: 'alert',
      timestamp: Date.now(),
      payload: alert,
      correlationId: alert.correlationId
    }, 'alerts');
  }

  // Send prediction
  sendPrediction(prediction: Prediction): void {
    this.broadcast({
      type: 'prediction',
      timestamp: Date.now(),
      payload: prediction
    }, 'predictions');
  }

  // Send journey update
  sendJourneyUpdate(journey: PatientJourney): void {
    this.broadcast({
      type: 'journey_update',
      timestamp: Date.now(),
      payload: journey,
      correlationId: journey.correlationId
    }, 'journeys');
  }

  // Send health update
  sendHealthUpdate(health: SystemHealth[]): void {
    this.broadcast({
      type: 'health_update',
      timestamp: Date.now(),
      payload: health
    }, 'health');
  }

  // Get connected client count
  getClientCount(): number {
    return this.clients.size;
  }

  // Get client stats
  getStats(): { total: number; byPersona: Record<PersonaMode, number> } {
    const byPersona: Record<PersonaMode, number> = { surgeon: 0, clinical: 0, admin: 0 };
    this.clients.forEach(client => {
      byPersona[client.persona]++;
    });
    return { total: this.clients.size, byPersona };
  }

  // Shutdown
  shutdown(): void {
    if (this.heartbeatInterval) clearInterval(this.heartbeatInterval);
    if (this.bufferFlushInterval) clearInterval(this.bufferFlushInterval);
    this.clients.forEach(client => client.ws.close());
    this.clients.clear();
  }
}

export const wsServer = new PartnerWebSocketServer();

// ─────────────────────────────────────────────────────────────────────────────
// REST API Endpoint Handlers
// ─────────────────────────────────────────────────────────────────────────────

export interface APIResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  timestamp: number;
}

export interface PartnerStatusResponse {
  status: 'online' | 'degraded' | 'offline';
  version: string;
  uptime: number;
  connectedClients: number;
  eventCount: number;
  alertCount: number;
  activeJourneys: number;
  systemHealth: Record<string, string>;
}

// Store for API state
const apiState = {
  startTime: Date.now(),
  eventCount: 0,
  alerts: new Map<string, Alert>(),
  journeys: new Map<string, PatientJourney>(),
  predictions: new Map<string, Prediction>(),
  currentMode: 'clinical' as PersonaMode
};

// API Handlers
export const apiHandlers = {
  // GET /api/partner/status
  getStatus(): APIResponse<PartnerStatusResponse> {
    return {
      success: true,
      timestamp: Date.now(),
      data: {
        status: 'online',
        version: '2.0.0',
        uptime: Date.now() - apiState.startTime,
        connectedClients: wsServer.getClientCount(),
        eventCount: apiState.eventCount,
        alertCount: apiState.alerts.size,
        activeJourneys: Array.from(apiState.journeys.values()).filter(j => j.status === 'in_progress').length,
        systemHealth: {}
      }
    };
  },

  // GET /api/partner/alerts
  getAlerts(params?: { severity?: string; acknowledged?: boolean; limit?: number }): APIResponse<Alert[]> {
    let alerts = Array.from(apiState.alerts.values());

    if (params?.severity) {
      alerts = alerts.filter(a => a.severity === params.severity);
    }
    if (params?.acknowledged !== undefined) {
      alerts = alerts.filter(a => a.acknowledged === params.acknowledged);
    }

    // Sort by timestamp descending
    alerts.sort((a, b) => b.timestamp - a.timestamp);

    if (params?.limit) {
      alerts = alerts.slice(0, params.limit);
    }

    return {
      success: true,
      timestamp: Date.now(),
      data: alerts
    };
  },

  // POST /api/partner/alerts/:id/ack
  acknowledgeAlert(id: string): APIResponse<Alert | null> {
    const alert = apiState.alerts.get(id);
    if (!alert) {
      return {
        success: false,
        error: 'Alert not found',
        timestamp: Date.now()
      };
    }

    alert.acknowledged = true;
    alert.acknowledgedAt = Date.now();

    wsServer.broadcast({
      type: 'alert_ack',
      timestamp: Date.now(),
      payload: { alertId: id }
    }, 'alerts');

    return {
      success: true,
      timestamp: Date.now(),
      data: alert
    };
  },

  // DELETE /api/partner/alerts/:id
  dismissAlert(id: string): APIResponse<boolean> {
    const deleted = apiState.alerts.delete(id);

    if (deleted) {
      wsServer.broadcast({
        type: 'alert_dismiss',
        timestamp: Date.now(),
        payload: { alertId: id }
      }, 'alerts');
    }

    return {
      success: deleted,
      timestamp: Date.now(),
      data: deleted
    };
  },

  // GET /api/partner/journey/:mrn
  getJourney(mrn: string): APIResponse<PatientJourney | null> {
    const journey = apiState.journeys.get(mrn);
    return {
      success: !!journey,
      timestamp: Date.now(),
      data: journey || null,
      error: journey ? undefined : 'Journey not found'
    };
  },

  // GET /api/partner/journeys
  getJourneys(params?: { status?: string; limit?: number }): APIResponse<PatientJourney[]> {
    let journeys = Array.from(apiState.journeys.values());

    if (params?.status) {
      journeys = journeys.filter(j => j.status === params.status);
    }

    journeys.sort((a, b) => b.lastUpdate - a.lastUpdate);

    if (params?.limit) {
      journeys = journeys.slice(0, params.limit);
    }

    return {
      success: true,
      timestamp: Date.now(),
      data: journeys
    };
  },

  // GET /api/partner/predictions
  getPredictions(params?: { type?: string; minProbability?: number }): APIResponse<Prediction[]> {
    let predictions = Array.from(apiState.predictions.values());

    if (params?.type) {
      predictions = predictions.filter(p => p.type === params.type);
    }
    const minProbability = params?.minProbability ?? 0;
    predictions = predictions.filter(p => p.probability >= minProbability);

    predictions.sort((a, b) => b.probability - a.probability);

    return {
      success: true,
      timestamp: Date.now(),
      data: predictions
    };
  },

  // GET /api/partner/mode
  getMode(): APIResponse<PersonaMode> {
    return {
      success: true,
      timestamp: Date.now(),
      data: apiState.currentMode
    };
  },

  // PUT /api/partner/mode
  setMode(mode: PersonaMode): APIResponse<PersonaMode> {
    apiState.currentMode = mode;

    wsServer.broadcast({
      type: 'mode_change',
      timestamp: Date.now(),
      payload: { mode }
    }, 'all');

    return {
      success: true,
      timestamp: Date.now(),
      data: mode
    };
  },

  // POST /api/partner/events - Ingest new event
  ingestEvent(event: DebugEvent): APIResponse<{ processed: boolean }> {
    apiState.eventCount++;
    wsServer.bufferEvent(event);

    return {
      success: true,
      timestamp: Date.now(),
      data: { processed: true }
    };
  },

  // GET /api/partner/stats
  getStats(): APIResponse<{
    events: { total: number; last5m: number };
    alerts: { total: number; critical: number; unacknowledged: number };
    journeys: { total: number; active: number; failed: number };
    clients: { total: number; byPersona: Record<PersonaMode, number> };
  }> {
    const alerts = Array.from(apiState.alerts.values());
    const journeys = Array.from(apiState.journeys.values());

    return {
      success: true,
      timestamp: Date.now(),
      data: {
        events: {
          total: apiState.eventCount,
          last5m: 0 // Would need event timestamps tracking
        },
        alerts: {
          total: alerts.length,
          critical: alerts.filter(a => a.severity === 'CRITICAL').length,
          unacknowledged: alerts.filter(a => !a.acknowledged).length
        },
        journeys: {
          total: journeys.length,
          active: journeys.filter(j => j.status === 'in_progress').length,
          failed: journeys.filter(j => j.status === 'failed').length
        },
        clients: wsServer.getStats()
      }
    };
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// State Management Functions (for engine integration)
// ─────────────────────────────────────────────────────────────────────────────

export function registerAlert(alert: Alert): void {
  apiState.alerts.set(alert.id, alert);
  wsServer.sendAlert(alert);
}

export function registerJourney(journey: PatientJourney): void {
  apiState.journeys.set(journey.mrn, journey);
  wsServer.sendJourneyUpdate(journey);
}

export function registerPrediction(prediction: Prediction): void {
  apiState.predictions.set(prediction.id, prediction);
  wsServer.sendPrediction(prediction);
}

export function incrementEventCount(): void {
  apiState.eventCount++;
}

export function clearExpiredData(maxAge: number = 3600000): void {
  const cutoff = Date.now() - maxAge;

  // Clear old alerts
  apiState.alerts.forEach((alert, id) => {
    if (alert.timestamp < cutoff && alert.acknowledged) {
      apiState.alerts.delete(id);
    }
  });

  // Clear completed journeys
  apiState.journeys.forEach((journey, mrn) => {
    if (journey.lastUpdate < cutoff && journey.status !== 'in_progress') {
      apiState.journeys.delete(mrn);
    }
  });

  // Clear expired predictions
  apiState.predictions.forEach((prediction, id) => {
    if (prediction.expiresAt && prediction.expiresAt < Date.now()) {
      apiState.predictions.delete(id);
    }
  });
}
