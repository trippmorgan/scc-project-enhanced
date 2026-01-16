// ═══════════════════════════════════════════════════════════════════════════════
// MCP BROWSER BRIDGE - Chrome Extension Handler
// ═══════════════════════════════════════════════════════════════════════════════
// Connects to MCP browser-bridge server via WebSocket
// Implements browser automation commands for Claude Code integration
// ═══════════════════════════════════════════════════════════════════════════════

const MCP_BRIDGE_PORT = 8080;
const MCP_BRIDGE_URL = `ws://localhost:${MCP_BRIDGE_PORT}`;
const EXTENSION_ID = chrome.runtime.id;

let mcpSocket = null;
let reconnectAttempts = 0;
const MAX_RECONNECT_ATTEMPTS = 10;
const RECONNECT_DELAY = 3000;

// Console log capture
const capturedConsoleLogs = [];
const MAX_CONSOLE_LOGS = 100;

// ─────────────────────────────────────────────────────────────────────────────
// WebSocket Connection to MCP Bridge
// ─────────────────────────────────────────────────────────────────────────────

function connectToMCPBridge() {
  if (mcpSocket && mcpSocket.readyState === WebSocket.OPEN) {
    return;
  }

  try {
    mcpSocket = new WebSocket(MCP_BRIDGE_URL);

    mcpSocket.onopen = () => {
      console.log('[MCP Bridge] Connected to browser-bridge server');
      reconnectAttempts = 0;

      // Send identification
      mcpSocket.send(JSON.stringify({
        type: 'identify',
        extensionId: EXTENSION_ID,
        version: chrome.runtime.getManifest().version
      }));
    };

    mcpSocket.onmessage = async (event) => {
      try {
        const message = JSON.parse(event.data);
        await handleMCPCommand(message);
      } catch (e) {
        console.error('[MCP Bridge] Failed to handle message:', e);
      }
    };

    mcpSocket.onclose = () => {
      console.log('[MCP Bridge] Disconnected from server');
      mcpSocket = null;
      scheduleReconnect();
    };

    mcpSocket.onerror = (error) => {
      console.error('[MCP Bridge] WebSocket error:', error);
    };
  } catch (e) {
    console.error('[MCP Bridge] Failed to connect:', e);
    scheduleReconnect();
  }
}

function scheduleReconnect() {
  if (reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
    reconnectAttempts++;
    console.log(`[MCP Bridge] Reconnecting in ${RECONNECT_DELAY}ms (attempt ${reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})`);
    setTimeout(connectToMCPBridge, RECONNECT_DELAY);
  } else {
    console.log('[MCP Bridge] Max reconnection attempts reached. Waiting for manual trigger.');
  }
}

