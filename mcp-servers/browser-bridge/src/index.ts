#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * SCC Browser Bridge MCP Server
 * ═══════════════════════════════════════════════════════════════════════════════
 * Enables Claude Code to communicate with Chrome Extension for browser automation
 *
 * Features:
 * - WebSocket server for Chrome extension connections
 * - MCP tools for browser control (navigate, click, type, screenshot)
 * - DOM capture and console log retrieval
 * - Athena EMR integration for clinical data capture
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  ListResourcesRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { WebSocketServer, WebSocket } from "ws";
import { createServer } from "http";

// ─────────────────────────────────────────────────────────────────────────────
// Configuration
// ─────────────────────────────────────────────────────────────────────────────

const WS_PORT = parseInt(process.env.CHROME_EXTENSION_PORT || "8080");
const SCC_BACKEND_URL = process.env.SCC_BACKEND_URL || "http://localhost:3000";
const CLAUDE_TEAM_HUB = process.env.CLAUDE_TEAM_HUB || "http://localhost:4847";

// ─────────────────────────────────────────────────────────────────────────────
// CPT & ICD-10 Code Databases (for HTTP API - mirrors athena-shadow)
// ─────────────────────────────────────────────────────────────────────────────

const CPT_CODES: Record<string, { description: string; category: string; rvu?: number }> = {
  // Echocardiography CPT codes
  "93306": { description: "Transthoracic echocardiography (TTE), complete, with Doppler and color flow", category: "Ultrasound", rvu: 1.5 },
  "93307": { description: "Transthoracic echocardiography (TTE), complete, without Doppler", category: "Ultrasound", rvu: 1.1 },
  "93308": { description: "Transthoracic echocardiography (TTE), limited/follow-up", category: "Ultrasound", rvu: 0.52 },
  "93312": { description: "Transesophageal echocardiography (TEE), real-time with 2D", category: "Ultrasound", rvu: 2.85 },
  "93313": { description: "TEE for congenital cardiac anomalies", category: "Ultrasound", rvu: 3.0 },
  "93314": { description: "TEE image acquisition only", category: "Ultrasound", rvu: 1.2 },
  "93315": { description: "TEE for monitoring purposes", category: "Ultrasound", rvu: 2.0 },
  "93320": { description: "Doppler echocardiography, pulsed wave and/or continuous wave, complete", category: "Ultrasound", rvu: 0.4 },
  "93321": { description: "Doppler echocardiography, pulsed wave and/or continuous wave, follow-up/limited", category: "Ultrasound", rvu: 0.2 },
  "93325": { description: "Doppler echocardiography color flow velocity mapping", category: "Ultrasound", rvu: 0.25 },
  "93350": { description: "Stress echocardiography (exercise/pharmacological), complete", category: "Ultrasound", rvu: 1.75 },
  "93351": { description: "Stress echocardiography with contrast", category: "Ultrasound", rvu: 2.0 },
  // Vascular ultrasound CPT codes
  "93880": { description: "Duplex scan of extracranial arteries, complete bilateral", category: "Ultrasound", rvu: 0.95 },
  "93882": { description: "Duplex scan of extracranial arteries, unilateral or limited", category: "Ultrasound", rvu: 0.6 },
  "93886": { description: "Transcranial Doppler study, complete", category: "Ultrasound", rvu: 1.05 },
  "93922": { description: "Limited bilateral noninvasive extremity arterial study", category: "Ultrasound", rvu: 0.45 },
  "93923": { description: "Complete bilateral noninvasive extremity arterial study", category: "Ultrasound", rvu: 0.75 },
  "93925": { description: "Duplex scan of lower extremity arteries, complete bilateral", category: "Ultrasound", rvu: 0.9 },
  "93926": { description: "Duplex scan of lower extremity arteries, unilateral or limited", category: "Ultrasound", rvu: 0.55 },
  "93930": { description: "Duplex scan of upper extremity arteries, complete bilateral", category: "Ultrasound", rvu: 0.85 },
  "93931": { description: "Duplex scan of upper extremity arteries, unilateral or limited", category: "Ultrasound", rvu: 0.5 },
  "93970": { description: "Duplex scan of extremity veins, complete bilateral", category: "Ultrasound", rvu: 0.7 },
  "93971": { description: "Duplex scan of extremity veins, unilateral or limited", category: "Ultrasound", rvu: 0.45 },
  "93975": { description: "Duplex scan of arterial inflow and venous outflow, abdominal organs", category: "Ultrasound", rvu: 1.1 },
  "93976": { description: "Duplex scan of arterial inflow and venous outflow, limited", category: "Ultrasound", rvu: 0.7 },
  "93978": { description: "Duplex scan of aorta, IVC, iliac vasculature, complete", category: "Ultrasound", rvu: 0.85 },
  "93979": { description: "Duplex scan of aorta, IVC, iliac vasculature, unilateral/limited", category: "Ultrasound", rvu: 0.55 },
  // Abdominal ultrasound
  "76700": { description: "Ultrasound, abdominal, real-time with image documentation, complete", category: "Ultrasound", rvu: 0.81 },
  "76705": { description: "Ultrasound, abdominal, real-time with image documentation, limited", category: "Ultrasound", rvu: 0.5 },
  "76770": { description: "Ultrasound, retroperitoneal, complete", category: "Ultrasound", rvu: 0.74 },
  "76775": { description: "Ultrasound, retroperitoneal, limited", category: "Ultrasound", rvu: 0.46 },
};

