/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * SCC Orchestration Layer
 * ═══════════════════════════════════════════════════════════════════════════════
 * Coordinates communication between:
 * - Claude Code CLI (via native messaging)
 * - Chrome Extension (browser automation)
 * - MCP Servers (browser-bridge, athena-shadow)
 * - Claude Team Hub (port 4847)
 * - Medical Mirror Observer (port 3000)
 * ═══════════════════════════════════════════════════════════════════════════════
 */

// Types
export interface AgentTask {
  id: string;
  type: 'browser' | 'clinical' | 'analysis' | 'coordination';
  action: string;
  params: Record<string, any>;
  priority: 'critical' | 'high' | 'normal' | 'low';
  status: 'pending' | 'running' | 'completed' | 'failed';
  result?: any;
  error?: string;
  createdAt: number;
  completedAt?: number;
}

export interface OrchestrationConfig {
  claudeTeamHub: string;
  observerApi: string;
  browserBridgePort: number;
  nativeMessagingHost: string;
}

export interface PatientContext {
  patientId: string;
  correlationId: string;
  currentStage: string;
  capturedData?: any;
  fhirBundle?: any;
  timeline: Array<{
    stage: string;
    timestamp: number;
    data: any;
  }>;
}

// Default configuration
const DEFAULT_CONFIG: OrchestrationConfig = {
  claudeTeamHub: 'http://localhost:4847',
  observerApi: 'http://localhost:3000',
  browserBridgePort: 8080,
  nativeMessagingHost: 'com.scc.sentinel.host'
};

/**
 * Main Orchestrator class
 * Coordinates multi-agent workflows for clinical data processing
 */
export class SCCOrchestrator {
  private config: OrchestrationConfig;
  private tasks: Map<string, AgentTask> = new Map();
  private patientContexts: Map<string, PatientContext> = new Map();
  private eventListeners: Map<string, Set<(data: any) => void>> = new Map();

