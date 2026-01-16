// src/services/geminiService.ts
import { GoogleGenAI } from "@google/genai";
import { DebugEvent, MedicalSystem, Prediction, PredictionType } from "../shared/types";
import { scrubPHI, scrubEventForAI } from "./sanitizationService";

export interface GeminiDiagnosis {
  diagnosis: string;
  technical_fix: string;
  code_snippet: string;
  priority: "high" | "critical";
}

export interface OptimizationSuggestion {
  technique: string;
  description: string;
  expectedImprovement: string;
  implementation: string;
}

export class GeminiAgent {
  private ai: GoogleGenAI;
  private isConfigured: boolean;

  constructor() {
    // @ts-expect-error - Vite injects import.meta.env at build time
    const apiKey = import.meta.env?.VITE_GEMINI_API_KEY || '';
    this.isConfigured = !!apiKey;
    this.ai = new GoogleGenAI({ apiKey });
  }

  /**
   * Analyze a system failure and provide diagnosis + fix suggestions
   */
  async analyzeFailure(events: DebugEvent[], patternContext: any): Promise<GeminiDiagnosis | null> {
    if (!this.isConfigured) {
      console.warn("[GeminiAgent] No API key configured, skipping analysis");
      return null;
    }

    // HIPAA COMPLIANCE: Scrub all PHI/PII before sending to Gemini
    const safeContext = scrubPHI(patternContext);
    const safeEvents = events.slice(0, 20).map(e => scrubEventForAI(e));

    const prompt = `
      SYSTEM FAILURE DETECTED in Surgical Command Center.
      Context: ${JSON.stringify(safeContext)}
      Recent Telemetry (Scrubbed): ${JSON.stringify(safeEvents)}

      Task: Analyze specific root cause and suggest code fix.
      Return JSON: { "diagnosis": string, "technical_fix": string, "code_snippet": string, "priority": "high"|"critical" }
    `;

    try {
      const response = await this.ai.models.generateContent({
        model: 'gemini-2.0-flash',
        contents: prompt,
        config: { responseMimeType: "application/json" }
      });
      const result = response.text ? JSON.parse(response.text) : null;
      if (result) {
        console.log(`[GeminiAgent] Failure Diagnosis: ${result.diagnosis} (Priority: ${result.priority})`);
      }
      return result;
    } catch (e) {
      console.error("[GeminiAgent] Analysis error:", e);
      return null;
    }
  }

  /**
   * Generate optimization suggestions based on latency patterns
   */
  async generateOptimizationSuggestion(
    latencyHistory: number[],
    system: MedicalSystem
  ): Promise<OptimizationSuggestion | null> {
    if (!this.isConfigured) {
      console.warn("[GeminiAgent] No API key configured, skipping optimization");
      return null;
    }

    const avgLatency = latencyHistory.reduce((a, b) => a + b, 0) / latencyHistory.length;
    const maxLatency = Math.max(...latencyHistory);
    const trend = latencyHistory.length > 1
      ? (latencyHistory[latencyHistory.length - 1] - latencyHistory[0]) / latencyHistory.length
      : 0;

    const prompt = `
      Analyze latency trend for ${system} medical system integration:
      - Data points: ${JSON.stringify(latencyHistory)}
      - Average: ${avgLatency.toFixed(2)}ms
      - Max: ${maxLatency}ms
      - Trend: ${trend > 0 ? 'increasing' : 'decreasing'} (${trend.toFixed(2)}ms/request)

      Suggest specific network optimization technique (caching, batching, compression, connection pooling).
      Return JSON: { "technique": string, "description": string, "expectedImprovement": string, "implementation": string }
    `;

    try {
      const response = await this.ai.models.generateContent({
        model: 'gemini-2.0-flash',
        contents: prompt,
        config: { responseMimeType: "application/json" }
      });
      const result = response.text ? JSON.parse(response.text) : null;
      if (result) {
        console.log(`[GeminiAgent] Optimization Suggestion for ${system}: ${result.technique} - ${result.description}`);
      }
      return result;
    } catch (e) {
      console.error("[GeminiAgent] Optimization suggestion error:", e);
      return null;
    }
  }

  /**
   * Predict potential failures based on event patterns
   */
  async predictFailure(
    recentEvents: DebugEvent[],
    currentPredictions: Prediction[]
  ): Promise<Prediction | null> {
    if (!this.isConfigured || recentEvents.length < 5) return null;

    const prompt = `
      Analyze recent telemetry for failure prediction:
      Events: ${JSON.stringify(recentEvents.slice(-10))}
      Existing predictions: ${JSON.stringify(currentPredictions)}

      Identify any emerging failure patterns not yet predicted.
      Return JSON: { "type": string, "message": string, "confidence": number (0-1), "system": string, "recommendedAction": string } or null if no new prediction.
    `;

    try {
      const response = await this.ai.models.generateContent({
        model: 'gemini-2.0-flash',
        contents: prompt,
        config: { responseMimeType: "application/json" }
      });
      const result = response.text ? JSON.parse(response.text) : null;
      if (result && result.type) {
        const createdAt = Date.now();
        const predictionType = (result.type as PredictionType) || 'service_degradation';
        return {
          id: `ai-${createdAt}`,
          type: predictionType,
          probability: typeof result.confidence === 'number' ? result.confidence : 0.5,
          leadTimeMinutes: result.leadTimeMinutes ?? 0,
          leadTimeMs: result.leadTimeMs,
          reason: result.message || 'AI detected emerging risk.',
          remediation: result.recommendedAction || 'Review recent telemetry and retry operation.',
          relatedSystem: result.system as MedicalSystem | undefined,
          affectedSystems: result.affectedSystems as MedicalSystem[] | undefined,
          confidence: result.confidence,
          impact: result.impact,
          context: result.context,
          createdAt,
          expiresAt: createdAt + 5 * 60 * 1000
        };
      }
      return null;
    } catch (e) {
      console.error("[GeminiAgent] Prediction error:", e);
      return null;
    }
  }

  /**
   * Send feedback to parent application for data flow improvements
   */
  async sendFeedbackToParent(feedback: {
    type: 'optimization' | 'error' | 'suggestion';
    message: string;
    data?: any;
  }): Promise<boolean> {
    try {
      const response = await fetch('/api/debug/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...feedback,
          timestamp: Date.now(),
          source: 'gemini-agent'
        })
      });
      return response.ok;
    } catch (e) {
      console.error("[GeminiAgent] Feedback send error:", e);
      return false;
    }
  }
}

// Singleton export
export const geminiAgent = new GeminiAgent();