function sendToMCPBridge(message) {
  if (mcpSocket && mcpSocket.readyState === WebSocket.OPEN) {
    mcpSocket.send(JSON.stringify(message));
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// MCP Command Handlers
// ─────────────────────────────────────────────────────────────────────────────

async function handleMCPCommand(message) {
  const { requestId, type, ...params } = message;

  try {
    let result;

    switch (type) {
      case 'navigate':
        result = await handleNavigate(params);
        break;

      case 'click':
        result = await handleClick(params);
        break;

      case 'type':
        result = await handleType(params);
        break;

      case 'screenshot':
        result = await handleScreenshot(params);
        break;

      case 'get_dom':
        result = await handleGetDOM(params);
        break;

      case 'get_console':
        result = handleGetConsole(params);
        break;

      case 'execute_script':
        result = await handleExecuteScript(params);
        break;

      case 'get_tabs':
        result = await handleGetTabs();
        break;

      case 'athena_capture':
        result = await handleAthenaCapturePatient(params);
        break;

      case 'athena_search':
        result = await handleAthenaSearch(params);
        break;

      case 'athena_navigate_chart':
        result = await handleAthenaNavigateChart(params);
        break;

      default:
        throw new Error(`Unknown command type: ${type}`);
    }

    sendToMCPBridge({ requestId, type: 'response', data: result });
  } catch (error) {
    sendToMCPBridge({
      requestId,
      type: 'response',
      error: error.message || String(error)
    });
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Browser Automation Handlers
// ─────────────────────────────────────────────────────────────────────────────

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function getTabById(tabId) {
  if (tabId) {
    return await chrome.tabs.get(tabId);
  }
  return await getActiveTab();
}

async function handleNavigate({ url, tabId, waitForLoad }) {
  const tab = await getTabById(tabId);

  if (waitForLoad) {
    return new Promise((resolve) => {
      const listener = (updatedTabId, changeInfo) => {
        if (updatedTabId === tab.id && changeInfo.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(listener);
          resolve({ success: true, tabId: tab.id, url });
        }
      };
      chrome.tabs.onUpdated.addListener(listener);
      chrome.tabs.update(tab.id, { url });
    });
  } else {
    await chrome.tabs.update(tab.id, { url });
    return { success: true, tabId: tab.id, url };
  }
}

async function handleClick({ selector, tabId, waitForNavigation }) {
  const tab = await getTabById(tabId);

  const result = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: (sel) => {
      const element = document.querySelector(sel);
      if (!element) {
        return { success: false, error: `Element not found: ${sel}` };
      }
      element.click();
      return { success: true, selector: sel };
    },
    args: [selector]
  });

  if (waitForNavigation) {
    await new Promise((resolve) => {
      const listener = (updatedTabId, changeInfo) => {
        if (updatedTabId === tab.id && changeInfo.status === 'complete') {
          chrome.tabs.onUpdated.removeListener(listener);
          resolve();
        }
      };
      chrome.tabs.onUpdated.addListener(listener);
      setTimeout(() => {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }, 10000);
    });
  }

  return result[0]?.result || { success: false, error: 'Script execution failed' };
}

async function handleType({ selector, text, tabId, clearFirst }) {
  const tab = await getTabById(tabId);

  const result = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: (sel, txt, clear) => {
      const element = document.querySelector(sel);
      if (!element) {
        return { success: false, error: `Element not found: ${sel}` };
      }
      if (clear) {
        element.value = '';
      }
      element.value = txt;
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return { success: true, selector: sel, text: txt };
    },
    args: [selector, text, clearFirst]
  });

  return result[0]?.result || { success: false, error: 'Script execution failed' };
}

async function handleScreenshot({ tabId, selector, format }) {
  const tab = await getTabById(tabId);

  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
    format: format || 'png'
  });

  if (selector) {
    // Crop to element - would need more complex implementation
    // For now, return full page screenshot
    return { success: true, screenshot: dataUrl, fullPage: true };
  }

  return { success: true, screenshot: dataUrl };
}

async function handleGetDOM({ tabId, selector, includeStyles }) {
  const tab = await getTabById(tabId);

  const result = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: (sel, styles) => {
      const target = sel ? document.querySelector(sel) : document.documentElement;
      if (!target) {
        return { success: false, error: `Element not found: ${sel}` };
      }

      const data = {
        url: window.location.href,
        title: document.title,
        html: target.outerHTML,
        text: target.innerText,
        selector: sel || 'html'
      };

      if (styles) {
        data.computedStyle = window.getComputedStyle(target);
      }

      return { success: true, ...data };
    },
    args: [selector, includeStyles]
  });

  return result[0]?.result || { success: false, error: 'Script execution failed' };
}

function handleGetConsole({ level, limit }) {
  let logs = [...capturedConsoleLogs];

  if (level && level !== 'all') {
    logs = logs.filter(log => log.level === level);
  }

  return {
    success: true,
    logs: logs.slice(-(limit || 50)),
    total: logs.length
  };
}

async function handleExecuteScript({ script, tabId }) {
  const tab = await getTabById(tabId);

  const result = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: new Function(`return (async () => { ${script} })()`)
  });

  return {
    success: true,
    result: result[0]?.result
  };
}

