import { useState, useEffect } from 'react';
import { Settings, AudioLines, Search, Send, ShieldAlert, CheckCircle, RefreshCw } from 'lucide-react';
import SettingsModal from './components/SettingsModal';
import SchemaBrowser from './components/SchemaBrowser';
import QueryHistory, { HistoryItem } from './components/QueryHistory';
import AudioRecorder from './components/AudioRecorder';
import ResultsView, { ResultObject } from './components/ResultsView';
import QueryVisualizer from './components/QueryVisualizer';

const API_URL = 'http://localhost:5000/api';

export default function App() {
  const [prompt, setPrompt] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [isRunningSql, setIsRunningSql] = useState<boolean>(false);
  const [result, setResult] = useState<ResultObject | null>(null);
  const [error, setError] = useState<string>('');
  
  const [schema, setSchema] = useState<any>(null);
  const [schemaLoading, setSchemaLoading] = useState<boolean>(true);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);
  const [hasApiKey, setHasApiKey] = useState<boolean>(false);
  const [isTranscribing, setIsTranscribing] = useState<boolean>(false);

  // Suggested Prompts for Ecommerce db
  const quickPrompts = [
    { label: 'Top 5 Customers', text: 'Show the top 5 customers by total order amount.' },
    { label: 'Category Sales', text: 'Break down total sales and order count by product category.' },
    { label: 'Out of Stock', text: 'List products that have less than 10 items in stock.' },
    { label: 'Average Ratings', text: 'What is the average review rating for each product category?' }
  ];

  useEffect(() => {
    fetchSchema();
    loadApiKeyStatus();
    loadHistory();

    // Listen to storage events to update API key status instantly
    const handleStorageChange = () => {
      loadApiKeyStatus();
      fetchSchema();
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  const loadApiKeyStatus = () => {
    const key = localStorage.getItem('openai_api_key');
    setHasApiKey(!!key && key.trim() !== '');
  };

  const loadHistory = () => {
    const cached = localStorage.getItem('voice_sql_history');
    if (cached) {
      setHistory(JSON.parse(cached));
    }
  };

  const saveHistory = (newHistory: HistoryItem[]) => {
    setHistory(newHistory);
    localStorage.setItem('voice_sql_history', JSON.stringify(newHistory));
  };

  const getDbHeaders = () => {
    const dialect = localStorage.getItem('db_dialect') || 'sqlite';
    const headers: Record<string, string> = { 'x-db-dialect': dialect };
    if (dialect === 'sqlite') {
      const sandbox = localStorage.getItem('db_sqlite_use_sandbox') !== 'false';
      const path = localStorage.getItem('db_sqlite_path') || '';
      if (!sandbox && path) headers['x-db-connection-string'] = path;
    } else {
      const useStr = localStorage.getItem('db_use_conn_string') === 'true';
      if (useStr) {
        headers['x-db-connection-string'] = localStorage.getItem('db_conn_string') || '';
      } else {
        headers['x-db-host'] = localStorage.getItem('db_host') || 'localhost';
        headers['x-db-port'] = localStorage.getItem('db_port') || (dialect === 'postgres' ? '5432' : '3306');
        headers['x-db-user'] = localStorage.getItem('db_user') || '';
        headers['x-db-password'] = localStorage.getItem('db_password') || '';
        headers['x-db-database'] = localStorage.getItem('db_database') || '';
      }
    }
    return headers;
  };

  const fetchSchema = async () => {
    setSchemaLoading(true);
    try {
      const res = await fetch(`${API_URL}/schema`, {
        headers: getDbHeaders()
      });
      const data = await res.json();
      if (data.success) {
        setSchema(data.schema);
      } else {
        console.error('Failed to load schema:', data.error);
      }
    } catch (e) {
      console.error('Failed to fetch schema metadata:', e);
    } finally {
      setSchemaLoading(false);
    }
  };

  // Submit Natural Language Query to GPT-4 SQL API
  const handleQuerySubmit = async (queryText?: string) => {
    const finalQuery = queryText || prompt;
    if (!finalQuery.trim()) return;

    setLoading(true);
    setError('');
    setResult(null);

    const apiKey = localStorage.getItem('openai_api_key') || '';

    try {
      const res = await fetch(`${API_URL}/query`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          ...getDbHeaders()
        },
        body: JSON.stringify({ prompt: finalQuery })
      });

      const data = await res.json();

      if (res.ok && data.success) {
        const resultData: ResultObject = {
          sql: data.sql,
          explanation: data.explanation,
          rows: data.rows,
          columns: data.columns,
          complexity: data.complexity,
          healed: data.healed
        };
        setResult(resultData);
        
        // Add to history
        const historyItem: HistoryItem = {
          id: Date.now(),
          prompt: finalQuery,
          success: true,
          complexity: data.complexity,
          sql: data.sql,
          explanation: data.explanation,
          rowsCount: data.rows ? data.rows.length : 0,
          rows: data.rows,
          columns: data.columns,
          timestamp: Date.now()
        };
        saveHistory([historyItem, ...history.slice(0, 19)]);
      } else {
        setError(data.error || 'Server error generating query.');
        
        // Save failed query to history
        const failedItem: HistoryItem = {
          id: Date.now(),
          prompt: finalQuery,
          success: false,
          error: data.error,
          timestamp: Date.now()
        };
        saveHistory([failedItem, ...history.slice(0, 19)]);
      }
    } catch (err) {
      setError('Connection to backend failed. Please verify that server is running.');
    } finally {
      setLoading(false);
    }
  };

  // Execute directly edited SQL statement
  const handleRunSqlDirect = async (sqlText: string) => {
    setIsRunningSql(true);
    setError('');
    
    try {
      const res = await fetch(`${API_URL}/run-sql`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getDbHeaders()
        },
        body: JSON.stringify({ sql: sqlText })
      });
      const data = await res.json();
      if (data.success) {
        setResult(prev => {
          if (!prev) return null;
          return {
            ...prev,
            sql: sqlText,
            rows: data.rows,
            columns: data.columns,
            healed: false // Resets healing badge for raw edits
          };
        });
      } else {
        setError(data.error);
      }
    } catch (e) {
      setError('Connection to backend failed while executing custom SQL.');
    } finally {
      setIsRunningSql(false);
    }
  };

  // Record Complete -> Transcribe via Whisper -> Set Prompt -> Submit Query
  const handleRecordComplete = async (audioBlob: Blob) => {
    setIsTranscribing(true);
    setError('');
    const apiKey = localStorage.getItem('openai_api_key') || '';

    const formData = new FormData();
    formData.append('audio', audioBlob, 'query.webm');

    try {
      const res = await fetch(`${API_URL}/transcribe`, {
        method: 'POST',
        headers: {
          'x-api-key': apiKey
        },
        body: formData
      });

      const data = await res.json();
      if (data.success && data.text) {
        setPrompt(data.text);
        setIsTranscribing(false);
        // Automatically execute query
        handleQuerySubmit(data.text);
      } else {
        setError(data.error || 'Whisper transcription failed.');
        setIsTranscribing(false);
      }
    } catch (err) {
      setError('Audio upload to server failed. Verify API key and server connection.');
      setIsTranscribing(false);
    }
  };

  const handleSelectHistoryItem = (item: HistoryItem) => {
    setPrompt(item.prompt);
    if (item.success) {
      const resultData: ResultObject = {
        sql: item.sql || '',
        explanation: item.explanation || '',
        rows: item.rows || [],
        columns: item.columns || [],
        complexity: item.complexity,
        healed: false
      };
      setResult(resultData);
      setError('');
    } else {
      setError(item.error || 'Failed query loaded.');
      setResult(null);
    }
  };

  const handleClearHistory = () => {
    if (confirm('Clear query history?')) {
      saveHistory([]);
    }
  };

  return (
    <div className="app-container">
      {/* 1. Header Toolbar */}
      <header className="app-header glassmorphism">
        <div className="header-brand-flex">
          <AudioLines className="header-logo animate-pulse" />
          <h1 className="gradient-text">Voice-to-SQL Studio</h1>
        </div>

        <div className="header-actions">
          {hasApiKey ? (
            <span className="api-badge status-good flex items-center gap-1">
              <CheckCircle className="mini-icon" /> AI Engine Ready
            </span>
          ) : (
            <span className="api-badge status-warn flex items-center gap-1" onClick={() => setIsSettingsOpen(true)}>
              <ShieldAlert className="mini-icon" /> API Key Missing
            </span>
          )}

          <button className="icon-btn" onClick={() => setIsSettingsOpen(true)} title="Settings">
            <Settings className="icon" />
          </button>
        </div>
      </header>

      {/* 2. Main Studio Dashboard Layout */}
      <div className="studio-layout">
        
        {/* Left Sidebar: Schema Tree & Query Logs */}
        <aside className="studio-sidebar">
          <div className="sidebar-section glassmorphism flex-grow overflow-auto scrollbar-thin">
            <SchemaBrowser schema={schema} loading={schemaLoading} />
          </div>
          <div className="sidebar-section glassmorphism h-64 overflow-auto scrollbar-thin mt-4">
            <QueryHistory 
              history={history} 
              onSelectHistoryItem={handleSelectHistoryItem}
              onClearHistory={handleClearHistory}
            />
          </div>
        </aside>

        {/* Center/Right Panel: Query Inputs, Table Grids, SVG Charts */}
        <main className="studio-main scrollbar-thin">
          
          {/* Query Center Card */}
          <div className="query-center-card glassmorphism">
            <div className="query-inputs-flex">
              {/* Left Column: Voice Recorder */}
              <div className="voice-recorder-column">
                <AudioRecorder 
                  onRecordComplete={handleRecordComplete} 
                  isTranscribing={isTranscribing}
                  hasApiKey={hasApiKey}
                />
              </div>

              {/* Right Column: Text Input & Suggestions */}
              <div className="text-query-column">
                <div className="input-search-bar">
                  <Search className="search-icon" />
                  <input
                    type="text"
                    placeholder="Ask standard query like 'Who is our top buyer?'..."
                    className="query-text-input"
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleQuerySubmit()}
                  disabled={loading || isRunningSql || isTranscribing}
                />
                <button 
                  className="send-query-btn"
                  onClick={() => handleQuerySubmit()}
                  disabled={loading || isRunningSql || isTranscribing || !prompt.trim()}
                >
                  <Send className="send-icon" />
                </button>
              </div>

              {/* Query Quick Toggles */}
              <div className="quick-prompts-row mt-3">
                <span className="prompts-label">Quick Prompts:</span>
                <div className="prompts-flex">
                  {quickPrompts.map((p, idx) => (
                    <button
                      key={idx}
                      className="quick-prompt-btn text-xs"
                      onClick={() => { setPrompt(p.text); handleQuerySubmit(p.text); }}
                      disabled={loading || isRunningSql || isTranscribing}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Execution States & Results Dashboard */}
        {loading ? (
          <div className="execution-loader-card glassmorphism text-center">
            <div className="loading-spinner-container mb-4">
              <RefreshCw className="animate-spin large-spinner text-violet-500" />
            </div>
            <h3>Analyzing Query & Fetching Results...</h3>
            <p className="text-muted mt-2">GPT-4 is mapping schema definitions and executing SQL compilation.</p>
          </div>
        ) : (
          <>
            {/* SVG Visualizer (render if rows are loaded successfully) */}
            {result && result.rows && result.rows.length >= 2 && (
              <QueryVisualizer rows={result.rows} />
            )}

            {/* Results Data Grid & SQL details */}
            <ResultsView 
              result={result} 
              error={error} 
              onRunSql={handleRunSqlDirect}
              isRunningSql={isRunningSql}
            />
          </>
        )}

        </main>
      </div>

      {/* Settings Modal Config */}
      <SettingsModal 
        isOpen={isSettingsOpen} 
        onClose={() => setIsSettingsOpen(false)}
        onSchemaUpdate={(newSchema) => setSchema(newSchema)}
      />
    </div>
  );
}
