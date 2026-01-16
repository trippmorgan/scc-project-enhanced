// ═══════════════════════════════════════════════════════════════════════════════
// ADMIN DEBUG PANEL - Full Technical Detail View
// Raw event viewer, correlation explorer, and system diagnostics
// ═══════════════════════════════════════════════════════════════════════════════

import React, { useState, useMemo, useCallback } from 'react';
import {
  Terminal, Code, Database, Network, Bug, Activity,
  ChevronDown, ChevronRight, Copy, Check, Filter,
  Search, RefreshCw, Trash2, Download, Upload, X,
  Zap, Clock, AlertTriangle, GitBranch, Layers,
  BarChart2, Server, Cpu, HardDrive
} from 'lucide-react';
import {
  DebugEvent,
  Alert,
  PatientJourney,
  Prediction,
  SystemHealth,
  MedicalSystem,
  Severity,
  SYSTEM_STAGES
} from '../shared/types';

interface AdminDebugPanelProps {
  events: DebugEvent[];
  alerts: Alert[];
  journeys: PatientJourney[];
  predictions: Prediction[];
  systemHealth: SystemHealth[];
  onClearEvents?: () => void;
  onExportData?: () => void;
  onRefresh?: () => void;
}

type TabId = 'events' | 'correlation' | 'performance' | 'diagnostics';