const ICD10_CODES: Record<string, { description: string; category: string }> = {
  // Cardiac/Echocardiography ICD-10 codes
  "I50.9": { description: "Heart failure, unspecified", category: "Circulatory" },
  "I50.1": { description: "Left ventricular failure, unspecified", category: "Circulatory" },
  "I50.20": { description: "Unspecified systolic (congestive) heart failure", category: "Circulatory" },
  "I50.21": { description: "Acute systolic (congestive) heart failure", category: "Circulatory" },
  "I50.22": { description: "Chronic systolic (congestive) heart failure", category: "Circulatory" },
  "I50.23": { description: "Acute on chronic systolic (congestive) heart failure", category: "Circulatory" },
  "I50.30": { description: "Unspecified diastolic (congestive) heart failure", category: "Circulatory" },
  "I50.31": { description: "Acute diastolic (congestive) heart failure", category: "Circulatory" },
  "I50.32": { description: "Chronic diastolic (congestive) heart failure", category: "Circulatory" },
  "I50.33": { description: "Acute on chronic diastolic (congestive) heart failure", category: "Circulatory" },
  "I42.0": { description: "Dilated cardiomyopathy", category: "Circulatory" },
  "I42.1": { description: "Obstructive hypertrophic cardiomyopathy", category: "Circulatory" },
  "I42.2": { description: "Other hypertrophic cardiomyopathy", category: "Circulatory" },
  "I42.9": { description: "Cardiomyopathy, unspecified", category: "Circulatory" },
  "I34.0": { description: "Nonrheumatic mitral (valve) insufficiency", category: "Circulatory" },
  "I34.1": { description: "Nonrheumatic mitral (valve) prolapse", category: "Circulatory" },
  "I34.2": { description: "Nonrheumatic mitral (valve) stenosis", category: "Circulatory" },
  "I35.0": { description: "Nonrheumatic aortic (valve) stenosis", category: "Circulatory" },
  "I35.1": { description: "Nonrheumatic aortic (valve) insufficiency", category: "Circulatory" },
  "I35.2": { description: "Nonrheumatic aortic (valve) stenosis with insufficiency", category: "Circulatory" },
  "I36.0": { description: "Nonrheumatic tricuspid (valve) stenosis", category: "Circulatory" },
  "I36.1": { description: "Nonrheumatic tricuspid (valve) insufficiency", category: "Circulatory" },
  "I37.0": { description: "Nonrheumatic pulmonary valve stenosis", category: "Circulatory" },
  "I37.1": { description: "Nonrheumatic pulmonary valve insufficiency", category: "Circulatory" },
  "I25.10": { description: "Atherosclerotic heart disease of native coronary artery without angina", category: "Circulatory" },
  "I25.11": { description: "Atherosclerotic heart disease of native coronary artery with angina", category: "Circulatory" },
  "I21.9": { description: "Acute myocardial infarction, unspecified", category: "Circulatory" },
  "I48.0": { description: "Paroxysmal atrial fibrillation", category: "Circulatory" },
  "I48.1": { description: "Persistent atrial fibrillation", category: "Circulatory" },
  "I48.2": { description: "Chronic atrial fibrillation", category: "Circulatory" },
  "I48.91": { description: "Unspecified atrial fibrillation", category: "Circulatory" },
  // Vascular ICD-10 codes
  "I70.0": { description: "Atherosclerosis of aorta", category: "Circulatory" },
  "I70.1": { description: "Atherosclerosis of renal artery", category: "Circulatory" },
  "I70.201": { description: "Unspecified atherosclerosis of native arteries of extremities, right leg", category: "Circulatory" },
  "I70.202": { description: "Unspecified atherosclerosis of native arteries of extremities, left leg", category: "Circulatory" },
  "I73.9": { description: "Peripheral vascular disease, unspecified", category: "Circulatory" },
  "I82.401": { description: "Acute embolism and thrombosis of unspecified deep veins of right lower extremity", category: "Circulatory" },
  "I82.402": { description: "Acute embolism and thrombosis of unspecified deep veins of left lower extremity", category: "Circulatory" },
  "I65.21": { description: "Occlusion and stenosis of right carotid artery", category: "Circulatory" },
  "I65.22": { description: "Occlusion and stenosis of left carotid artery", category: "Circulatory" },
  "I65.29": { description: "Occlusion and stenosis of unspecified carotid artery", category: "Circulatory" },
};