async function handleGetTabs() {
  const tabs = await chrome.tabs.query({});
  return {
    success: true,
    tabs: tabs.map(tab => ({
      id: tab.id,
      url: tab.url,
      title: tab.title,
      active: tab.active,
      windowId: tab.windowId
    }))
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Athena EMR Specific Handlers
// ─────────────────────────────────────────────────────────────────────────────

async function handleAthenaCapturePatient({ patientId, dataTypes, tabId }) {
  const tab = await getTabById(tabId);

  const result = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: (pid, types) => {
      const data = {
        patientId: pid,
        capturedAt: Date.now(),
        url: window.location.href
      };

      const captureAll = types.includes('all');

      // Demographics
      if (captureAll || types.includes('demographics')) {
        const nameEl = document.querySelector('[data-patient-name], .patient-name, #patientName');
        const dobEl = document.querySelector('[data-patient-dob], .patient-dob, #patientDOB');
        const genderEl = document.querySelector('[data-patient-gender], .patient-gender');
        const mrnEl = document.querySelector('[data-patient-mrn], .patient-mrn, #patientMRN');

        data.demographics = {
          name: nameEl?.textContent?.trim(),
          dob: dobEl?.textContent?.trim(),
          gender: genderEl?.textContent?.trim(),
          mrn: mrnEl?.textContent?.trim() || pid
        };
      }

      // Vitals
      if (captureAll || types.includes('vitals')) {
        const vitalsRows = document.querySelectorAll('.vitals-row, [data-vitals], .vital-sign');
        data.vitals = Array.from(vitalsRows).map(row => ({
          name: row.querySelector('.vital-name, [data-vital-name]')?.textContent?.trim(),
          value: row.querySelector('.vital-value, [data-vital-value]')?.textContent?.trim(),
          date: row.querySelector('.vital-date, [data-vital-date]')?.textContent?.trim()
        })).filter(v => v.name);
      }

      // Medications
      if (captureAll || types.includes('medications')) {
        const medRows = document.querySelectorAll('.medication-row, [data-medication], .medication-item');
        data.medications = Array.from(medRows).map(row => ({
          name: row.querySelector('.med-name, [data-med-name]')?.textContent?.trim(),
          dosage: row.querySelector('.med-dosage, [data-med-dosage]')?.textContent?.trim(),
          frequency: row.querySelector('.med-frequency, [data-med-frequency]')?.textContent?.trim(),
          status: row.querySelector('.med-status, [data-med-status]')?.textContent?.trim() || 'active'
        })).filter(m => m.name);
      }

      // Allergies
      if (captureAll || types.includes('allergies')) {
        const allergyRows = document.querySelectorAll('.allergy-row, [data-allergy], .allergy-item');
        data.allergies = Array.from(allergyRows).map(row => ({
          allergen: row.querySelector('.allergen-name, [data-allergen]')?.textContent?.trim(),
          reaction: row.querySelector('.allergen-reaction, [data-reaction]')?.textContent?.trim(),
          severity: row.querySelector('.allergen-severity, [data-severity]')?.textContent?.trim()
        })).filter(a => a.allergen);
      }

      // Diagnoses
      if (captureAll || types.includes('diagnoses')) {
        const dxRows = document.querySelectorAll('.diagnosis-row, [data-diagnosis], .problem-item');
        data.diagnoses = Array.from(dxRows).map(row => ({
          description: row.querySelector('.dx-name, [data-dx-name]')?.textContent?.trim(),
          icd10: row.querySelector('.dx-code, [data-dx-code]')?.textContent?.trim(),
          status: row.querySelector('.dx-status, [data-dx-status]')?.textContent?.trim() || 'active',
          onsetDate: row.querySelector('.dx-onset, [data-dx-onset]')?.textContent?.trim()
        })).filter(d => d.description);
      }

      // Procedures
      if (captureAll || types.includes('procedures')) {
        const procRows = document.querySelectorAll('.procedure-row, [data-procedure], .procedure-item');
        data.procedures = Array.from(procRows).map(row => ({
          name: row.querySelector('.proc-name, [data-proc-name]')?.textContent?.trim(),
          cpt: row.querySelector('.proc-code, [data-proc-code]')?.textContent?.trim(),
          date: row.querySelector('.proc-date, [data-proc-date]')?.textContent?.trim()
        })).filter(p => p.name);
      }

      // Clinical Notes
      if (captureAll || types.includes('notes')) {
        const noteEls = document.querySelectorAll('.clinical-note, [data-note], .note-content');
        data.notes = Array.from(noteEls).slice(0, 5).map(note => ({
          type: note.getAttribute('data-note-type') || 'unknown',
          date: note.querySelector('.note-date, [data-note-date]')?.textContent?.trim(),
          content: note.textContent?.trim().slice(0, 1000)
        })).filter(n => n.content);
      }

      return { success: true, data };
    },
    args: [patientId, dataTypes]
  });

  const capturedData = result[0]?.result;

  // Forward to Claude Team Hub
  if (capturedData?.success) {
    sendToMCPBridge({
      type: 'athena_patient_data',
      data: capturedData.data
    });
  }

  return capturedData || { success: false, error: 'Script execution failed' };
}

