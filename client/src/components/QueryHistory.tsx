import { History, CheckCircle2, AlertCircle, Clock, CornerDownLeft } from 'lucide-react';

export interface HistoryItem {
  id: number;
  prompt: string;
  success: boolean;
  complexity?: string;
  sql?: string;
  explanation?: string;
  rowsCount?: number;
  rows?: any[];
  columns?: string[];
  timestamp: number;
  error?: string;
}

interface QueryHistoryProps {
  history: HistoryItem[];
  onSelectHistoryItem: (item: HistoryItem) => void;
  onClearHistory: () => void;
}

export default function QueryHistory({ history, onSelectHistoryItem, onClearHistory }: QueryHistoryProps) {
  
  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  const getComplexityClass = (complexity?: string) => {
    switch (complexity?.toLowerCase()) {
      case 'easy': return 'complexity-easy';
      case 'medium': return 'complexity-medium';
      case 'hard': return 'complexity-hard';
      default: return 'complexity-none';
    }
  };

  if (!history || history.length === 0) {
    return (
      <div className="query-history empty text-center">
        <History className="large-icon mx-auto opacity-30 mb-2" />
        <p className="text-muted">No query history yet.</p>
      </div>
    );
  }

  return (
    <div className="query-history">
      <div className="history-header">
        <div className="title-flex">
          <History className="header-icon" />
          <h3>Recent Queries</h3>
        </div>
        <button className="clear-history-btn" onClick={onClearHistory}>Clear</button>
      </div>

      <div className="history-list">
        {history.map((item, idx) => (
          <div 
            key={item.id || idx} 
            className="history-item glass-card-hover"
            onClick={() => onSelectHistoryItem(item)}
          >
            <div className="history-item-top">
              <div className="status-flex">
                {item.success ? (
                  <span title="Query Successful"><CheckCircle2 className="status-indicator success-icon" /></span>
                ) : (
                  <span title="Query Failed"><AlertCircle className="status-indicator error-icon" /></span>
                )}
                <span className="history-prompt-text truncate" title={item.prompt}>{item.prompt}</span>
              </div>
              <span className={`complexity-badge ${getComplexityClass(item.complexity)}`}>
                {item.complexity || 'NL'}
              </span>
            </div>

            <div className="history-item-details">
              <div className="time-flex">
                <Clock className="mini-icon" />
                <span>{formatTime(item.timestamp)}</span>
              </div>
              {item.success && item.rowsCount !== undefined && (
                <span className="row-count-tag">{item.rowsCount} rows</span>
              )}
              <span className="load-action-hint">
                Load <CornerDownLeft className="mini-icon-action" />
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