// ─────────────────────────────────────────────────────────────────────────────
// State Management
// ─────────────────────────────────────────────────────────────────────────────

interface ChromeTab {
  id: number;
  url: string;
  title: string;
  active: boolean;
}

interface PendingRequest {
  resolve: (value: any) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
}

const extensionConnections = new Map<string, WebSocket>();
const pendingRequests = new Map<string, PendingRequest>();
const capturedData = new Map<string, any>();
let requestIdCounter = 0;

// ─────────────────────────────────────────────────────────────────────────────
// WebSocket Server for Chrome Extension
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// HTTP REST API Server (for ultralinq and other clients)
// ─────────────────────────────────────────────────────────────────────────────

const httpServer = createServer((req, res) => {
  // CORS headers
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    res.writeHead(200);
    res.end();
    return;
  }

  const url = new URL(req.url || "/", `http://localhost:${WS_PORT}`);

  // Health check endpoint
  if (url.pathname === "/health" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      status: "healthy",
      service: "scc-browser-bridge",
      port: WS_PORT,
      connections: extensionConnections.size,
      timestamp: new Date().toISOString()
    }));
    return;
  }

  // CPT validation endpoint
  if (url.pathname === "/validate-cpt" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      try {
        const { code } = JSON.parse(body);
        const cptInfo = CPT_CODES[code];

        res.writeHead(200, { "Content-Type": "application/json" });
        if (cptInfo) {
          res.end(JSON.stringify({
            valid: true,
            code,
            ...cptInfo
          }));
        } else {
          res.end(JSON.stringify({
            valid: false,
            code,
            error: `CPT code ${code} not found in database`
          }));
        }
      } catch (e) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid JSON body" }));
      }
    });
    return;
  }

  // ICD-10 validation endpoint
  if (url.pathname === "/validate-icd10" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      try {
        const { code } = JSON.parse(body);
        const icdInfo = ICD10_CODES[code];

        res.writeHead(200, { "Content-Type": "application/json" });
        if (icdInfo) {
          res.end(JSON.stringify({
            valid: true,
            code,
            ...icdInfo
          }));
        } else {
          res.end(JSON.stringify({
            valid: false,
            code,
            error: `ICD-10 code ${code} not found in database`
          }));
        }
      } catch (e) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid JSON body" }));
      }
    });
    return;
  }

  // Search CPT codes endpoint
  if (url.pathname === "/search-cpt" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      try {
        const { query } = JSON.parse(body);
        const results = Object.entries(CPT_CODES)
          .filter(([code, info]) =>
            code.includes(query) ||
            info.description.toLowerCase().includes(query.toLowerCase()) ||
            info.category.toLowerCase().includes(query.toLowerCase())
          )
          .map(([code, info]) => ({ code, ...info }));

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ results, count: results.length }));
      } catch (e) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid JSON body" }));
      }
    });
    return;
  }

  // Search ICD-10 codes endpoint
  if (url.pathname === "/search-icd10" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      try {
        const { query } = JSON.parse(body);
        const results = Object.entries(ICD10_CODES)
          .filter(([code, info]) =>
            code.includes(query) ||
            info.description.toLowerCase().includes(query.toLowerCase()) ||
            info.category.toLowerCase().includes(query.toLowerCase())
          )
          .map(([code, info]) => ({ code, ...info }));

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ results, count: results.length }));
      } catch (e) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid JSON body" }));
      }
    });
    return;
  }

  // Suggest ultrasound CPT endpoint
  if (url.pathname === "/suggest-ultrasound-cpt" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      try {
        const { studyType, components, isComplete, bilateral } = JSON.parse(body);
        let suggestedCodes: { code: string; description: string; rvu?: number }[] = [];

        switch (studyType) {
          case "TTE":
            if (components?.includes("Doppler") || components?.includes("color")) {
              suggestedCodes.push({ code: "93306", ...CPT_CODES["93306"] });
            } else if (isComplete === false) {
              suggestedCodes.push({ code: "93308", ...CPT_CODES["93308"] });
            } else {
              suggestedCodes.push({ code: "93307", ...CPT_CODES["93307"] });
            }
            break;
          case "TEE":
            suggestedCodes.push({ code: "93312", ...CPT_CODES["93312"] });
            break;
          case "stress_echo":
            suggestedCodes.push({ code: "93350", ...CPT_CODES["93350"] });
            break;
          case "carotid":
            suggestedCodes.push(bilateral !== false
              ? { code: "93880", ...CPT_CODES["93880"] }
              : { code: "93882", ...CPT_CODES["93882"] }
            );
            break;
          case "vascular_arterial":
            suggestedCodes.push(bilateral !== false
              ? { code: "93925", ...CPT_CODES["93925"] }
              : { code: "93926", ...CPT_CODES["93926"] }
            );
            break;
          case "vascular_venous":
            suggestedCodes.push(bilateral !== false
              ? { code: "93970", ...CPT_CODES["93970"] }
              : { code: "93971", ...CPT_CODES["93971"] }
            );
            break;
          case "abdominal":
            suggestedCodes.push(isComplete !== false
              ? { code: "76700", ...CPT_CODES["76700"] }
              : { code: "76705", ...CPT_CODES["76705"] }
            );
            break;
          default:
            // Return all ultrasound codes
            suggestedCodes = Object.entries(CPT_CODES)
              .filter(([_, info]) => info.category === "Ultrasound")
              .map(([code, info]) => ({ code, ...info }));
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          studyType,
          suggestions: suggestedCodes,
          count: suggestedCodes.length
        }));
      } catch (e) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid JSON body" }));
      }
    });
    return;
  }

  // Get echo ICD-10 codes endpoint
  if (url.pathname === "/echo-icd10-codes" && req.method === "POST") {
    let body = "";
    req.on("data", chunk => body += chunk);
    req.on("end", () => {
      try {
        const { findings } = JSON.parse(body);
        const findingCodeMap: Record<string, string[]> = {
          "reduced_ef": ["I50.20", "I50.22", "I42.0"],
          "lv_dysfunction": ["I50.1", "I42.0", "I42.9"],
          "valve_regurgitation": ["I34.0", "I35.1", "I36.1", "I37.1"],
          "valve_stenosis": ["I34.2", "I35.0", "I36.0", "I37.0"],
          "mitral_prolapse": ["I34.1"],
          "cardiomyopathy": ["I42.0", "I42.1", "I42.2", "I42.9"],
          "heart_failure": ["I50.9", "I50.1", "I50.20", "I50.30"],
          "afib": ["I48.0", "I48.1", "I48.2", "I48.91"],
          "cad": ["I25.10", "I25.11"],
          "mi": ["I21.9"],
          "pvd": ["I73.9", "I70.201", "I70.202"],
          "dvt": ["I82.401", "I82.402"],
          "carotid_stenosis": ["I65.21", "I65.22", "I65.29"],
        };

        const relevantCodes: { code: string; description: string; category: string; finding: string }[] = [];

        for (const finding of (findings || [])) {
          const codes = findingCodeMap[finding] || [];
          for (const code of codes) {
            if (ICD10_CODES[code] && !relevantCodes.find(c => c.code === code)) {
              relevantCodes.push({
                code,
                ...ICD10_CODES[code],
                finding
              });
            }
          }
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({
          findings,
          codes: relevantCodes,
          count: relevantCodes.length
        }));
      } catch (e) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid JSON body" }));
      }
    });
    return;
  }

  // List all CPT codes endpoint
  if (url.pathname === "/cpt-codes" && req.method === "GET") {
    const codes = Object.entries(CPT_CODES).map(([code, info]) => ({ code, ...info }));
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ codes, count: codes.length }));
    return;
  }

  // List all ICD-10 codes endpoint
  if (url.pathname === "/icd10-codes" && req.method === "GET") {
    const codes = Object.entries(ICD10_CODES).map(([code, info]) => ({ code, ...info }));
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ codes, count: codes.length }));
    return;
  }

  // 404 for unknown routes
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({
    error: "Not found",
    availableEndpoints: [
      "GET  /health",
      "GET  /cpt-codes",
      "GET  /icd10-codes",
      "POST /validate-cpt",
      "POST /validate-icd10",
      "POST /search-cpt",
      "POST /search-icd10",
      "POST /suggest-ultrasound-cpt",
      "POST /echo-icd10-codes"
    ]
  }));
});