const AdminDebugPanel: React.FC<AdminDebugPanelProps> = ({
  events,
  alerts,
  journeys,
  predictions,
  systemHealth,
  onClearEvents,
  onExportData,
  onRefresh
}) => {
  const [activeTab, setActiveTab] = useState<TabId>('events');
  const [expandedEvents, setExpandedEvents] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSystem, setSelectedSystem] = useState<MedicalSystem | 'all'>('all');
  const [selectedSeverity, setSelectedSeverity] = useState<Severity | 'all'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedCorrelation, setSelectedCorrelation] = useState<string | null>(null);
  const [showRawJson, setShowRawJson] = useState(false);

  // Filter events
  const filteredEvents = useMemo(() => {
    return events.filter(event => {
      if (selectedSystem !== 'all' && event.system !== selectedSystem) return false;
      if (searchQuery) {
        const query = searchQuery.toLowerCase();
        const searchable = JSON.stringify(event).toLowerCase();
        if (!searchable.includes(query)) return false;
      }
      return true;
    });
  }, [events, selectedSystem, searchQuery]);

  // Group events by correlation ID
  const correlationGroups = useMemo(() => {
    const groups = new Map<string, DebugEvent[]>();
    events.forEach(event => {
      const corrId = event.correlation?.correlationId || 'uncorrelated';
      if (!groups.has(corrId)) groups.set(corrId, []);
      groups.get(corrId)!.push(event);
    });
    return groups;
  }, [events]);

  // Performance metrics
  const performanceMetrics = useMemo(() => {
    const bySystem = new Map<MedicalSystem, { count: number; totalLatency: number; errors: number }>();
    
    events.forEach(event => {
      if (!bySystem.has(event.system)) {
        bySystem.set(event.system, { count: 0, totalLatency: 0, errors: 0 });
      }
      const metrics = bySystem.get(event.system)!;
      metrics.count++;
      if (event.latency) metrics.totalLatency += event.latency;
      if (event.status === 'FAILURE' || event.status === 'CRITICAL') metrics.errors++;
    });

    return bySystem;
  }, [events]);

  const toggleEventExpand = (id: string) => {
    setExpandedEvents(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const copyToClipboard = async (text: string, id: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const formatTimestamp = (ts: number) => {
    return new Date(ts).toISOString().replace('T', ' ').replace('Z', '');
  };

  const getSeverityColor = (status: DebugEvent['status']) => {
    if (status === 'CRITICAL') return 'text-rose-400';
    if (status === 'FAILURE') return 'text-orange-400';
    if (status === 'PENDING') return 'text-amber-400';
    if (status === 'SUCCESS' || (typeof status === 'number' && status < 400)) return 'text-emerald-400';
    return 'text-slate-400';
  };

  const tabs: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: 'events', label: 'Raw Events', icon: <Terminal className="w-4 h-4" /> },
    { id: 'correlation', label: 'Correlation Explorer', icon: <GitBranch className="w-4 h-4" /> },
    { id: 'performance', label: 'Performance', icon: <BarChart2 className="w-4 h-4" /> },
    { id: 'diagnostics', label: 'Diagnostics', icon: <Bug className="w-4 h-4" /> }
  ];

  return (
    <div className="flex flex-col h-full bg-slate-950 text-slate-300 font-mono text-xs">
      {/* Header */}
      <div className="flex items-center justify-between p-3 border-b border-slate-800 bg-slate-900/50">
        <div className="flex items-center gap-2">
          <Bug className="w-4 h-4 text-purple-400" />
          <span className="font-bold text-white uppercase tracking-wider text-[10px]">
            Admin Debug Panel
          </span>
          <span className="px-1.5 py-0.5 bg-purple-500/20 text-purple-400 rounded text-[9px] font-bold">
            VERBOSE
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={onRefresh}
            className="p-1.5 hover:bg-slate-800 rounded transition-colors"
            title="Refresh"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onExportData}
            className="p-1.5 hover:bg-slate-800 rounded transition-colors"
            title="Export Data"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onClearEvents}
            className="p-1.5 hover:bg-rose-500/20 hover:text-rose-400 rounded transition-colors"
            title="Clear Events"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-800">
        {tabs.map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 border-b-2 transition-colors ${
              activeTab === tab.id
                ? 'border-purple-500 text-purple-400 bg-purple-500/5'
                : 'border-transparent text-slate-500 hover:text-slate-300'
            }`}
          >
            {tab.icon}
            <span className="text-[10px] font-bold uppercase">{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="flex-1 overflow-hidden flex">
        {activeTab === 'events' && (
          <div className="flex-1 flex flex-col">
            {/* Filters */}
            <div className="p-3 border-b border-slate-800 flex items-center gap-3 bg-slate-900/30">
              <div className="flex items-center gap-2 flex-1">
                <Search className="w-3.5 h-3.5 text-slate-500" />
                <input
                  type="text"
                  placeholder="Search events..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="flex-1 bg-transparent border-none outline-none text-slate-300 placeholder-slate-600"
                />
              </div>
              <select
                value={selectedSystem}
                onChange={(e) => setSelectedSystem(e.target.value as MedicalSystem | 'all')}
                className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-[10px]"
              >
                <option value="all">All Systems</option>
                <option value={MedicalSystem.ATHENA}>Athena</option>
                <option value={MedicalSystem.PLAUD}>Plaud</option>
                <option value={MedicalSystem.SCC}>SCC</option>
              </select>
              <div className="text-slate-600">
                {filteredEvents.length} / {events.length} events
              </div>
            </div>

            {/* Events List */}
            <div className="flex-1 overflow-auto">
              {filteredEvents.length === 0 ? (
                <div className="flex items-center justify-center h-full text-slate-600">
                  No events match your filters
                </div>
              ) : (
                <div className="divide-y divide-slate-800/50">
                  {filteredEvents.map(event => (
                    <div key={event.id} className="hover:bg-slate-900/50 transition-colors">
                      {/* Event Header */}
                      <div
                        className="flex items-center gap-3 p-2 cursor-pointer"
                        onClick={() => toggleEventExpand(event.id)}
                      >
                        <button className="text-slate-600">
                          {expandedEvents.has(event.id) ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <span className="text-slate-600 w-36 shrink-0">
                          {formatTimestamp(event.timestamp)}
                        </span>
                        <span className={`w-16 shrink-0 font-bold uppercase text-[9px] ${
                          event.system === MedicalSystem.ATHENA ? 'text-blue-400' :
                          event.system === MedicalSystem.PLAUD ? 'text-green-400' :
                          'text-purple-400'
                        }`}>
                          {event.system.split('-')[0]}
                        </span>
                        <span className="text-slate-400 w-28 shrink-0 truncate text-[10px]">
                          {event.type}
                        </span>
                        <span className={`font-bold ${getSeverityColor(event.status)}`}>
                          {event.status}
                        </span>
                        {event.latency && (
                          <span className={`ml-auto text-[10px] ${
                            event.latency > 500 ? 'text-amber-400' : 'text-slate-600'
                          }`}>
                            {event.latency}ms
                          </span>
                        )}
                        {event.correlation?.correlationId && (
                          <span className="text-indigo-400 text-[9px] font-mono truncate max-w-24">
                            {event.correlation.correlationId.slice(0, 8)}...
                          </span>
                        )}
                      </div>

                      {/* Expanded Event Details */}
                      {expandedEvents.has(event.id) && (
                        <div className="px-8 pb-3 space-y-2">
                          <div className="flex items-center gap-2 mb-2">
                            <button
                              onClick={() => copyToClipboard(JSON.stringify(event, null, 2), event.id)}
                              className="flex items-center gap-1 text-[9px] text-slate-500 hover:text-slate-300 transition-colors"
                            >
                              {copiedId === event.id ? (
                                <><Check className="w-3 h-3 text-emerald-400" /> Copied</>
                              ) : (
                                <><Copy className="w-3 h-3" /> Copy JSON</>
                              )}
                            </button>
                            {event.correlation?.correlationId && (
                              <button
                                onClick={() => setSelectedCorrelation(event.correlation!.correlationId)}
                                className="flex items-center gap-1 text-[9px] text-indigo-400 hover:text-indigo-300 transition-colors"
                              >
                                <GitBranch className="w-3 h-3" /> View Correlation
                              </button>
                            )}
                          </div>

                          {/* Metadata Grid */}
                          <div className="grid grid-cols-4 gap-2 text-[10px]">
                            <div className="bg-slate-800/50 p-2 rounded">
                              <span className="text-slate-500">ID</span>
                              <p className="text-slate-300 font-mono truncate">{event.id}</p>
                            </div>
                            <div className="bg-slate-800/50 p-2 rounded">
                              <span className="text-slate-500">Source</span>
                              <p className="text-slate-300">{event.source}</p>
                            </div>
                            {event.stage && (
                              <div className="bg-slate-800/50 p-2 rounded">
                                <span className="text-slate-500">Stage</span>
                                <p className="text-slate-300">{event.stage}: {event.stageName}</p>
                              </div>
                            )}
                            {event.integrity_hash && (
                              <div className="bg-slate-800/50 p-2 rounded">
                                <span className="text-slate-500">Integrity Hash</span>
                                <p className="text-slate-300 font-mono truncate">{event.integrity_hash}</p>
                              </div>
                            )}
                          </div>

                          {/* Correlation Info */}
                          {event.correlation && (
                            <div className="bg-indigo-500/5 border border-indigo-500/20 p-2 rounded">
                              <span className="text-indigo-400 text-[9px] font-bold uppercase">Correlation</span>
                              <div className="grid grid-cols-4 gap-2 mt-1 text-[10px]">
                                <div>
                                  <span className="text-slate-500">Correlation ID</span>
                                  <p className="text-indigo-300 font-mono">{event.correlation.correlationId}</p>
                                </div>
                                {event.correlation.mrn && (
                                  <div>
                                    <span className="text-slate-500">MRN</span>
                                    <p className="text-indigo-300">{event.correlation.mrn}</p>
                                  </div>
                                )}
                                {event.correlation.sessionId && (
                                  <div>
                                    <span className="text-slate-500">Session</span>
                                    <p className="text-indigo-300 font-mono truncate">{event.correlation.sessionId}</p>
                                  </div>
                                )}
                                {event.correlation.procedureId && (
                                  <div>
                                    <span className="text-slate-500">Procedure</span>
                                    <p className="text-indigo-300">{event.correlation.procedureId}</p>
                                  </div>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Payload */}
                          <div className="bg-slate-800/30 p-2 rounded">
                            <span className="text-slate-500 text-[9px] font-bold uppercase">Payload</span>
                            <pre className="text-[10px] text-slate-400 mt-1 overflow-x-auto max-h-40 overflow-y-auto">
                              {JSON.stringify(event.payload, null, 2)}
                            </pre>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'correlation' && (
          <div className="flex-1 flex">
            {/* Correlation List */}
            <div className="w-72 border-r border-slate-800 overflow-auto">
              <div className="p-2 border-b border-slate-800 text-[10px] text-slate-500 uppercase font-bold">
                Correlation Groups ({correlationGroups.size})
              </div>
              {Array.from(correlationGroups.entries()).map(([corrId, groupEvents]) => (
                <div
                  key={corrId}
                  onClick={() => setSelectedCorrelation(corrId)}
                  className={`p-2 cursor-pointer border-b border-slate-800/50 hover:bg-slate-900/50 transition-colors ${
                    selectedCorrelation === corrId ? 'bg-indigo-500/10 border-l-2 border-l-indigo-500' : ''
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] text-indigo-400 truncate max-w-32">
                      {corrId === 'uncorrelated' ? 'Uncorrelated' : corrId.slice(0, 12) + '...'}
                    </span>
                    <span className="text-[9px] text-slate-600">
                      {groupEvents.length} events
                    </span>
                  </div>
                  <div className="flex gap-1 mt-1">
                    {Array.from(new Set(groupEvents.map(e => e.system))).map(sys => (
                      <span
                        key={sys}
                        className={`text-[8px] px-1 rounded ${
                          sys === MedicalSystem.ATHENA ? 'bg-blue-500/20 text-blue-400' :
                          sys === MedicalSystem.PLAUD ? 'bg-green-500/20 text-green-400' :
                          'bg-purple-500/20 text-purple-400'
                        }`}
                      >
                        {sys.split('-')[0].toUpperCase()}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Correlation Detail */}
            <div className="flex-1 p-4 overflow-auto">
              {selectedCorrelation ? (
                <div>
                  <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
                    <GitBranch className="w-4 h-4 text-indigo-400" />
                    Correlation: {selectedCorrelation.slice(0, 16)}...
                  </h3>

                  {/* Timeline View */}
                  <div className="space-y-2">
                    {correlationGroups.get(selectedCorrelation)?.map((event, idx) => (
                      <div
                        key={event.id}
                        className="flex gap-3 items-start"
                      >
                        <div className="flex flex-col items-center">
                          <div className={`w-3 h-3 rounded-full ${
                            event.status === 'SUCCESS' ? 'bg-emerald-500' :
                            event.status === 'FAILURE' ? 'bg-rose-500' :
                            event.status === 'PENDING' ? 'bg-amber-500' :
                            'bg-slate-600'
                          }`} />
                          {idx < (correlationGroups.get(selectedCorrelation)?.length || 0) - 1 && (
                            <div className="w-px h-8 bg-slate-700" />
                          )}
                        </div>
                        <div className="flex-1 bg-slate-800/30 p-2 rounded">
                          <div className="flex items-center gap-2 text-[10px]">
                            <span className={`font-bold uppercase ${
                              event.system === MedicalSystem.ATHENA ? 'text-blue-400' :
                              event.system === MedicalSystem.PLAUD ? 'text-green-400' :
                              'text-purple-400'
                            }`}>
                              {event.system.split('-')[0]}
                            </span>
                            <span className="text-slate-500">{event.type}</span>
                            <span className="text-slate-600 ml-auto">
                              {formatTimestamp(event.timestamp)}
                            </span>
                          </div>
                          {event.stageName && (
                            <p className="text-slate-400 text-[10px] mt-1">
                              Stage {event.stage}: {event.stageName}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-center h-full text-slate-600">
                  Select a correlation group to view details
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'performance' && (
          <div className="flex-1 p-4 space-y-4 overflow-auto">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <BarChart2 className="w-4 h-4 text-emerald-400" />
              Performance Metrics
            </h3>

            {/* System Performance Cards */}
            <div className="grid grid-cols-3 gap-4">
              {Array.from(performanceMetrics.entries()).map(([system, metrics]) => {
                const avgLatency = metrics.count > 0 ? metrics.totalLatency / metrics.count : 0;
                const errorRate = metrics.count > 0 ? (metrics.errors / metrics.count) * 100 : 0;

                return (
                  <div key={system} className="bg-slate-800/30 p-4 rounded-lg border border-slate-700">
                    <div className="flex items-center gap-2 mb-3">
                      <Database className={`w-4 h-4 ${
                        system === MedicalSystem.ATHENA ? 'text-blue-400' :
                        system === MedicalSystem.PLAUD ? 'text-green-400' :
                        'text-purple-400'
                      }`} />
                      <span className="font-bold text-white uppercase text-[10px]">
                        {system.split('-')[0]}
                      </span>
                    </div>
                    <div className="space-y-2">
                      <div className="flex justify-between text-[10px]">
                        <span className="text-slate-500">Events</span>
                        <span className="text-slate-300">{metrics.count}</span>
                      </div>
                      <div className="flex justify-between text-[10px]">
                        <span className="text-slate-500">Avg Latency</span>
                        <span className={avgLatency > 500 ? 'text-amber-400' : 'text-emerald-400'}>
                          {avgLatency.toFixed(0)}ms
                        </span>
                      </div>
                      <div className="flex justify-between text-[10px]">
                        <span className="text-slate-500">Error Rate</span>
                        <span className={errorRate > 5 ? 'text-rose-400' : 'text-emerald-400'}>
                          {errorRate.toFixed(1)}%
                        </span>
                      </div>
                      {/* Latency Bar */}
                      <div className="h-1.5 bg-slate-700 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            avgLatency > 500 ? 'bg-amber-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${Math.min((avgLatency / 1000) * 100, 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* System Health */}
            <div>
              <h4 className="text-[10px] font-bold text-slate-500 uppercase mb-2">System Health</h4>
              <div className="space-y-2">
                {systemHealth.map(health => (
                  <div
                    key={health.system}
                    className="flex items-center justify-between p-3 bg-slate-800/30 rounded-lg border border-slate-700"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-2 h-2 rounded-full ${
                        health.status === 'healthy' ? 'bg-emerald-500' :
                        health.status === 'monitoring' ? 'bg-blue-500 animate-pulse' :
                        health.status === 'degraded' ? 'bg-amber-500' :
                        'bg-rose-500 animate-pulse'
                      }`} />
                      <span className="text-slate-300 text-[10px] uppercase font-bold">
                        {health.system.split('-')[0]}
                      </span>
                    </div>
                    <div className="flex items-center gap-4 text-[10px]">
                      <span className="text-slate-500">
                        Current: <span className="text-slate-300">{health.latency}ms</span>
                      </span>
                      <span className="text-slate-500">
                        5m Avg: <span className="text-slate-300">{health.avgLatency5m.toFixed(0)}ms</span>
                      </span>
                      <span className={`font-bold ${
                        health.latencyTrend === 'rising' ? 'text-rose-400' :
                        health.latencyTrend === 'falling' ? 'text-emerald-400' :
                        'text-slate-400'
                      }`}>
                        {health.latencyTrend === 'rising' ? '↑' :
                         health.latencyTrend === 'falling' ? '↓' : '→'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'diagnostics' && (
          <div className="flex-1 p-4 space-y-4 overflow-auto">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Bug className="w-4 h-4 text-amber-400" />
              System Diagnostics
            </h3>

            {/* Alerts Summary */}
            <div className="bg-slate-800/30 p-4 rounded-lg border border-slate-700">
              <h4 className="text-[10px] font-bold text-slate-500 uppercase mb-3">Active Alerts</h4>
              <div className="grid grid-cols-4 gap-3">
                <div className="text-center p-2 bg-rose-500/10 rounded">
                  <div className="text-2xl font-bold text-rose-400">
                    {alerts.filter(a => a.severity === 'CRITICAL').length}
                  </div>
                  <div className="text-[9px] text-rose-400 uppercase">Critical</div>
                </div>
                <div className="text-center p-2 bg-orange-500/10 rounded">
                  <div className="text-2xl font-bold text-orange-400">
                    {alerts.filter(a => a.severity === 'ERROR').length}
                  </div>
                  <div className="text-[9px] text-orange-400 uppercase">Error</div>
                </div>
                <div className="text-center p-2 bg-amber-500/10 rounded">
                  <div className="text-2xl font-bold text-amber-400">
                    {alerts.filter(a => a.severity === 'WARNING').length}
                  </div>
                  <div className="text-[9px] text-amber-400 uppercase">Warning</div>
                </div>
                <div className="text-center p-2 bg-slate-800 rounded">
                  <div className="text-2xl font-bold text-slate-400">
                    {alerts.filter(a => !a.acknowledged).length}
                  </div>
                  <div className="text-[9px] text-slate-400 uppercase">Unacked</div>
                </div>
              </div>
            </div>

            {/* Journey Status */}
            <div className="bg-slate-800/30 p-4 rounded-lg border border-slate-700">
              <h4 className="text-[10px] font-bold text-slate-500 uppercase mb-3">Patient Journeys</h4>
              <div className="space-y-2">
                {journeys.length === 0 ? (
                  <p className="text-slate-600 text-[10px]">No active journeys</p>
                ) : (
                  journeys.slice(0, 5).map(journey => (
                    <div
                      key={journey.mrn}
                      className="flex items-center justify-between p-2 bg-slate-800/50 rounded"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-indigo-400 font-mono text-[10px]">
                          {journey.mrn}
                        </span>
                        <span className={`px-1.5 py-0.5 rounded text-[8px] font-bold uppercase ${
                          journey.status === 'in_progress' ? 'bg-blue-500/20 text-blue-400' :
                          journey.status === 'complete' ? 'bg-emerald-500/20 text-emerald-400' :
                          journey.status === 'failed' ? 'bg-rose-500/20 text-rose-400' :
                          'bg-amber-500/20 text-amber-400'
                        }`}>
                          {journey.status}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[10px]">
                        <span className="text-slate-500">
                          {journey.stages.filter(s => s.status === 'complete').length}/{journey.stages.length}
                        </span>
                        <span className={journey.riskScore > 50 ? 'text-amber-400' : 'text-slate-500'}>
                          Risk: {journey.riskScore}%
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Predictions */}
            <div className="bg-slate-800/30 p-4 rounded-lg border border-slate-700">
              <h4 className="text-[10px] font-bold text-slate-500 uppercase mb-3">Active Predictions</h4>
              <div className="space-y-2">
                {predictions.length === 0 ? (
                  <p className="text-slate-600 text-[10px]">No active predictions</p>
                ) : (
                  predictions.slice(0, 5).map(pred => (
                    <div
                      key={pred.id}
                      className="flex items-center justify-between p-2 bg-slate-800/50 rounded"
                    >
                      <div>
                        <span className="text-slate-300 text-[10px]">{pred.type}</span>
                        <p className="text-slate-500 text-[9px]">{pred.reason}</p>
                      </div>
                      <span className={`font-mono font-bold ${
                        pred.probability > 0.8 ? 'text-rose-400' :
                        pred.probability > 0.5 ? 'text-amber-400' :
                        'text-slate-400'
                      }`}>
                        {(pred.probability * 100).toFixed(0)}%
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminDebugPanel;