async function handleAthenaSearch({ searchTerm, tabId }) {
  const tab = await getTabById(tabId);

  const result = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: (term) => {
      // Try to find and fill search input
      const searchInputs = [
        document.querySelector('#patientSearch'),
        document.querySelector('[data-patient-search]'),
        document.querySelector('input[placeholder*="patient"]'),
        document.querySelector('input[placeholder*="search"]'),
        document.querySelector('.patient-search-input')
      ].filter(Boolean);

      const searchInput = searchInputs[0];
      if (!searchInput) {
        return { success: false, error: 'Search input not found' };
      }

      searchInput.value = term;
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));

      // Try to trigger search
      const searchButton = document.querySelector(
        'button[type="submit"], .search-button, [data-search-submit]'
      );
      if (searchButton) {
        searchButton.click();
      } else {
        searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      }

      return { success: true, searchTerm: term };
    },
    args: [searchTerm]
  });

  return result[0]?.result || { success: false, error: 'Script execution failed' };
}

async function handleAthenaNavigateChart({ section, patientId, tabId }) {
  const tab = await getTabById(tabId);

  const sectionSelectors = {
    summary: '[data-section="summary"], .chart-summary, #summary-tab',
    encounters: '[data-section="encounters"], .encounters-tab, #encounters-tab',
    medications: '[data-section="medications"], .medications-tab, #medications-tab',
    allergies: '[data-section="allergies"], .allergies-tab, #allergies-tab',
    problems: '[data-section="problems"], .problems-tab, #problems-tab',
    vitals: '[data-section="vitals"], .vitals-tab, #vitals-tab',
    labs: '[data-section="labs"], .labs-tab, #labs-tab',
    imaging: '[data-section="imaging"], .imaging-tab, #imaging-tab',
    documents: '[data-section="documents"], .documents-tab, #documents-tab',
    orders: '[data-section="orders"], .orders-tab, #orders-tab'
  };

  const result = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    func: (selector) => {
      const element = document.querySelector(selector);
      if (!element) {
        return { success: false, error: `Section not found: ${selector}` };
      }
      element.click();
      return { success: true, navigated: true };
    },
    args: [sectionSelectors[section] || section]
  });

  return result[0]?.result || { success: false, error: 'Script execution failed' };
}

// ─────────────────────────────────────────────────────────────────────────────
// Console Log Capture
// ─────────────────────────────────────────────────────────────────────────────

chrome.debugger.onEvent.addListener((source, method, params) => {
  if (method === 'Runtime.consoleAPICalled') {
    const log = {
      level: params.type,
      message: params.args?.map(arg => arg.value || arg.description).join(' '),
      timestamp: Date.now(),
      tabId: source.tabId
    };
    capturedConsoleLogs.push(log);
    if (capturedConsoleLogs.length > MAX_CONSOLE_LOGS) {
      capturedConsoleLogs.shift();
    }
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// Initialize
// ─────────────────────────────────────────────────────────────────────────────

// Try to connect on load
setTimeout(connectToMCPBridge, 1000);

// Export for service worker
self.mcpBridge = {
  connect: connectToMCPBridge,
  send: sendToMCPBridge,
  isConnected: () => mcpSocket && mcpSocket.readyState === WebSocket.OPEN
};

console.log('[MCP Bridge] Module loaded');