  constructor(config: Partial<OrchestrationConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Task Management
  // ─────────────────────────────────────────────────────────────────────────

  async submitTask(task: Omit<AgentTask, 'id' | 'status' | 'createdAt'>): Promise<string> {
    const taskId = `task-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;

    const fullTask: AgentTask = {
      ...task,
      id: taskId,
      status: 'pending',
      createdAt: Date.now()
    };

    this.tasks.set(taskId, fullTask);
    this.emit('task:created', fullTask);

    // Route to appropriate agent
    try {
      fullTask.status = 'running';
      this.emit('task:started', fullTask);

      const result = await this.routeTask(fullTask);

      fullTask.status = 'completed';
      fullTask.result = result;
      fullTask.completedAt = Date.now();
      this.emit('task:completed', fullTask);

      return taskId;
    } catch (error) {
      fullTask.status = 'failed';
      fullTask.error = error instanceof Error ? error.message : String(error);
      fullTask.completedAt = Date.now();
      this.emit('task:failed', fullTask);
      throw error;
    }
  }

  private async routeTask(task: AgentTask): Promise<any> {
    switch (task.type) {
      case 'browser':
        return this.executeBrowserTask(task);
      case 'clinical':
        return this.executeClinicalTask(task);
      case 'analysis':
        return this.executeAnalysisTask(task);
      case 'coordination':
        return this.executeCoordinationTask(task);
      default:
        throw new Error(`Unknown task type: ${task.type}`);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Browser Agent Tasks (via MCP browser-bridge)
  // ─────────────────────────────────────────────────────────────────────────

  private async executeBrowserTask(task: AgentTask): Promise<any> {
    const response = await fetch(`${this.config.claudeTeamHub}/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: 'scc-orchestrator',
        event: {
          type: 'BROWSER_TASK',
          taskId: task.id,
          action: task.action,
          params: task.params
        },
        timestamp: Date.now()
      })
    });

    return response.json();
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Clinical Agent Tasks (via MCP athena-shadow)
  // ─────────────────────────────────────────────────────────────────────────

  private async executeClinicalTask(task: AgentTask): Promise<any> {
    switch (task.action) {
      case 'capture_patient':
        return this.capturePatientData(task.params);
      case 'transform_fhir':
        return this.transformToFHIR(task.params);
      case 'validate_codes':
        return this.validateClinicalCodes(task.params);
      case 'track_journey':
        return this.trackPatientJourney(task.params);
      default:
        throw new Error(`Unknown clinical action: ${task.action}`);
    }
  }

  private async capturePatientData(params: any): Promise<any> {
    // First, trigger browser capture
    await this.submitTask({
      type: 'browser',
      action: 'athena_capture',
      params: {
        patientId: params.patientId,
        dataTypes: params.dataTypes || ['all']
      },
      priority: 'high'
    });

    // Create or update patient context
    const context = this.getOrCreatePatientContext(params.patientId, params.correlationId);
    context.currentStage = 'data_capture';
    context.timeline.push({
      stage: 'data_capture',
      timestamp: Date.now(),
      data: { action: 'initiated' }
    });

    return { success: true, context };
  }

  private async transformToFHIR(params: any): Promise<any> {
    const context = this.patientContexts.get(params.patientId);
    if (!context || !context.capturedData) {
      throw new Error(`No captured data for patient ${params.patientId}`);
    }

    // This would call the athena-shadow MCP server
    // For now, we'll forward to the hub
    await fetch(`${this.config.claudeTeamHub}/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: 'scc-orchestrator',
        event: {
          type: 'FHIR_TRANSFORM',
          patientId: params.patientId,
          data: context.capturedData
        },
        timestamp: Date.now()
      })
    });

    return { success: true, patientId: params.patientId };
  }

  private async validateClinicalCodes(params: any): Promise<any> {
    const results = {
      icd10: [] as any[],
      cpt: [] as any[]
    };

    // Validate ICD-10 codes
    for (const code of params.icd10Codes || []) {
      // Would call athena-shadow MCP validate_icd10 tool
      results.icd10.push({ code, valid: true }); // Placeholder
    }

    // Validate CPT codes
    for (const code of params.cptCodes || []) {
      // Would call athena-shadow MCP validate_cpt tool
      results.cpt.push({ code, valid: true }); // Placeholder
    }

    return results;
  }

  private async trackPatientJourney(params: any): Promise<any> {
    const context = this.getOrCreatePatientContext(params.patientId, params.correlationId);

    context.currentStage = params.stage;
    context.timeline.push({
      stage: params.stage,
      timestamp: Date.now(),
      data: params.data
    });

    // Forward to hub for team visibility
    await fetch(`${this.config.claudeTeamHub}/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: 'scc-orchestrator',
        event: {
          type: 'JOURNEY_UPDATE',
          patientId: params.patientId,
          correlationId: params.correlationId,
          stage: params.stage,
          data: params.data
        },
        timestamp: Date.now()
      })
    });

    return { success: true, context };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Analysis Tasks (via Observer API)
  // ─────────────────────────────────────────────────────────────────────────

  private async executeAnalysisTask(task: AgentTask): Promise<any> {
    const response = await fetch(`${this.config.observerApi}/api/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: task.params.provider || 'gemini',
        analysisType: task.params.analysisType || 'anomaly',
        maxEvents: task.params.maxEvents || 100,
        source: task.params.source,
        ...task.params
      })
    });

    return response.json();
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Coordination Tasks (team communication)
  // ─────────────────────────────────────────────────────────────────────────

  private async executeCoordinationTask(task: AgentTask): Promise<any> {
    switch (task.action) {
      case 'broadcast':
        return this.broadcast(task.params.message, task.params.category);
      case 'query_team':
        return this.queryTeam(task.params.question);
      case 'sync_state':
        return this.syncTeamState();
      default:
        throw new Error(`Unknown coordination action: ${task.action}`);
    }
  }

  private async broadcast(message: string, category: string): Promise<any> {
    const response = await fetch(`${this.config.claudeTeamHub}/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: 'scc-orchestrator',
        event: {
          type: 'BROADCAST',
          message,
          category
        },
        timestamp: Date.now()
      })
    });

    return response.json();
  }

  private async queryTeam(question: string): Promise<any> {
    const response = await fetch(`${this.config.claudeTeamHub}/status`);
    const status = await response.json();

    return {
      question,
      windows: status.windows,
      timestamp: Date.now()
    };
  }

  private async syncTeamState(): Promise<any> {
    // Gather state from all sources
    const [hubStatus, observerHealth] = await Promise.all([
      fetch(`${this.config.claudeTeamHub}/status`).then(r => r.json()).catch(() => null),
      fetch(`${this.config.observerApi}/health`).then(r => r.json()).catch(() => null)
    ]);

    return {
      hub: hubStatus,
      observer: observerHealth,
      tasks: Array.from(this.tasks.values()),
      patients: Array.from(this.patientContexts.values()),
      timestamp: Date.now()
    };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Patient Context Management
  // ─────────────────────────────────────────────────────────────────────────

  private getOrCreatePatientContext(patientId: string, correlationId?: string): PatientContext {
    let context = this.patientContexts.get(patientId);

    if (!context) {
      context = {
        patientId,
        correlationId: correlationId || `corr-${Date.now()}`,
        currentStage: 'initialized',
        timeline: []
      };
      this.patientContexts.set(patientId, context);
    }

    return context;
  }

  getPatientContext(patientId: string): PatientContext | undefined {
    return this.patientContexts.get(patientId);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Event System
  // ─────────────────────────────────────────────────────────────────────────

  on(event: string, callback: (data: any) => void): void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, new Set());
    }
    this.eventListeners.get(event)!.add(callback);
  }

  off(event: string, callback: (data: any) => void): void {
    this.eventListeners.get(event)?.delete(callback);
  }

  private emit(event: string, data: any): void {
    this.eventListeners.get(event)?.forEach(callback => {
      try {
        callback(data);
      } catch (e) {
        console.error(`Error in event listener for ${event}:`, e);
      }
    });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // High-Level Workflow Methods
  // ─────────────────────────────────────────────────────────────────────────

  /**
   * Complete patient data capture workflow
   * 1. Navigate to Athena
   * 2. Search for patient
   * 3. Capture clinical data
   * 4. Transform to FHIR
   * 5. Submit to FHIR server
   */
  async runPatientCaptureWorkflow(patientId: string, options: {
    navigateToAthena?: boolean;
    transformToFHIR?: boolean;
    submitToFHIRServer?: boolean;
  } = {}): Promise<any> {
    const correlationId = `workflow-${Date.now()}`;
    const results: any = { correlationId, steps: [] };

    // Step 1: Navigate to Athena if needed
    if (options.navigateToAthena) {
      const navResult = await this.submitTask({
        type: 'browser',
        action: 'navigate',
        params: { url: 'https://athenahealth.com/login' },
        priority: 'high'
      });
      results.steps.push({ step: 'navigate', result: navResult });
    }

    // Step 2: Search for patient
    const searchResult = await this.submitTask({
      type: 'browser',
      action: 'athena_search',
      params: { searchTerm: patientId },
      priority: 'high'
    });
    results.steps.push({ step: 'search', result: searchResult });

    // Step 3: Capture patient data
    const captureResult = await this.submitTask({
      type: 'clinical',
      action: 'capture_patient',
      params: { patientId, correlationId, dataTypes: ['all'] },
      priority: 'critical'
    });
    results.steps.push({ step: 'capture', result: captureResult });

    // Step 4: Transform to FHIR if requested
    if (options.transformToFHIR) {
      const fhirResult = await this.submitTask({
        type: 'clinical',
        action: 'transform_fhir',
        params: { patientId },
        priority: 'normal'
      });
      results.steps.push({ step: 'fhir_transform', result: fhirResult });
    }

    // Broadcast completion
    await this.broadcast(
      `Patient capture workflow completed for ${patientId}`,
      'update'
    );

    return results;
  }

  /**
   * Run AI analysis on recent events
   */
  async runAnalysis(options: {
    provider?: 'gemini' | 'claude' | 'openai';
    analysisType?: 'anomaly' | 'trend' | 'optimization';
    source?: string;
    maxEvents?: number;
  } = {}): Promise<any> {
    return this.submitTask({
      type: 'analysis',
      action: 'analyze',
      params: options,
      priority: 'normal'
    });
  }
}

// Export singleton instance
export const orchestrator = new SCCOrchestrator();

// Export for use in other modules
export default SCCOrchestrator;
