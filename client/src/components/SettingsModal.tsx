import { useState, useEffect } from 'react';
import { Settings, Key, Database, RefreshCw, X, ShieldAlert, CheckCircle } from 'lucide-react';

const API_URL = 'http://localhost:5000/api';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSchemaUpdate?: (schema: any) => void;
}

export default function SettingsModal({ isOpen, onClose, onSchemaUpdate }: SettingsModalProps) {
  const [apiKey, setApiKey] = useState<string>('');
  const [isDbResetting, setIsDbResetting] = useState<boolean>(false);
  const [resetMessage, setResetMessage] = useState<string>('');
  const [dbStatus, setDbStatus] = useState<string>('Checking...');

  // Multi-DB fields
  const [dialect, setDialect] = useState<'sqlite' | 'postgres' | 'mysql'>('sqlite');
  const [sqliteUseSandbox, setSqliteUseSandbox] = useState<boolean>(true);
  const [sqlitePath, setSqlitePath] = useState<string>('');
  const [useConnString, setUseConnString] = useState<boolean>(false);
  const [connString, setConnString] = useState<string>('');
  const [host, setHost] = useState<string>('localhost');
  const [port, setPort] = useState<string>('');
  const [user, setUser] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [database, setDatabase] = useState<string>('');

  useEffect(() => {
    const savedKey = localStorage.getItem('openai_api_key') || '';
    setApiKey(savedKey);

    const savedDialect = (localStorage.getItem('db_dialect') as any) || 'sqlite';
    setDialect(savedDialect);

    const savedSqliteSandbox = localStorage.getItem('db_sqlite_use_sandbox') !== 'false';
    setSqliteUseSandbox(savedSqliteSandbox);

    setSqlitePath(localStorage.getItem('db_sqlite_path') || '');
    setUseConnString(localStorage.getItem('db_use_conn_string') === 'true');
    setConnString(localStorage.getItem('db_conn_string') || '');
    setHost(localStorage.getItem('db_host') || 'localhost');
    setPort(localStorage.getItem('db_port') || '');
    setUser(localStorage.getItem('db_user') || '');
    setPassword(localStorage.getItem('db_password') || '');
    setDatabase(localStorage.getItem('db_database') || '');
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      checkDbHealth();
    }
  }, [isOpen, dialect, sqliteUseSandbox, useConnString]);

  const checkDbHealth = async () => {
    setDbStatus('Testing connection...');
    try {
      const headers: Record<string, string> = {
        'x-db-dialect': dialect,
      };

      if (dialect === 'sqlite') {
        if (!sqliteUseSandbox && sqlitePath) {
          headers['x-db-connection-string'] = sqlitePath;
        }
      } else {
        if (useConnString && connString) {
          headers['x-db-connection-string'] = connString;
        } else {
          if (host) headers['x-db-host'] = host;
          if (port) headers['x-db-port'] = port;
          else headers['x-db-port'] = dialect === 'postgres' ? '5432' : '3306';
          if (user) headers['x-db-user'] = user;
          if (password) headers['x-db-password'] = password;
          if (database) headers['x-db-database'] = database;
        }
      }

      const res = await fetch(`${API_URL}/schema`, { headers });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setDbStatus('Connected');
        } else {
          setDbStatus('Error: ' + data.error);
        }
      } else {
        setDbStatus('Error connecting to backend');
      }
    } catch (e) {
      setDbStatus('Backend offline (Port 5000)');
    }
  };

  const handleSaveSettings = () => {
    localStorage.setItem('openai_api_key', apiKey);
    localStorage.setItem('db_dialect', dialect);
    localStorage.setItem('db_sqlite_use_sandbox', String(sqliteUseSandbox));
    localStorage.setItem('db_sqlite_path', sqlitePath);
    localStorage.setItem('db_use_conn_string', String(useConnString));
    localStorage.setItem('db_conn_string', connString);
    localStorage.setItem('db_host', host);
    localStorage.setItem('db_port', port);
    localStorage.setItem('db_user', user);
    localStorage.setItem('db_password', password);
    localStorage.setItem('db_database', database);

    onClose();
    // Dispatch standard event to reload App.tsx active connection
    window.dispatchEvent(new Event('storage'));
  };

  const handleResetDb = async () => {
    if (!confirm('Are you sure you want to reset the SQLite database? All custom modifications will be lost.')) return;
    setIsDbResetting(true);
    setResetMessage('');
    try {
      const res = await fetch(`${API_URL}/reset-db`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setResetMessage('Database seeded successfully!');
        if (onSchemaUpdate) onSchemaUpdate(data.schema);
      } else {
        setResetMessage('Error resetting database: ' + data.error);
      }
    } catch (e) {
      setResetMessage('Network error resetting database.');
    } finally {
      setIsDbResetting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="modal-overlay">
      <div className="modal-content glassmorphism" style={{ maxWidth: '550px' }}>
        <div className="modal-header">
          <h2 className="gradient-text flex items-center gap-2">
            <Settings className="icon" /> Studio Connection settings
          </h2>
          <button className="close-btn" onClick={onClose}>
            <X className="icon" />
          </button>
        </div>

        <div className="modal-body scrollbar-thin" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
          {/* Section 1: OpenAI Key */}
          <div className="settings-section">
            <label className="settings-label">
              <Key className="inline-icon" /> OpenAI API Key
            </label>
            <p className="settings-desc">
              Stored locally in your browser. Used for Whisper audio transcribing and GPT-4 query parsing.
            </p>
            <div className="api-key-input-container">
              <input
                type="password"
                className="text-input"
                placeholder="sk-proj-..."
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
              />
              {apiKey ? (
                <span className="key-badge active">Key Configured</span>
              ) : (
                <span className="key-badge warning">
                  <ShieldAlert className="mini-icon" /> Key Missing
                </span>
              )}
            </div>
          </div>

          {/* Section 2: Database Connection Options */}
          <div className="settings-section border-top">
            <label className="settings-label">
              <Database className="inline-icon" /> Database Connection
            </label>
            
            <div className="form-group mt-2">
              <label className="input-label-dim">Database Type (Dialect)</label>
              <select 
                className="select-input w-full"
                value={dialect}
                onChange={(e) => setDialect(e.target.value as any)}
              >
                <option value="sqlite">SQLite (Local/File)</option>
                <option value="postgres">PostgreSQL</option>
                <option value="mysql">MySQL</option>
              </select>
            </div>

            {/* Dialect: SQLite Details */}
            {dialect === 'sqlite' && (
              <div className="dialect-options mt-3 animate-fade-in">
                <div className="flex items-center gap-4 mb-2">
                  <label className="flex items-center gap-2 cursor-pointer text-sm">
                    <input 
                      type="radio" 
                      checked={sqliteUseSandbox} 
                      onChange={() => setSqliteUseSandbox(true)}
                    />
                    Use seeded sandbox (retail.db)
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-sm">
                    <input 
                      type="radio" 
                      checked={!sqliteUseSandbox} 
                      onChange={() => setSqliteUseSandbox(false)}
                    />
                    Custom local SQLite file
                  </label>
                </div>

                {!sqliteUseSandbox && (
                  <div className="form-group animate-slide-down">
                    <label className="input-label-dim">SQLite Database file path</label>
                    <input
                      type="text"
                      className="text-input w-full"
                      placeholder="e.g. C:/data/my-store.db"
                      value={sqlitePath}
                      onChange={(e) => setSqlitePath(e.target.value)}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Dialect: Postgres or MySQL Details */}
            {(dialect === 'postgres' || dialect === 'mysql') && (
              <div className="dialect-options mt-3 animate-fade-in">
                <div className="flex items-center gap-4 mb-2">
                  <label className="flex items-center gap-2 cursor-pointer text-sm">
                    <input 
                      type="radio" 
                      checked={!useConnString} 
                      onChange={() => setUseConnString(false)}
                    />
                    Host Credentials
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-sm">
                    <input 
                      type="radio" 
                      checked={useConnString} 
                      onChange={() => setUseConnString(true)}
                    />
                    Connection String URL
                  </label>
                </div>

                {useConnString ? (
                  <div className="form-group animate-slide-down">
                    <label className="input-label-dim">{dialect === 'postgres' ? 'PostgreSQL Connection URL' : 'MySQL Connection URI'}</label>
                    <input
                      type="text"
                      className="text-input w-full"
                      placeholder={dialect === 'postgres' ? 'postgres://user:pass@host:port/db' : 'mysql://user:pass@host:port/db'}
                      value={connString}
                      onChange={(e) => setConnString(e.target.value)}
                    />
                  </div>
                ) : (
                  <div className="credentials-grid animate-slide-down">
                    <div className="form-row flex gap-2">
                      <div className="form-group flex-grow">
                        <label className="input-label-dim">Host</label>
                        <input
                          type="text"
                          className="text-input w-full"
                          placeholder="localhost"
                          value={host}
                          onChange={(e) => setHost(e.target.value)}
                        />
                      </div>
                      <div className="form-group" style={{ width: '100px' }}>
                        <label className="input-label-dim">Port</label>
                        <input
                          type="text"
                          className="text-input w-full"
                          placeholder={dialect === 'postgres' ? '5432' : '3306'}
                          value={port}
                          onChange={(e) => setPort(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="form-row flex gap-2 mt-2">
                      <div className="form-group flex-grow">
                        <label className="input-label-dim">Username</label>
                        <input
                          type="text"
                          className="text-input w-full"
                          placeholder="root / postgres"
                          value={user}
                          onChange={(e) => setUser(e.target.value)}
                        />
                      </div>
                      <div className="form-group flex-grow">
                        <label className="input-label-dim">Password</label>
                        <input
                          type="password"
                          className="text-input w-full"
                          placeholder="••••••••"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className="form-group mt-2">
                      <label className="input-label-dim">Database Name</label>
                      <input
                        type="text"
                        className="text-input w-full"
                        placeholder="e.g. production_db"
                        value={database}
                        onChange={(e) => setDatabase(e.target.value)}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* DB Health Status bar */}
            <div className="status-flex mt-4 p-2 bg-slate-900/40 rounded flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className={`status-dot ${dbStatus === 'Connected' ? 'active' : dbStatus === 'Testing connection...' ? 'active animate-pulse bg-amber-500' : 'inactive'}`}></span>
                <span className="status-text text-sm truncate" style={{ maxWidth: '280px' }}>{dbStatus}</span>
              </div>
              <button 
                className="button button-secondary flex items-center gap-1" 
                onClick={(e) => { e.preventDefault(); checkDbHealth(); }} 
                title="Test Connection"
                style={{ padding: '4px 8px', fontSize: '0.75rem', height: 'auto' }}
              >
                <RefreshCw className="mini-icon" /> Test
              </button>
            </div>
          </div>

          {/* Section 3: Reset Sandbox DB (Visible only when in SQLite Sandbox Mode) */}
          {dialect === 'sqlite' && sqliteUseSandbox && (
            <div className="settings-section border-top">
              <label className="settings-label">
                <RefreshCw className="inline-icon" /> Reset Sandbox database
              </label>
              <p className="settings-desc">
                Restores the local sandbox SQLite database back to its default seeded state (Customers, Products, Orders).
              </p>
              <button
                className="button button-warning flex items-center justify-center gap-2 mt-2"
                onClick={handleResetDb}
                disabled={isDbResetting}
              >
                {isDbResetting ? (
                  <>
                    <RefreshCw className="animate-spin icon" /> Resetting...
                  </>
                ) : (
                  'Reset Sandbox'
                )}
              </button>
              {resetMessage && (
                <div className={`status-message ${resetMessage.includes('seeded') ? 'success' : 'error'} mt-2`}>
                  {resetMessage.includes('seeded') ? <CheckCircle className="mini-icon" /> : <ShieldAlert className="mini-icon" />}
                  <span>{resetMessage}</span>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button className="button button-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="button button-primary" onClick={handleSaveSettings}>
            Save Connections
          </button>
        </div>
      </div>
    </div>
  );
}
