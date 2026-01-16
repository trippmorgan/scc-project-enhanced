import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  TrendingDown,
  Clock,
  Zap,
  Shield,
  X,
  ChevronDown,
  ChevronUp,
  Activity,
  Database,
  Mic
} from 'lucide-react';
import { Prediction, PredictionType, PersonaMode, VerbosityLevel } from '../shared/types';

interface PredictionBannerProps {
  predictions: Prediction[];
  personaMode: PersonaMode;
  verbosity: VerbosityLevel;
  onDismiss: (predictionId: string) => void;
  onAcknowledge: (predictionId: string) => void;
}

// Prediction type configurations
const PREDICTION_CONFIG: Record<PredictionType, {
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  bgColor: string;
  borderColor: string;
  pulseColor: string;
}> = {
  service_degradation: {
    icon: TrendingDown,
    color: 'text-amber-700',
    bgColor: 'bg-amber-50',
    borderColor: 'border-amber-300',
    pulseColor: 'bg-amber-400'
  },
  session_expiry: {
    icon: Clock,
    color: 'text-blue-700',
    bgColor: 'bg-blue-50',
    borderColor: 'border-blue-300',
    pulseColor: 'bg-blue-400'
  },
  procedure_abandonment: {
    icon: AlertTriangle,
    color: 'text-red-700',
    bgColor: 'bg-red-50',
    borderColor: 'border-red-300',
    pulseColor: 'bg-red-400'
  },
  dragon_ai_failure: {
    icon: Mic,
    color: 'text-purple-700',
    bgColor: 'bg-purple-50',
    borderColor: 'border-purple-300',
    pulseColor: 'bg-purple-400'
  },
  data_loss_risk: {
    icon: Database,
    color: 'text-rose-700',
    bgColor: 'bg-rose-50',
    borderColor: 'border-rose-300',
    pulseColor: 'bg-rose-400'
  }
};

const getAffectedSystems = (prediction: Prediction): string[] => {
  if (prediction.affectedSystems?.length) return prediction.affectedSystems;
  if (prediction.relatedSystem) return [prediction.relatedSystem];
  return ['unknown'];
};

// Format prediction message based on verbosity
function formatPredictionMessage(
  prediction: Prediction,
  verbosity: VerbosityLevel
): { title: string; detail: string } {
  const probability = Math.round(prediction.probability * 100);
  const leadTime = Math.round((prediction.leadTimeMs || 0) / 60000);
  
  switch (verbosity) {
    case 'concise':
      return formatConcise(prediction, probability);
    case 'verbose':
      return formatVerbose(prediction, probability, leadTime);
    default:
      return formatStandard(prediction, probability, leadTime);
  }
}

function formatConcise(prediction: Prediction, probability: number): { title: string; detail: string } {
  const systems = getAffectedSystems(prediction);
  switch (prediction.type) {
    case 'service_degradation':
      return { title: `${systems[0]} degrading`, detail: `${probability}% risk` };
    case 'session_expiry':
      return { title: 'Session expiring', detail: `${Math.round((prediction.leadTimeMs || 0) / 60000)}m left` };
    case 'procedure_abandonment':
      return { title: 'SAVE NOW', detail: `${probability}% loss risk` };
    case 'dragon_ai_failure':
      return { title: 'Dragon AI issue', detail: 'Dictation at risk' };
    case 'data_loss_risk':
      return { title: 'DATA AT RISK', detail: 'Save immediately' };
  }
}

function formatStandard(prediction: Prediction, probability: number, leadTime: number): { title: string; detail: string } {
  const systems = getAffectedSystems(prediction);
  switch (prediction.type) {
    case 'service_degradation':
      return {
        title: `${systems.join(', ')} performance degrading`,
        detail: `${probability}% probability of failure within ${leadTime} minutes`
      };
    case 'session_expiry':
      return {
        title: `Session expiring soon`,
        detail: `${leadTime} minutes remaining before automatic logout`
      };
    case 'procedure_abandonment':
      return {
        title: 'Procedure at risk of abandonment',
        detail: `${probability}% probability - save your work now`
      };
    case 'dragon_ai_failure':
      return {
        title: 'Dragon AI transcription degraded',
        detail: `${probability}% probability of service interruption`
      };
    case 'data_loss_risk':
      return {
        title: 'Potential data loss detected',
        detail: `${prediction.impact || 'Data integrity risk'} - immediate action recommended`
      };
  }
}