const wss = new WebSocketServer({ server: httpServer });

wss.on("connection", (ws: WebSocket, req) => {
  const extensionId = req.headers["x-extension-id"] as string || `ext-${Date.now()}`;
  console.error(`[Browser Bridge] Chrome extension connected: ${extensionId}`);

  extensionConnections.set(extensionId, ws);

  ws.on("message", (data: Buffer) => {
    try {
      const message = JSON.parse(data.toString());
      handleExtensionMessage(extensionId, message);
    } catch (e) {
      console.error("[Browser Bridge] Failed to parse message:", e);
    }
  });

  ws.on("close", () => {
    console.error(`[Browser Bridge] Extension disconnected: ${extensionId}`);
    extensionConnections.delete(extensionId);
  });

  ws.on("error", (error) => {
    console.error(`[Browser Bridge] WebSocket error:`, error);
  });
});

function handleExtensionMessage(extensionId: string, message: any) {
  const { requestId, type, data, error } = message;

  // Handle response to pending request
  if (requestId && pendingRequests.has(requestId)) {
    const pending = pendingRequests.get(requestId)!;
    clearTimeout(pending.timeout);
    pendingRequests.delete(requestId);

    if (error) {
      pending.reject(new Error(error));
    } else {
      pending.resolve(data);
    }
    return;
  }

  // Handle push notifications from extension
  switch (type) {
    case "dom_update":
      capturedData.set(`dom:${data.tabId}`, data);
      break;
    case "console_log":
      const logs = capturedData.get("console_logs") || [];
      logs.push(data);
      capturedData.set("console_logs", logs.slice(-100)); // Keep last 100
      break;
    case "network_request":
      const requests = capturedData.get("network_requests") || [];
      requests.push(data);
      capturedData.set("network_requests", requests.slice(-50));
      break;
    case "athena_patient_data":
      capturedData.set(`athena:${data.patientId}`, data);
      forwardToClaudeTeamHub(data);
      break;
  }
}

