import { useState } from 'react';
import { Table, Key, ChevronDown, ChevronRight, Hash, Type, Link, Database } from 'lucide-react';

interface ColumnMetadata {
  name: string;
  type: string;
  notNull: boolean;
  isPrimaryKey: boolean;
  defaultValue: string | null;
}

interface ForeignKeyMetadata {
  fromColumn: string;
  toTable: string;
  toColumn: string;
}

interface TableMetadata {
  columns: ColumnMetadata[];
  foreignKeys: ForeignKeyMetadata[];
}

type DatabaseSchema = Record<string, TableMetadata>;

interface SchemaBrowserProps {
  schema: DatabaseSchema | null;
  loading: boolean;
}

export default function SchemaBrowser({ schema, loading }: SchemaBrowserProps) {
  const [expandedTables, setExpandedTables] = useState<Record<string, boolean>>({});

  const toggleTable = (tableName: string) => {
    setExpandedTables(prev => ({
      ...prev,
      [tableName]: !prev[tableName]
    }));
  };

  if (loading) {
    return (
      <div className="schema-browser loading">
        <div className="skeleton title-skeleton"></div>
        <div className="skeleton item-skeleton"></div>
        <div className="skeleton item-skeleton"></div>
        <div className="skeleton item-skeleton"></div>
      </div>
    );
  }

  if (!schema || Object.keys(schema).length === 0) {
    return (
      <div className="schema-browser empty text-center">
        <Database className="large-icon mx-auto opacity-30 mb-2" />
        <p className="text-muted">No schema information loaded.</p>
      </div>
    );
  }

  return (
    <div className="schema-browser">
      <div className="schema-header">
        <Database className="header-icon" />
        <h3>Database Schema</h3>
      </div>
      <div className="tables-list">
        {Object.entries(schema).map(([tableName, metadata]) => {
          const isExpanded = expandedTables[tableName];
          return (
            <div key={tableName} className="table-item glass-card-hover">
              <div className="table-item-header" onClick={() => toggleTable(tableName)}>
                <div className="table-name-flex">
                  <Table className="table-icon" />
                  <span className="table-name">{tableName}</span>
                  <span className="column-count">({metadata.columns.length})</span>
                </div>
                {isExpanded ? <ChevronDown className="arrow-icon" /> : <ChevronRight className="arrow-icon" />}
              </div>

              {isExpanded && (
                <div className="table-columns-details animate-slide-down">
                  <div className="columns-header">Columns</div>
                  {metadata.columns.map((col) => (
                    <div key={col.name} className="column-row">
                      <div className="column-info">
                        {col.isPrimaryKey ? (
                          <span title="Primary Key"><Key className="key-icon pk" /></span>
                        ) : (
                          <div className="type-icon-spacer">
                            {col.type.toLowerCase().includes('int') ? (
                              <Hash className="type-icon" />
                            ) : (
                              <Type className="type-icon" />
                            )}
                          </div>
                        )}
                        <span className={`column-name ${col.isPrimaryKey ? 'bold' : ''}`}>{col.name}</span>
                      </div>
                      <span className="column-type">{col.type}</span>
                    </div>
                  ))}

                  {metadata.foreignKeys && metadata.foreignKeys.length > 0 && (
                    <>
                      <div className="columns-header border-top-thin mt-2">Relationships</div>
                      {metadata.foreignKeys.map((fk, idx) => (
                        <div key={idx} className="relationship-row" title={`${fk.fromColumn} points to ${fk.toTable}.${fk.toColumn}`}>
                          <Link className="link-icon" />
                          <span className="relationship-text">
                            <strong>{fk.fromColumn}</strong> &rarr; {fk.toTable}({fk.toColumn})
                          </span>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