function formatVerbose(prediction: Prediction, probability: number, leadTime: number): { title: string; detail: string } {
  const systems = getAffectedSystems(prediction).join(', ');
  const confidence = Math.round(((prediction.confidence ?? prediction.probability) || 0) * 100);
  const sessionAgeMinutes = Math.round((Date.now() - prediction.createdAt) / 60000);
  
  switch (prediction.type) {
    case 'service_degradation':
      return {
        title: `Service Degradation Predicted: ${systems}`,
        detail: `P(failure)=${probability}% | Lead time: ${leadTime}m | Confidence: ${confidence}% | Model: latency_trend_analysis`
      };
    case 'session_expiry':
      return {
        title: `Session Timeout Imminent`,
        detail: `TTL: ${leadTime}m | Session age: ${sessionAgeMinutes}m | Auth refresh required`
      };
    case 'procedure_abandonment':
      return {
        title: `Procedure Abandonment Risk: ${prediction.impact}`,
        detail: `P(abandon)=${probability}% | Work at risk: ${prediction.context?.workAtRisk || 'unknown'} | Stall time: ${prediction.context?.stallDuration || 0}s`
      };
    case 'dragon_ai_failure':
      return {
        title: `Dragon AI Health Critical`,
        detail: `P(failure)=${probability}% | Last latency: ${prediction.context?.lastLatency || 'N/A'}ms | Target: <500ms | Trend: degrading`
      };
    case 'data_loss_risk':
      return {
        title: `Data Loss Risk Assessment`,
        detail: `Risk score: ${probability}% | Unsaved: ${prediction.context?.unsavedCount || 0} items | Error rate: ${prediction.context?.errorRate || 0}/min`
      };
  }
}

// Get recommended action
function getRecommendedAction(prediction: Prediction, personaMode: PersonaMode): string | null {
  if (personaMode === 'surgeon') return null; // No actions in surgeon mode - keep it simple
  
  switch (prediction.type) {
    case 'service_degradation':
      return personaMode === 'admin' 
        ? 'Check service logs and consider failover' 
        : 'Performance may degrade. Save work frequently.';
    case 'session_expiry':
      return 'Click here to refresh session';
    case 'procedure_abandonment':
      return 'Save procedure data now';
    case 'dragon_ai_failure':
      return personaMode === 'admin'
        ? 'Restart Dragon AI service or switch to backup'
        : 'Dictation may be interrupted. Consider manual input.';
    case 'data_loss_risk':
      return 'Export or save all unsaved work immediately';
  }
}

