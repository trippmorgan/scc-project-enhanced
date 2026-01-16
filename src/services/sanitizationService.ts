// src/services/sanitizationService.ts
import { DebugEvent } from '../shared/types';

/**
 * PHI/PII Keys that must be scrubbed before sending data to external AI services.
 * Based on HIPAA Safe Harbor de-identification standards where applicable to telemetry.
 */
const SENSITIVE_KEYS = [
  'mrn',
  'patientName',
  'patient_name',
  'physician',
  'physicianName',
  'ssn',
  'dob',
  'date_of_birth',
  'address',
  'phone',
  'email',
  'insuranceId',
  'social_security',
  'drivers_license'
];

/**
 * Recursively scrubs sensitive data from an object or array.
 */
export function scrubPHI(data: any): any {
  if (data === null || data === undefined) return data;

  if (Array.isArray(data)) {
    return data.map(item => scrubPHI(item));
  }

  if (typeof data === 'object') {
    const scrubbed: any = {};
    for (const key in data) {
      if (SENSITIVE_KEYS.some(s => key.toLowerCase().includes(s.toLowerCase()))) {
        scrubbed[key] = '[REDACTED_PHI]';
      } else {
        scrubbed[key] = scrubPHI(data[key]);
      }
    }
    return scrubbed;
  }

  return data;
}

/**
 * Specifically scrubs a DebugEvent, ensuring the payload and metadata are safe.
 */
export function scrubEventForAI(event: DebugEvent): Partial<DebugEvent> {
  const scrubbed = { ...event };
  
  // Remove correlation details that might contain PII
  if (scrubbed.correlation) {
    scrubbed.correlation = scrubPHI(scrubbed.correlation);
  }

  // Scrub payload which is the primary source of PII in telemetry
  if (scrubbed.payload) {
    scrubbed.payload = scrubPHI(scrubbed.payload);
  }

  // Ensure metadata is also clean
  if ((scrubbed as any).metadata) {
    (scrubbed as any).metadata = scrubPHI((scrubbed as any).metadata);
  }

  return scrubbed;
}
