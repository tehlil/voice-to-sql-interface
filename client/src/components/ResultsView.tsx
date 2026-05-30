import React, { useState, useEffect } from 'react';
import { Play, Copy, Check, FileDown, ArrowUpDown, Info, Zap, Sparkles } from 'lucide-react';

export interface ResultObject {
  sql: string;
  explanation: string;
  rows: any[];
  columns: string[];
  complexity?: string;
  healed?: boolean;
}

interface ResultsViewProps {
  result: ResultObject | null;
  error: string;
  onRunSql: (sql: string) => void;
  isRunningSql: boolean;
}

export default function ResultsView({ result, error, onRunSql, isRunningSql }: ResultsViewProps) {
  const [copied, setCopied] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [sortConfig, setSortConfig] = useState<{ key: string | null; direction: 'asc' | 'desc' }>({ key: null, direction: 'asc' });
  const [editableSql, setEditableSql] = useState<string>('');
  const [isEditingSql, setIsEditingSql] = useState<boolean>(false);
  const itemsPerPage = 8;

  useEffect(() => {
    if (result && result.sql) {
      setEditableSql(result.sql);
      setIsEditingSql(false);
      setCurrentPage(1);
      setSearchTerm('');
    }
  }, [result]);

  const rawDialect = localStorage.getItem('db_dialect') || 'sqlite';
  const dialectName = rawDialect === 'sqlite' ? 'SQLite' : rawDialect === 'postgres' ? 'PostgreSQL' : 'MySQL';

  if (error && !result) {
    return (
      <div className="results-container error-state glassmorphism animate-fade-in">
        <div className="results-header error">
          <h3 className="flex items-center gap-2">
            <Info className="icon" /> Execution Failed
          </h3>
        </div>
        <div className="error-body">
          <p className="error-message">{error}</p>
        </div>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="results-container empty-state glassmorphism text-center">
        <Sparkles className="large-icon animate-pulse text-violet-400 opacity-60 mb-3" />
        <h3>Awaiting Input</h3>
        <p className="text-muted">Record a voice command or type a query, then execute to inspect database outputs.</p>
      </div>
    );
  }

  const { sql, explanation, rows, columns, complexity, healed } = result;

  const handleCopySql = () => {
    navigator.clipboard.writeText(editableSql || sql);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExecuteEditedSql = () => {
    if (onRunSql && editableSql) {
      onRunSql(editableSql);
    }
  };

  const handleSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const sortedRows = React.useMemo(() => {
    if (!rows) return [];
    let sortableRows = [...rows];
    if (sortConfig.key !== null) {
      const key = sortConfig.key;
      sortableRows.sort((a, b) => {
        const valA = a[key];
        const valB = b[key];

        if (valA == null) return 1;
        if (valB == null) return -1;

        if (typeof valA === 'number' && typeof valB === 'number') {
          return sortConfig.direction === 'asc' ? valA - valB : valB - valA;
        }

        const strA = String(valA).toLowerCase();
        const strB = String(valB).toLowerCase();
        if (strA < strB) {
          return sortConfig.direction === 'asc' ? -1 : 1;
        }
        if (strA > strB) {
          return sortConfig.direction === 'asc' ? 1 : -1;
        }
        return 0;
      });
    }
    return sortableRows;
  }, [rows, sortConfig]);

  const filteredRows = sortedRows.filter(row => {
    return Object.values(row).some(val => 
      String(val).toLowerCase().includes(searchTerm.toLowerCase())
    );
  });

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / itemsPerPage));
  const paginatedRows = filteredRows.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  const handleExportCSV = () => {
    if (!rows || rows.length === 0) return;
    
    const headers = columns.join(',');
    const csvRows = rows.map(row => 
      columns.map(col => {
        const val = row[col];
        const escaped = String(val).replace(/"/g, '""');
        return `"${escaped}"`;
      }).join(',')
    );
    
    const csvContent = [headers, ...csvRows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `query_result_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getComplexityClass = (comp?: string) => {
    switch (comp?.toLowerCase()) {
      case 'easy': return 'complexity-easy';
      case 'medium': return 'complexity-medium';
      case 'hard': return 'complexity-hard';
      default: return 'complexity-none';
    }
  };

  return (
    <div className="results-container glassmorphism animate-fade-in">
      <div className="results-header">
        <div className="header-title-flex">
          <h3>Query Results</h3>
          <span className={`complexity-badge ${getComplexityClass(complexity)}`}>
            {complexity || 'Calculated'} Complexity
          </span>
          {healed && (
            <span className="healed-badge animate-pulse" title="The query generated an initial error, but was automatically corrected.">
              <Zap className="mini-icon" /> Self-Healed
            </span>
          )}
        </div>
        
        {rows && rows.length > 0 && (
          <button className="export-btn flex items-center gap-1" onClick={handleExportCSV}>
            <FileDown className="mini-icon" /> Export CSV
          </button>
        )}
      </div>

      <div className="sql-panel">
        <div className="sql-panel-header">
          <span className="panel-label">Generated {dialectName} Query</span>
          <div className="sql-actions">
            {isEditingSql ? (
              <>
                <button className="action-btn cancel-edit" onClick={() => { setEditableSql(sql); setIsEditingSql(false); }}>
                  Cancel
                </button>
                <button className="action-btn save-run flex items-center gap-1" onClick={handleExecuteEditedSql} disabled={isRunningSql}>
                  <Play className="mini-icon" /> Run Query
                </button>
              </>
            ) : (
              <button className="action-btn edit-sql" onClick={() => setIsEditingSql(true)}>
                Edit SQL
              </button>
            )}
            <button className="action-btn copy-sql flex items-center gap-1" onClick={handleCopySql}>
              {copied ? <Check className="mini-icon text-green-400" /> : <Copy className="mini-icon" />}
              {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>
        </div>

        <div className="sql-code-container">
          {isEditingSql ? (
            <textarea
              className="sql-editor-textarea font-mono"
              value={editableSql}
              onChange={(e) => setEditableSql(e.target.value)}
              rows={4}
            />
          ) : (
            <pre className="sql-code font-mono">
              <code>{editableSql || sql}</code>
            </pre>
          )}
        </div>
      </div>

      {explanation && (
        <div className="explanation-panel">
          <Info className="explanation-icon" />
          <p className="explanation-text">{explanation}</p>
        </div>
      )}

      {error ? (
        <div className="status-message error mt-4 p-4" style={{ margin: 0, fontSize: '0.85rem' }}>
          <Info className="mini-icon flex-shrink-0" />
          <span>{error}</span>
        </div>
      ) : (
        <div className="grid-panel mt-4">
          <div className="grid-controls">
            <div className="search-box-container">
              <input
                type="text"
                placeholder="Search results..."
                className="search-input"
                value={searchTerm}
                onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1); }}
              />
            </div>
            <div className="row-info">
              Returned <strong className="text-violet-400">{rows ? rows.length : 0}</strong> records
            </div>
          </div>

          {!rows || rows.length === 0 ? (
            <div className="empty-grid text-center py-6">
              <p className="text-muted">Query successfully executed, but returned no matching database rows.</p>
            </div>
          ) : (
            <>
              <div className="table-responsive">
                <table className="results-table">
                  <thead>
                    <tr>
                      {columns.map(col => (
                        <th key={col} onClick={() => handleSort(col)} className="clickable-th">
                          <div className="th-content">
                            <span>{col}</span>
                            <ArrowUpDown className="th-sort-icon" />
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedRows.map((row, idx) => (
                      <tr key={idx} className="glass-tr-hover">
                        {columns.map(col => {
                          const val = row[col];
                          return (
                            <td key={col} className={typeof val === 'number' ? 'text-right font-mono' : ''}>
                              {val === null || val === undefined ? (
                                <span className="null-placeholder">NULL</span>
                              ) : (
                                String(val)
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="pagination-controls">
                  <button
                    className="pagination-btn"
                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                    disabled={currentPage === 1}
                  >
                    Prev
                  </button>
                  <span className="pagination-text font-mono">
                    Page {currentPage} of {totalPages}
                  </span>
                  <button
                    className="pagination-btn"
                    onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                    disabled={currentPage === totalPages}
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