// Individual prediction card
const PredictionCard: React.FC<{
  prediction: Prediction;
  personaMode: PersonaMode;
  verbosity: VerbosityLevel;
  onDismiss: () => void;
  onAcknowledge: () => void;
  isExpanded: boolean;
  onToggleExpand: () => void;
}> = ({ prediction, personaMode, verbosity, onDismiss, onAcknowledge, isExpanded, onToggleExpand }) => {
  const config = PREDICTION_CONFIG[prediction.type];
  const Icon = config.icon;
  const { title, detail } = formatPredictionMessage(prediction, verbosity);
  const action = getRecommendedAction(prediction, personaMode);
  const probability = Math.round(prediction.probability * 100);
  
  // High probability gets more visual urgency
  const isHighProbability = probability >= 80;
  const isCritical = prediction.type === 'data_loss_risk' || prediction.type === 'procedure_abandonment';
  
  return (
    <div 
      className={`
        relative flex items-start gap-3 p-3 rounded-lg border-l-4 transition-all duration-300
        ${config.bgColor} ${config.borderColor}
        ${isHighProbability ? 'shadow-md' : 'shadow-sm'}
        ${isCritical && isHighProbability ? 'animate-pulse' : ''}
      `}
    >
      {/* Probability indicator */}
      <div className="relative flex-shrink-0">
        <div className={`
          w-10 h-10 rounded-full flex items-center justify-center
          ${probability >= 80 ? 'bg-red-100' : probability >= 60 ? 'bg-amber-100' : 'bg-gray-100'}
        `}>
          <Icon className={`w-5 h-5 ${config.color}`} />
        </div>
        {/* Probability ring */}
        <svg className="absolute -top-0.5 -left-0.5 w-11 h-11 -rotate-90">
          <circle
            cx="22"
            cy="22"
            r="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="text-gray-200"
          />
          <circle
            cx="22"
            cy="22"
            r="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray={`${probability * 1.26} 126`}
            className={probability >= 80 ? 'text-red-500' : probability >= 60 ? 'text-amber-500' : 'text-blue-500'}
          />
        </svg>
        <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold">
          {probability}%
        </span>
      </div>
      
      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1">
            <h4 className={`font-semibold text-sm ${config.color}`}>
              {title}
            </h4>
            <p className="text-xs text-gray-600 mt-0.5">{detail}</p>
          </div>
          
          {/* Actions */}
          <div className="flex items-center gap-1 flex-shrink-0">
            {verbosity !== 'concise' && (
              <button
                onClick={onToggleExpand}
                className="p-1 hover:bg-white/50 rounded transition-colors"
                title={isExpanded ? 'Collapse' : 'Expand'}
              >
                {isExpanded ? (
                  <ChevronUp className="w-4 h-4 text-gray-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-gray-500" />
                )}
              </button>
            )}
            <button
              onClick={onDismiss}
              className="p-1 hover:bg-white/50 rounded transition-colors"
              title="Dismiss"
            >
              <X className="w-4 h-4 text-gray-500" />
            </button>
          </div>
        </div>
        
        {/* Expanded details (verbose mode) */}
        {isExpanded && verbosity === 'verbose' && (
          <div className="mt-2 pt-2 border-t border-gray-200/50 text-xs text-gray-600 space-y-1">
            <div className="flex gap-4">
              <span>Confidence: {Math.round(((prediction.confidence ?? prediction.probability) || 0) * 100)}%</span>
              <span>Lead time: {Math.round((prediction.leadTimeMs || 0) / 60000)}m</span>
            </div>
            <div>
              Affected: {getAffectedSystems(prediction).join(', ')}
            </div>
            {prediction.context && (
              <pre className="mt-1 p-1 bg-white/50 rounded text-[10px] overflow-x-auto">
                {JSON.stringify(prediction.context, null, 2)}
              </pre>
            )}
          </div>
        )}
        
        {/* Action button */}
        {action && personaMode !== 'surgeon' && (
          <button
            onClick={onAcknowledge}
            className={`
              mt-2 text-xs font-medium px-2 py-1 rounded
              ${config.bgColor} hover:bg-white/50 transition-colors
              ${config.color} border ${config.borderColor}
            `}
          >
            {action}
          </button>
        )}
      </div>
      
      {/* Live pulse indicator for active predictions */}
      {isHighProbability && (
        <span className="absolute top-2 right-2 flex h-2 w-2">
          <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${config.pulseColor} opacity-75`} />
          <span className={`relative inline-flex rounded-full h-2 w-2 ${config.pulseColor}`} />
        </span>
      )}
    </div>
  );
};

// Main banner component
export const PredictionBanner: React.FC<PredictionBannerProps> = ({
  predictions,
  personaMode,
  verbosity,
  onDismiss,
  onAcknowledge
}) => {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [isCollapsed, setIsCollapsed] = useState(false);
  
  // Sort by probability (highest first), then by type severity
  const sortedPredictions = [...predictions].sort((a, b) => {
    const severityOrder: Record<PredictionType, number> = {
      data_loss_risk: 0,
      procedure_abandonment: 1,
      dragon_ai_failure: 2,
      service_degradation: 3,
      session_expiry: 4
    };
    
    // First by probability
    if (b.probability !== a.probability) {
      return b.probability - a.probability;
    }
    // Then by severity
    return severityOrder[a.type] - severityOrder[b.type];
  });
  
  // Filter based on persona mode
  const filteredPredictions = sortedPredictions.filter(p => {
    if (personaMode === 'surgeon') {
      // Only show critical predictions in surgeon mode
      return p.probability >= 0.8 || p.type === 'data_loss_risk' || p.type === 'procedure_abandonment';
    }
    if (personaMode === 'clinical') {
      return p.probability >= 0.6;
    }
    // Admin sees all
    return true;
  });
  
  if (filteredPredictions.length === 0) return null;
  
  const topPrediction = filteredPredictions[0];
  const hasMultiple = filteredPredictions.length > 1;
  const criticalCount = filteredPredictions.filter(p => p.probability >= 0.8).length;
  
  const toggleExpand = (id: string) => {
    setExpandedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  
  // Surgeon mode: minimal sticky bar
  if (personaMode === 'surgeon') {
    const config = PREDICTION_CONFIG[topPrediction.type];
    const Icon = config.icon;
    
    return (
      <div className={`
        fixed top-0 left-0 right-0 z-50
        ${config.bgColor} border-b-2 ${config.borderColor}
        px-4 py-2 flex items-center justify-between
        ${topPrediction.probability >= 0.9 ? 'animate-pulse' : ''}
      `}>
        <div className="flex items-center gap-3">
          <Icon className={`w-5 h-5 ${config.color}`} />
          <span className={`font-bold ${config.color}`}>
            {formatPredictionMessage(topPrediction, 'concise').title}
          </span>
          {hasMultiple && (
            <span className="text-xs bg-white/50 px-1.5 py-0.5 rounded">
              +{filteredPredictions.length - 1} more
            </span>
          )}
        </div>
        <span className="text-sm font-medium">
          {Math.round(topPrediction.probability * 100)}% risk
        </span>
      </div>
    );
  }
  
  // Clinical/Admin mode: expandable panel
  return (
    <div className={`
      fixed top-0 left-0 right-0 z-50 transition-all duration-300
      ${isCollapsed ? '' : 'shadow-lg'}
    `}>
      {/* Header bar */}
      <div 
        className={`
          flex items-center justify-between px-4 py-2 cursor-pointer
          bg-gradient-to-r from-amber-50 to-amber-100 border-b border-amber-200
          ${criticalCount > 0 ? 'bg-gradient-to-r from-red-50 to-red-100 border-red-200' : ''}
        `}
        onClick={() => setIsCollapsed(!isCollapsed)}
      >
        <div className="flex items-center gap-3">
          <Shield className={`w-5 h-5 ${criticalCount > 0 ? 'text-red-600' : 'text-amber-600'}`} />
          <span className="font-semibold text-sm">
            {criticalCount > 0 
              ? `${criticalCount} Critical Prediction${criticalCount > 1 ? 's' : ''}`
              : `${filteredPredictions.length} Active Prediction${filteredPredictions.length > 1 ? 's' : ''}`
            }
          </span>
          <div className="flex items-center gap-1">
            {filteredPredictions.slice(0, 3).map(p => {
              const PIcon = PREDICTION_CONFIG[p.type].icon;
              return (
                <div 
                  key={p.id}
                  className={`w-6 h-6 rounded-full flex items-center justify-center ${PREDICTION_CONFIG[p.type].bgColor}`}
                  title={p.type}
                >
                  <PIcon className={`w-3 h-3 ${PREDICTION_CONFIG[p.type].color}`} />
                </div>
              );
            })}
            {filteredPredictions.length > 3 && (
              <span className="text-xs text-gray-500">+{filteredPredictions.length - 3}</span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-gray-500 animate-pulse" />
          {isCollapsed ? (
            <ChevronDown className="w-5 h-5 text-gray-500" />
          ) : (
            <ChevronUp className="w-5 h-5 text-gray-500" />
          )}
        </div>
      </div>
      
      {/* Expandable content */}
      {!isCollapsed && (
        <div className="bg-white/95 backdrop-blur-sm max-h-80 overflow-y-auto p-4 space-y-3">
          {filteredPredictions.map(prediction => (
            <PredictionCard
              key={prediction.id}
              prediction={prediction}
              personaMode={personaMode}
              verbosity={verbosity}
              onDismiss={() => onDismiss(prediction.id)}
              onAcknowledge={() => onAcknowledge(prediction.id)}
              isExpanded={expandedIds.has(prediction.id)}
              onToggleExpand={() => toggleExpand(prediction.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default PredictionBanner;