async function sendToExtension(command: any, timeoutMs = 30000): Promise<any> {
  const ws = extensionConnections.values().next().value;
  if (!ws) {
    throw new Error("No Chrome extension connected");
  }

  const requestId = `req-${++requestIdCounter}`;

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      pendingRequests.delete(requestId);
      reject(new Error("Extension request timed out"));
    }, timeoutMs);

    pendingRequests.set(requestId, { resolve, reject, timeout });

    ws.send(JSON.stringify({
      requestId,
      ...command
    }));
  });
}

async function forwardToClaudeTeamHub(data: any) {
  try {
    await fetch(`${CLAUDE_TEAM_HUB}/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        source: "browser-bridge-mcp",
        event: data,
        timestamp: Date.now()
      })
    });
  } catch (e) {
    console.error("[Browser Bridge] Failed to forward to Claude Team Hub:", e);
  }
}

// Start WebSocket server
httpServer.listen(WS_PORT, () => {
  console.error(`[Browser Bridge] WebSocket server listening on port ${WS_PORT}`);
});

// ─────────────────────────────────────────────────────────────────────────────
// MCP Server Setup
// ─────────────────────────────────────────────────────────────────────────────

const server = new Server(
  {
    name: "scc-browser-bridge",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
      resources: {},
    },
  }
);

// ─────────────────────────────────────────────────────────────────────────────
// Tool Definitions
// ─────────────────────────────────────────────────────────────────────────────

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "browser_navigate",
      description: "Navigate to a URL in the browser",
      inputSchema: {
        type: "object",
        properties: {
          url: { type: "string", description: "URL to navigate to" },
          tabId: { type: "number", description: "Tab ID (optional, uses active tab if not specified)" },
          waitForLoad: { type: "boolean", description: "Wait for page to fully load", default: true }
        },
        required: ["url"]
      }
    },
    {
      name: "browser_click",
      description: "Click an element on the page",
      inputSchema: {
        type: "object",
        properties: {
          selector: { type: "string", description: "CSS selector for the element to click" },
          tabId: { type: "number", description: "Tab ID (optional)" },
          waitForNavigation: { type: "boolean", description: "Wait for navigation after click", default: false }
        },
        required: ["selector"]
      }
    },
    {
      name: "browser_type",
      description: "Type text into an input field",
      inputSchema: {
        type: "object",
        properties: {
          selector: { type: "string", description: "CSS selector for the input element" },
          text: { type: "string", description: "Text to type" },
          tabId: { type: "number", description: "Tab ID (optional)" },
          clearFirst: { type: "boolean", description: "Clear the field before typing", default: true }
        },
        required: ["selector", "text"]
      }
    },
    {
      name: "browser_screenshot",
      description: "Capture a screenshot of the current page or element",
      inputSchema: {
        type: "object",
        properties: {
          tabId: { type: "number", description: "Tab ID (optional)" },
          selector: { type: "string", description: "CSS selector to capture (optional, captures full page if not specified)" },
          format: { type: "string", enum: ["png", "jpeg"], default: "png" }
        }
      }
    },
    {
      name: "browser_get_dom",
      description: "Get the DOM content of the current page",
      inputSchema: {
        type: "object",
        properties: {
          tabId: { type: "number", description: "Tab ID (optional)" },
          selector: { type: "string", description: "CSS selector to scope the DOM capture (optional)" },
          includeStyles: { type: "boolean", description: "Include computed styles", default: false }
        }
      }
    },
    {
      name: "browser_get_console",
      description: "Get console logs from the browser",
      inputSchema: {
        type: "object",
        properties: {
          tabId: { type: "number", description: "Tab ID (optional)" },
          level: { type: "string", enum: ["all", "error", "warn", "info", "log"], default: "all" },
          limit: { type: "number", description: "Maximum number of logs to return", default: 50 }
        }
      }
    },
    {
      name: "browser_execute_script",
      description: "Execute JavaScript in the browser context",
      inputSchema: {
        type: "object",
        properties: {
          script: { type: "string", description: "JavaScript code to execute" },
          tabId: { type: "number", description: "Tab ID (optional)" }
        },
        required: ["script"]
      }
    },
    {
      name: "browser_get_tabs",
      description: "Get list of open browser tabs",
      inputSchema: {
        type: "object",
        properties: {}
      }
    },
    {
      name: "athena_capture_patient",
      description: "Capture patient data from Athena EMR page",
      inputSchema: {
        type: "object",
        properties: {
          patientId: { type: "string", description: "Patient MRN or ID" },
          dataTypes: {
            type: "array",
            items: { type: "string", enum: ["demographics", "vitals", "medications", "allergies", "diagnoses", "procedures", "notes", "all"] },
            description: "Types of data to capture",
            default: ["all"]
          },
          tabId: { type: "number", description: "Tab ID with Athena open (optional)" }
        },
        required: ["patientId"]
      }
    },
    {
      name: "athena_search_patient",
      description: "Search for a patient in Athena EMR",
      inputSchema: {
        type: "object",
        properties: {
          searchTerm: { type: "string", description: "Patient name, MRN, or DOB to search" },
          tabId: { type: "number", description: "Tab ID (optional)" }
        },
        required: ["searchTerm"]
      }
    },
    {
      name: "athena_navigate_chart",
      description: "Navigate to a specific section of the patient chart",
      inputSchema: {
        type: "object",
        properties: {
          section: {
            type: "string",
            enum: ["summary", "encounters", "medications", "allergies", "problems", "vitals", "labs", "imaging", "documents", "orders"],
            description: "Chart section to navigate to"
          },
          patientId: { type: "string", description: "Patient MRN (optional if already viewing chart)" },
          tabId: { type: "number", description: "Tab ID (optional)" }
        },
        required: ["section"]
      }
    }
  ]
}));

// ─────────────────────────────────────────────────────────────────────────────
// Tool Handlers
// ─────────────────────────────────────────────────────────────────────────────

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    let result: any;

    switch (name) {
      case "browser_navigate":
        result = await sendToExtension({
          type: "navigate",
          url: args?.url,
          tabId: args?.tabId,
          waitForLoad: args?.waitForLoad ?? true
        });
        break;

      case "browser_click":
        result = await sendToExtension({
          type: "click",
          selector: args?.selector,
          tabId: args?.tabId,
          waitForNavigation: args?.waitForNavigation ?? false
        });
        break;

      case "browser_type":
        result = await sendToExtension({
          type: "type",
          selector: args?.selector,
          text: args?.text,
          tabId: args?.tabId,
          clearFirst: args?.clearFirst ?? true
        });
        break;

      case "browser_screenshot":
        result = await sendToExtension({
          type: "screenshot",
          tabId: args?.tabId,
          selector: args?.selector,
          format: args?.format ?? "png"
        }, 60000); // Longer timeout for screenshots
        break;

      case "browser_get_dom":
        result = await sendToExtension({
          type: "get_dom",
          tabId: args?.tabId,
          selector: args?.selector,
          includeStyles: args?.includeStyles ?? false
        });
        break;

      case "browser_get_console":
        result = await sendToExtension({
          type: "get_console",
          tabId: args?.tabId,
          level: args?.level ?? "all",
          limit: args?.limit ?? 50
        });
        break;

      case "browser_execute_script":
        result = await sendToExtension({
          type: "execute_script",
          script: args?.script,
          tabId: args?.tabId
        });
        break;

      case "browser_get_tabs":
        result = await sendToExtension({
          type: "get_tabs"
        });
        break;

      case "athena_capture_patient":
        result = await sendToExtension({
          type: "athena_capture",
          patientId: args?.patientId,
          dataTypes: args?.dataTypes ?? ["all"],
          tabId: args?.tabId
        }, 60000);
        // Cache the result
        if (result.success) {
          capturedData.set(`athena:${args?.patientId}`, result.data);
          await forwardToClaudeTeamHub({
            type: "athena_patient_captured",
            patientId: args?.patientId,
            data: result.data
          });
        }
        break;

      case "athena_search_patient":
        result = await sendToExtension({
          type: "athena_search",
          searchTerm: args?.searchTerm,
          tabId: args?.tabId
        });
        break;

      case "athena_navigate_chart":
        result = await sendToExtension({
          type: "athena_navigate_chart",
          section: args?.section,
          patientId: args?.patientId,
          tabId: args?.tabId
        });
        break;

      default:
        throw new Error(`Unknown tool: ${name}`);
    }

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(result, null, 2)
        }
      ]
    };
  } catch (error) {
    return {
      content: [
        {
          type: "text",
          text: `Error: ${error instanceof Error ? error.message : String(error)}`
        }
      ],
      isError: true
    };
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Resource Definitions (for cached data)
// ─────────────────────────────────────────────────────────────────────────────

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    {
      uri: "browser://tabs",
      name: "Open Browser Tabs",
      description: "List of currently open browser tabs",
      mimeType: "application/json"
    },
    {
      uri: "browser://console",
      name: "Console Logs",
      description: "Recent console logs from the browser",
      mimeType: "application/json"
    },
    {
      uri: "browser://network",
      name: "Network Requests",
      description: "Recent network requests",
      mimeType: "application/json"
    },
    {
      uri: "athena://patients",
      name: "Captured Patient Data",
      description: "Patient data captured from Athena EMR",
      mimeType: "application/json"
    }
  ]
}));

server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
  const { uri } = request.params;

  let data: any;

  switch (uri) {
    case "browser://tabs":
      try {
        data = await sendToExtension({ type: "get_tabs" });
      } catch {
        data = { error: "No extension connected" };
      }
      break;

    case "browser://console":
      data = capturedData.get("console_logs") || [];
      break;

    case "browser://network":
      data = capturedData.get("network_requests") || [];
      break;

    case "athena://patients":
      const patients: Record<string, any> = {};
      capturedData.forEach((value, key) => {
        if (key.startsWith("athena:")) {
          const patientId = key.replace("athena:", "");
          patients[patientId] = value;
        }
      });
      data = patients;
      break;

    default:
      throw new Error(`Unknown resource: ${uri}`);
  }

  return {
    contents: [
      {
        uri,
        mimeType: "application/json",
        text: JSON.stringify(data, null, 2)
      }
    ]
  };
});

// ─────────────────────────────────────────────────────────────────────────────
// Start MCP Server
// ─────────────────────────────────────────────────────────────────────────────

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[Browser Bridge MCP] Server started");
}

main().catch((error) => {
  console.error("[Browser Bridge MCP] Fatal error:", error);
  process.exit(1);
});
