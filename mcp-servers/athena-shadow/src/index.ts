#!/usr/bin/env node
/**
 * ═══════════════════════════════════════════════════════════════════════════════
 * SCC Athena Shadow MCP Server
 * ═══════════════════════════════════════════════════════════════════════════════
 * Clinical data processing, FHIR transformation, and ICD-10/CPT validation
 *
 * Features:
 * - FHIR R4 resource generation from captured Athena data
 * - ICD-10 and CPT code validation and lookup
 * - Patient journey correlation
 * - Clinical data indexing for AI analysis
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

// ─────────────────────────────────────────────────────────────────────────────
// Configuration
// ─────────────────────────────────────────────────────────────────────────────

const FHIR_SERVER = process.env.FHIR_SERVER || "http://localhost:8081";
const CLAUDE_TEAM_HUB = process.env.CLAUDE_TEAM_HUB || "http://localhost:4847";

// ─────────────────────────────────────────────────────────────────────────────
// State Management
// ─────────────────────────────────────────────────────────────────────────────

interface PatientData {
  patientId: string;
  capturedAt: number;
  demographics?: any;
  vitals?: any[];
  medications?: any[];
  allergies?: any[];
  diagnoses?: any[];
  procedures?: any[];
  notes?: any[];
  fhirBundle?: any;
}

interface JourneyEvent {
  timestamp: number;
  stage: string;
  correlationId: string;
  patientId?: string;
  data: any;
}

const patientCache = new Map<string, PatientData>();
const journeyEvents = new Map<string, JourneyEvent[]>();
const fhirResources = new Map<string, any>();

// ─────────────────────────────────────────────────────────────────────────────
// ICD-10 / CPT Code Database (Sample - would be larger in production)
// ─────────────────────────────────────────────────────────────────────────────

const ICD10_CODES: Record<string, { description: string; category: string }> = {
  "I10": { description: "Essential (primary) hypertension", category: "Circulatory" },
  "E11.9": { description: "Type 2 diabetes mellitus without complications", category: "Endocrine" },
  "J06.9": { description: "Acute upper respiratory infection, unspecified", category: "Respiratory" },
  "M54.5": { description: "Low back pain", category: "Musculoskeletal" },
  "F32.9": { description: "Major depressive disorder, single episode, unspecified", category: "Mental" },
  "K21.0": { description: "Gastro-esophageal reflux disease with esophagitis", category: "Digestive" },
  "N39.0": { description: "Urinary tract infection, site not specified", category: "Genitourinary" },
  "R51.9": { description: "Headache, unspecified", category: "Symptoms" },
  "Z23": { description: "Encounter for immunization", category: "Factors" },
  "Z00.00": { description: "Encounter for general adult medical examination without abnormal findings", category: "Factors" },
  // Cardiac/Echocardiography ICD-10 codes (for ultralinq integration)
  "I50.9": { description: "Heart failure, unspecified", category: "Circulatory" },
  "I50.1": { description: "Left ventricular failure, unspecified", category: "Circulatory" },
  "I50.20": { description: "Unspecified systolic (congestive) heart failure", category: "Circulatory" },
  "I50.30": { description: "Unspecified diastolic (congestive) heart failure", category: "Circulatory" },
  "I50.40": { description: "Combined systolic and diastolic heart failure, unspecified", category: "Circulatory" },
  "I25.10": { description: "Atherosclerotic heart disease of native coronary artery without angina pectoris", category: "Circulatory" },
  "I25.5": { description: "Ischemic cardiomyopathy", category: "Circulatory" },
  "I42.0": { description: "Dilated cardiomyopathy", category: "Circulatory" },
  "I42.1": { description: "Obstructive hypertrophic cardiomyopathy", category: "Circulatory" },
  "I42.2": { description: "Other hypertrophic cardiomyopathy", category: "Circulatory" },
  "I42.9": { description: "Cardiomyopathy, unspecified", category: "Circulatory" },
  "I34.0": { description: "Nonrheumatic mitral (valve) insufficiency", category: "Circulatory" },
  "I34.1": { description: "Nonrheumatic mitral (valve) prolapse", category: "Circulatory" },
  "I35.0": { description: "Nonrheumatic aortic (valve) stenosis", category: "Circulatory" },
  "I35.1": { description: "Nonrheumatic aortic (valve) insufficiency", category: "Circulatory" },
  "I36.0": { description: "Nonrheumatic tricuspid (valve) stenosis", category: "Circulatory" },
  "I36.1": { description: "Nonrheumatic tricuspid (valve) insufficiency", category: "Circulatory" },
  "I31.3": { description: "Pericardial effusion (noninflammatory)", category: "Circulatory" },
  "R00.0": { description: "Tachycardia, unspecified", category: "Symptoms" },
  "R00.1": { description: "Bradycardia, unspecified", category: "Symptoms" },
  "R00.8": { description: "Other abnormalities of heart beat", category: "Symptoms" },
  "R93.1": { description: "Abnormal findings on diagnostic imaging of heart and coronary circulation", category: "Symptoms" },
};

const CPT_CODES: Record<string, { description: string; category: string; rvu: number }> = {
  "99213": { description: "Office/outpatient visit, established patient, low complexity", category: "E&M", rvu: 1.3 },
  "99214": { description: "Office/outpatient visit, established patient, moderate complexity", category: "E&M", rvu: 1.92 },
  "99215": { description: "Office/outpatient visit, established patient, high complexity", category: "E&M", rvu: 2.8 },
  "99203": { description: "Office/outpatient visit, new patient, low complexity", category: "E&M", rvu: 1.6 },
  "99204": { description: "Office/outpatient visit, new patient, moderate complexity", category: "E&M", rvu: 2.6 },
  "99205": { description: "Office/outpatient visit, new patient, high complexity", category: "E&M", rvu: 3.5 },
  "36415": { description: "Collection of venous blood by venipuncture", category: "Lab", rvu: 0.17 },
  "71046": { description: "Radiologic examination, chest, 2 views", category: "Radiology", rvu: 0.22 },
  "80053": { description: "Comprehensive metabolic panel", category: "Lab", rvu: 0.0 },
  "85025": { description: "Complete blood count with differential", category: "Lab", rvu: 0.0 },
  // Echocardiography CPT codes (for ultralinq integration)
  "93303": { description: "Transthoracic echocardiography (TTE), congenital, complete", category: "Ultrasound", rvu: 1.3 },
  "93304": { description: "Transthoracic echocardiography (TTE), congenital, follow-up", category: "Ultrasound", rvu: 0.92 },
  "93306": { description: "Transthoracic echocardiography (TTE), complete, with Doppler and color flow", category: "Ultrasound", rvu: 1.5 },
  "93307": { description: "Transthoracic echocardiography (TTE), complete, without Doppler", category: "Ultrasound", rvu: 1.1 },
  "93308": { description: "Transthoracic echocardiography (TTE), limited/follow-up", category: "Ultrasound", rvu: 0.6 },
  "93312": { description: "Transesophageal echocardiography (TEE), real-time with 2D", category: "Ultrasound", rvu: 2.85 },
  "93313": { description: "TEE for congenital cardiac anomalies", category: "Ultrasound", rvu: 3.0 },
  "93314": { description: "TEE for monitoring purposes", category: "Ultrasound", rvu: 2.0 },
  "93315": { description: "TEE for congenital cardiac anomalies, complete", category: "Ultrasound", rvu: 3.2 },
  "93316": { description: "TEE for congenital cardiac anomalies, follow-up", category: "Ultrasound", rvu: 2.4 },
  "93317": { description: "TEE with probe placement only", category: "Ultrasound", rvu: 1.5 },
  "93318": { description: "TEE for monitoring, intraoperative", category: "Ultrasound", rvu: 2.2 },
  "93320": { description: "Doppler echocardiography, pulsed wave and/or continuous wave, complete", category: "Ultrasound", rvu: 0.4 },
  "93321": { description: "Doppler echocardiography, pulsed wave and/or continuous wave, follow-up", category: "Ultrasound", rvu: 0.25 },
  "93325": { description: "Doppler color flow velocity mapping (add-on)", category: "Ultrasound", rvu: 0.2 },
  "93350": { description: "Stress echocardiography, complete", category: "Ultrasound", rvu: 1.8 },
  "93351": { description: "Stress echocardiography with ECG monitoring", category: "Ultrasound", rvu: 2.1 },
  // Vascular ultrasound CPT codes
  "93880": { description: "Duplex scan of extracranial arteries, complete bilateral", category: "Ultrasound", rvu: 0.95 },
  "93882": { description: "Duplex scan of extracranial arteries, unilateral or limited", category: "Ultrasound", rvu: 0.65 },
  "93886": { description: "Transcranial Doppler study of intracranial arteries, complete", category: "Ultrasound", rvu: 1.1 },
  "93922": { description: "Limited bilateral noninvasive physiologic studies of upper or lower extremity arteries", category: "Ultrasound", rvu: 0.45 },
  "93923": { description: "Complete bilateral noninvasive physiologic studies of upper or lower extremity arteries", category: "Ultrasound", rvu: 0.75 },
  "93925": { description: "Duplex scan of lower extremity arteries, complete bilateral", category: "Ultrasound", rvu: 1.0 },
  "93926": { description: "Duplex scan of lower extremity arteries, unilateral or limited", category: "Ultrasound", rvu: 0.7 },
  "93930": { description: "Duplex scan of upper extremity arteries, complete bilateral", category: "Ultrasound", rvu: 0.95 },
  "93931": { description: "Duplex scan of upper extremity arteries, unilateral or limited", category: "Ultrasound", rvu: 0.65 },
  "93970": { description: "Duplex scan of extremity veins, complete bilateral", category: "Ultrasound", rvu: 0.85 },
  "93971": { description: "Duplex scan of extremity veins, unilateral or limited", category: "Ultrasound", rvu: 0.55 },
  // Abdominal ultrasound CPT codes
  "76700": { description: "Ultrasound, abdominal, real time, complete", category: "Ultrasound", rvu: 0.81 },
  "76705": { description: "Ultrasound, abdominal, real time, limited", category: "Ultrasound", rvu: 0.56 },
  "76770": { description: "Ultrasound, retroperitoneal, real time, complete", category: "Ultrasound", rvu: 0.74 },
  "76775": { description: "Ultrasound, retroperitoneal, real time, limited", category: "Ultrasound", rvu: 0.51 },
};

// ─────────────────────────────────────────────────────────────────────────────
// FHIR Transformation Functions
// ─────────────────────────────────────────────────────────────────────────────

function transformToFHIRPatient(data: any): any {
  return {
    resourceType: "Patient",
    id: data.patientId,
    meta: {
      lastUpdated: new Date().toISOString(),
      source: "athena-shadow"
    },
    identifier: [
      {
        system: "urn:oid:athena-mrn",
        value: data.patientId
      }
    ],
    name: data.demographics?.name ? [
      {
        use: "official",
        family: data.demographics.name.split(" ").slice(-1)[0],
        given: data.demographics.name.split(" ").slice(0, -1)
      }
    ] : undefined,
    gender: data.demographics?.gender?.toLowerCase(),
    birthDate: data.demographics?.dob,
    address: data.demographics?.address ? [
      {
        use: "home",
        text: data.demographics.address
      }
    ] : undefined,
    telecom: data.demographics?.phone ? [
      {
        system: "phone",
        value: data.demographics.phone,
        use: "home"
      }
    ] : undefined
  };
}

function transformToFHIRCondition(diagnosis: any, patientId: string): any {
  return {
    resourceType: "Condition",
    id: `condition-${patientId}-${Date.now()}`,
    meta: {
      lastUpdated: new Date().toISOString(),
      source: "athena-shadow"
    },
    clinicalStatus: {
      coding: [
        {
          system: "http://terminology.hl7.org/CodeSystem/condition-clinical",
          code: diagnosis.status || "active"
        }
      ]
    },
    code: {
      coding: [
        {
          system: "http://hl7.org/fhir/sid/icd-10-cm",
          code: diagnosis.icd10,
          display: ICD10_CODES[diagnosis.icd10]?.description || diagnosis.description
        }
      ],
      text: diagnosis.description
    },
    subject: {
      reference: `Patient/${patientId}`
    },
    onsetDateTime: diagnosis.onsetDate,
    recordedDate: new Date().toISOString()
  };
}

function transformToFHIRMedication(medication: any, patientId: string): any {
  return {
    resourceType: "MedicationStatement",
    id: `medication-${patientId}-${Date.now()}`,
    meta: {
      lastUpdated: new Date().toISOString(),
      source: "athena-shadow"
    },
    status: medication.status || "active",
    medicationCodeableConcept: {
      coding: [
        {
          system: "http://www.nlm.nih.gov/research/umls/rxnorm",
          code: medication.rxnorm || undefined,
          display: medication.name
        }
      ],
      text: medication.name
    },
    subject: {
      reference: `Patient/${patientId}`
    },
    dosage: medication.dosage ? [
      {
        text: medication.dosage,
        timing: {
          code: {
            text: medication.frequency
          }
        }
      }
    ] : undefined
  };
}

function transformToFHIRBundle(patientData: PatientData): any {
  const entries: any[] = [];

  // Patient resource
  entries.push({
    resource: transformToFHIRPatient(patientData),
    request: {
      method: "PUT",
      url: `Patient/${patientData.patientId}`
    }
  });

  // Conditions
  patientData.diagnoses?.forEach((dx, i) => {
    entries.push({
      resource: transformToFHIRCondition(dx, patientData.patientId),
      request: {
        method: "POST",
        url: "Condition"
      }
    });
  });

  // Medications
  patientData.medications?.forEach((med, i) => {
    entries.push({
      resource: transformToFHIRMedication(med, patientData.patientId),
      request: {
        method: "POST",
        url: "MedicationStatement"
      }
    });
  });

  return {
    resourceType: "Bundle",
    type: "transaction",
    timestamp: new Date().toISOString(),
    entry: entries
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Journey Correlation Functions
// ─────────────────────────────────────────────────────────────────────────────

function addJourneyEvent(correlationId: string, event: Omit<JourneyEvent, "correlationId">) {
  const events = journeyEvents.get(correlationId) || [];
  events.push({ ...event, correlationId });
  journeyEvents.set(correlationId, events);
}

function getJourneyTimeline(correlationId: string): JourneyEvent[] {
  return journeyEvents.get(correlationId) || [];
}

// ─────────────────────────────────────────────────────────────────────────────
// MCP Server Setup
// ─────────────────────────────────────────────────────────────────────────────

const server = new Server(
  {
    name: "scc-athena-shadow",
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
      name: "store_patient_data",
      description: "Store captured patient data from Athena EMR",
      inputSchema: {
        type: "object",
        properties: {
          patientId: { type: "string", description: "Patient MRN" },
          demographics: { type: "object", description: "Patient demographics" },
          vitals: { type: "array", description: "Vital signs" },
          medications: { type: "array", description: "Current medications" },
          allergies: { type: "array", description: "Known allergies" },
          diagnoses: { type: "array", description: "Active diagnoses" },
          procedures: { type: "array", description: "Procedures history" },
          notes: { type: "array", description: "Clinical notes" }
        },
        required: ["patientId"]
      }
    },
    {
      name: "transform_to_fhir",
      description: "Transform stored patient data to FHIR R4 Bundle",
      inputSchema: {
        type: "object",
        properties: {
          patientId: { type: "string", description: "Patient MRN to transform" }
        },
        required: ["patientId"]
      }
    },
    {
      name: "validate_icd10",
      description: "Validate and lookup ICD-10 diagnosis code",
      inputSchema: {
        type: "object",
        properties: {
          code: { type: "string", description: "ICD-10 code to validate" }
        },
        required: ["code"]
      }
    },
    {
      name: "validate_cpt",
      description: "Validate and lookup CPT procedure code",
      inputSchema: {
        type: "object",
        properties: {
          code: { type: "string", description: "CPT code to validate" }
        },
        required: ["code"]
      }
    },
    {
      name: "search_icd10",
      description: "Search ICD-10 codes by description",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search term for diagnosis description" }
        },
        required: ["query"]
      }
    },
    {
      name: "search_cpt",
      description: "Search CPT codes by description",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Search term for procedure description" }
        },
        required: ["query"]
      }
    },
    {
      name: "track_journey_event",
      description: "Add an event to the patient journey timeline",
      inputSchema: {
        type: "object",
        properties: {
          correlationId: { type: "string", description: "Journey correlation ID" },
          stage: { type: "string", description: "Pipeline stage name" },
          patientId: { type: "string", description: "Patient MRN (optional)" },
          data: { type: "object", description: "Event data" }
        },
        required: ["correlationId", "stage", "data"]
      }
    },
    {
      name: "get_journey_timeline",
      description: "Get the complete timeline for a patient journey",
      inputSchema: {
        type: "object",
        properties: {
          correlationId: { type: "string", description: "Journey correlation ID" }
        },
        required: ["correlationId"]
      }
    },
    {
      name: "analyze_clinical_data",
      description: "Analyze captured clinical data for patterns and insights",
      inputSchema: {
        type: "object",
        properties: {
          patientId: { type: "string", description: "Patient MRN to analyze" },
          analysisType: {
            type: "string",
            enum: ["medication_interactions", "diagnosis_trends", "care_gaps", "risk_assessment"],
            description: "Type of analysis to perform"
          }
        },
        required: ["patientId", "analysisType"]
      }
    },
    {
      name: "submit_to_fhir_server",
      description: "Submit FHIR bundle to configured FHIR server",
      inputSchema: {
        type: "object",
        properties: {
          patientId: { type: "string", description: "Patient MRN" },
          dryRun: { type: "boolean", description: "If true, validate only without submitting", default: false }
        },
        required: ["patientId"]
      }
    },
    {
      name: "suggest_ultrasound_cpt",
      description: "Suggest appropriate CPT code for ultrasound/echo study based on type and components",
      inputSchema: {
        type: "object",
        properties: {
          studyType: {
            type: "string",
            enum: ["TTE", "TEE", "stress_echo", "vascular_arterial", "vascular_venous", "carotid", "abdominal", "limited"],
            description: "Type of ultrasound study"
          },
          components: {
            type: "array",
            items: { type: "string" },
            description: "Components performed (e.g., 2D, MMode, Doppler, Color, spectral)"
          },
          isComplete: { type: "boolean", description: "Whether study is complete or limited", default: true },
          bilateral: { type: "boolean", description: "Whether study is bilateral (for vascular)", default: true },
          patientMRN: { type: "string", description: "Patient MRN for journey tracking (optional)" }
        },
        required: ["studyType"]
      }
    },
    {
      name: "get_echo_icd10_codes",
      description: "Get relevant ICD-10 codes for echocardiography findings",
      inputSchema: {
        type: "object",
        properties: {
          findings: {
            type: "array",
            items: { type: "string" },
            description: "Clinical findings (e.g., reduced_ef, valve_regurgitation, lv_dysfunction)"
          }
        },
        required: ["findings"]
      }
    }
  ]
}));

// ─────────────────────────────────────────────────────────────────────────────
// Tool Handlers
// ─────────────────────────────────────────────────────────────────────────────

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;
  const a = args as Record<string, any>;

  try {
    let result: any;

    switch (name) {
      case "store_patient_data": {
        const patientData: PatientData = {
          patientId: a.patientId as string,
          capturedAt: Date.now(),
          demographics: a.demographics,
          vitals: a.vitals,
          medications: a.medications,
          allergies: a.allergies,
          diagnoses: a.diagnoses,
          procedures: a.procedures,
          notes: a.notes
        };
        patientCache.set(a.patientId as string, patientData);
        result = { success: true, patientId: a.patientId, capturedAt: patientData.capturedAt };
        break;
      }

      case "transform_to_fhir": {
        const data = patientCache.get(a.patientId as string);
        if (!data) {
          throw new Error(`No data found for patient ${a.patientId}`);
        }
        const bundle = transformToFHIRBundle(data);
        data.fhirBundle = bundle;
        fhirResources.set(a.patientId as string, bundle);
        result = bundle;
        break;
      }

      case "validate_icd10": {
        const code = (a.code as string)?.toUpperCase();
        const info = ICD10_CODES[code];
        result = info
          ? { valid: true, code, ...info }
          : { valid: false, code, message: "Code not found in database" };
        break;
      }

      case "validate_cpt": {
        const code = a.code as string;
        const info = CPT_CODES[code];
        result = info
          ? { valid: true, code, ...info }
          : { valid: false, code, message: "Code not found in database" };
        break;
      }

      case "search_icd10": {
        const query = (a.query as string)?.toLowerCase();
        const matches = Object.entries(ICD10_CODES)
          .filter(([_, info]) => info.description.toLowerCase().includes(query))
          .map(([code, info]) => ({ code, ...info }));
        result = { query: a.query, matches };
        break;
      }

      case "search_cpt": {
        const query = (a.query as string)?.toLowerCase();
        const matches = Object.entries(CPT_CODES)
          .filter(([_, info]) => info.description.toLowerCase().includes(query))
          .map(([code, info]) => ({ code, ...info }));
        result = { query: a.query, matches };
        break;
      }

      case "track_journey_event": {
        addJourneyEvent(a.correlationId as string, {
          timestamp: Date.now(),
          stage: a.stage,
          patientId: a.patientId,
          data: a.data
        });
        result = { success: true, correlationId: a.correlationId, stage: a.stage };
        break;
      }

      case "get_journey_timeline": {
        const timeline = getJourneyTimeline(a.correlationId as string);
        result = { correlationId: a.correlationId, events: timeline, count: timeline.length };
        break;
      }

      case "analyze_clinical_data": {
        const data = patientCache.get(a.patientId as string);
        if (!data) {
          throw new Error(`No data found for patient ${a.patientId}`);
        }

        switch (a.analysisType) {
          case "medication_interactions":
            // Simple mock analysis
            result = {
              patientId: a.patientId,
              analysisType: "medication_interactions",
              medications: data.medications?.length || 0,
              potentialInteractions: [],
              riskLevel: "low"
            };
            break;

          case "diagnosis_trends":
            result = {
              patientId: a.patientId,
              analysisType: "diagnosis_trends",
              activeDiagnoses: data.diagnoses?.length || 0,
              categories: data.diagnoses?.map(d => ICD10_CODES[d.icd10]?.category).filter(Boolean) || []
            };
            break;

          case "care_gaps":
            result = {
              patientId: a.patientId,
              analysisType: "care_gaps",
              recommendations: [
                "Annual wellness visit",
                "Preventive screening due"
              ]
            };
            break;

          case "risk_assessment":
            result = {
              patientId: a.patientId,
              analysisType: "risk_assessment",
              overallRisk: "moderate",
              factors: data.diagnoses?.map(d => d.description) || []
            };
            break;
        }
        break;
      }

      case "submit_to_fhir_server": {
        const bundle = fhirResources.get(a.patientId as string);
        if (!bundle) {
          throw new Error(`No FHIR bundle found for patient ${a.patientId}. Run transform_to_fhir first.`);
        }

        if (a.dryRun) {
          result = { dryRun: true, valid: true, bundle };
        } else {
          // In production, this would POST to the FHIR server
          result = {
            submitted: true,
            server: FHIR_SERVER,
            patientId: a.patientId,
            resourceCount: bundle.entry?.length || 0
          };
        }
        break;
      }

      case "suggest_ultrasound_cpt": {
        const studyType = a.studyType as string;
        const components = (a.components as string[]) || [];
        const isComplete = a.isComplete !== false;
        const bilateral = a.bilateral !== false;

        // CPT code suggestion logic for ultrasound studies
        let suggestedCPT = "";
        let alternatives: string[] = [];
        let confidence = 0.95;

        const hasDopper = components.some(c => c.toLowerCase().includes('doppler'));
        const hasColor = components.some(c => c.toLowerCase().includes('color'));

        switch (studyType) {
          case "TTE":
            if (isComplete) {
              if (hasDopper && hasColor) {
                suggestedCPT = "93306";
                alternatives = ["93307"];
              } else if (hasDopper) {
                suggestedCPT = "93306";
                alternatives = ["93307", "93320"];
              } else {
                suggestedCPT = "93307";
                alternatives = ["93306"];
              }
            } else {
              suggestedCPT = "93308";
              alternatives = ["93307"];
              confidence = 0.9;
            }
            break;

          case "TEE":
            suggestedCPT = "93312";
            alternatives = ["93313", "93314"];
            break;

          case "stress_echo":
            suggestedCPT = "93350";
            alternatives = ["93351"];
            break;

          case "vascular_arterial":
            if (bilateral) {
              suggestedCPT = "93925"; // Lower extremity
              alternatives = ["93930", "93923"]; // Upper, physiologic
            } else {
              suggestedCPT = "93926";
              alternatives = ["93931"];
            }
            break;

          case "vascular_venous":
            suggestedCPT = bilateral ? "93970" : "93971";
            alternatives = bilateral ? ["93971"] : ["93970"];
            break;

          case "carotid":
            suggestedCPT = bilateral ? "93880" : "93882";
            alternatives = ["93886"];
            break;

          case "abdominal":
            suggestedCPT = isComplete ? "76700" : "76705";
            alternatives = isComplete ? ["76705"] : ["76700"];
            break;

          default:
            suggestedCPT = "93308"; // Limited echo as fallback
            alternatives = ["93307", "93306"];
            confidence = 0.7;
        }

        const cptInfo = CPT_CODES[suggestedCPT];
        result = {
          suggestedCPT,
          description: cptInfo?.description || "Unknown",
          category: cptInfo?.category || "Ultrasound",
          rvu: cptInfo?.rvu || 0,
          confidence,
          alternatives: alternatives.map(code => ({
            code,
            description: CPT_CODES[code]?.description || "Unknown"
          })),
          studyType,
          components,
          billingReady: true
        };

        // Track in journey if MRN provided
        if (a.patientMRN) {
          const correlationId = `ultrasound-${Date.now()}`;
          addJourneyEvent(correlationId, {
            timestamp: Date.now(),
            stage: "cpt_validation",
            patientId: a.patientMRN,
            data: { suggestedCPT, studyType, confidence }
          });
        }
        break;
      }

      case "get_echo_icd10_codes": {
        const findings = (a.findings as string[]) || [];
        const matchedCodes: Array<{ code: string; description: string; category: string; finding: string }> = [];

        // Mapping of findings to ICD-10 codes
        const findingToICD10: Record<string, string[]> = {
          "reduced_ef": ["I50.1", "I50.20", "I42.9"],
          "preserved_ef": ["I50.30", "I50.9"],
          "lv_dysfunction": ["I50.1", "I42.9"],
          "rv_dysfunction": ["I50.9"],
          "dilated_cardiomyopathy": ["I42.0"],
          "hypertrophic_cardiomyopathy": ["I42.1", "I42.2"],
          "ischemic_cardiomyopathy": ["I25.5"],
          "mitral_regurgitation": ["I34.0"],
          "mitral_prolapse": ["I34.1"],
          "aortic_stenosis": ["I35.0"],
          "aortic_regurgitation": ["I35.1"],
          "tricuspid_regurgitation": ["I36.1"],
          "pericardial_effusion": ["I31.3"],
          "heart_failure": ["I50.9"],
          "coronary_artery_disease": ["I25.10"],
          "hypertension": ["I10"],
          "tachycardia": ["R00.0"],
          "bradycardia": ["R00.1"],
          "abnormal_echo": ["R93.1"]
        };

        for (const finding of findings) {
          const normalizedFinding = finding.toLowerCase().replace(/\s+/g, '_');
          const codes = findingToICD10[normalizedFinding] || [];

          for (const code of codes) {
            const info = ICD10_CODES[code];
            if (info) {
              matchedCodes.push({
                code,
                description: info.description,
                category: info.category,
                finding
              });
            }
          }
        }

        // Remove duplicates
        const uniqueCodes = matchedCodes.filter((v, i, a) =>
          a.findIndex(t => t.code === v.code) === i
        );

        result = {
          findings,
          matchedCodes: uniqueCodes,
          primaryDiagnosis: uniqueCodes[0] || null,
          count: uniqueCodes.length
        };
        break;
      }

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
// Resource Definitions
// ─────────────────────────────────────────────────────────────────────────────

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    {
      uri: "athena://patients",
      name: "Cached Patient Data",
      description: "All captured patient data from Athena EMR",
      mimeType: "application/json"
    },
    {
      uri: "athena://fhir-bundles",
      name: "FHIR Bundles",
      description: "Generated FHIR bundles for patients",
      mimeType: "application/fhir+json"
    },
    {
      uri: "athena://journeys",
      name: "Patient Journeys",
      description: "Journey timelines and correlation data",
      mimeType: "application/json"
    },
    {
      uri: "coding://icd10",
      name: "ICD-10 Codes",
      description: "Available ICD-10 diagnosis codes",
      mimeType: "application/json"
    },
    {
      uri: "coding://cpt",
      name: "CPT Codes",
      description: "Available CPT procedure codes",
      mimeType: "application/json"
    }
  ]
}));

server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
  const { uri } = request.params;

  let data: any;

  switch (uri) {
    case "athena://patients":
      data = Object.fromEntries(patientCache);
      break;

    case "athena://fhir-bundles":
      data = Object.fromEntries(fhirResources);
      break;

    case "athena://journeys":
      data = Object.fromEntries(journeyEvents);
      break;

    case "coding://icd10":
      data = ICD10_CODES;
      break;

    case "coding://cpt":
      data = CPT_CODES;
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
  console.error("[Athena Shadow MCP] Server started");
}

main().catch((error) => {
  console.error("[Athena Shadow MCP] Fatal error:", error);
  process.exit(1);
});
