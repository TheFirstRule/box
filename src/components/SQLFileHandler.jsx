import React, { useState, useEffect } from 'react';
import initSqlJs from 'sql.js';
import sqlWasm from 'sql.js/dist/sql-wasm.wasm';

const SQLITE_SCHEMA = `
CREATE TABLE IF NOT EXISTS Camera (
    camera_id INTEGER PRIMARY KEY,
    location TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS Box (
    box_id INTEGER PRIMARY KEY,
    type TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS Personnel (
    employee_id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    position TEXT NOT NULL,
    incidents_count INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS Video (
    video_id INTEGER PRIMARY KEY,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    camera_id INTEGER,
    FOREIGN KEY (camera_id) REFERENCES Camera(camera_id)
);

CREATE TABLE IF NOT EXISTS Incident (
    incident_id INTEGER PRIMARY KEY,
    incident_time TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    description TEXT,
    video_id INTEGER NOT NULL,
    box_id INTEGER NOT NULL,
    employee_id INTEGER,
    camera_id INTEGER NOT NULL,
    FOREIGN KEY (video_id) REFERENCES Video(video_id),
    FOREIGN KEY (box_id) REFERENCES Box(box_id),
    FOREIGN KEY (employee_id) REFERENCES Personnel(employee_id),
    FOREIGN KEY (camera_id) REFERENCES Camera(camera_id)
);
`;

const SQLFileHandler = ({ onClose }) => {
  const [db, setDb] = useState(null);
  const [results, setResults] = useState([]);
  const [error, setError] = useState(null);
  const [fileName, setFileName] = useState('');
  const [SQL, setSQL] = useState(null);

  useEffect(() => {
    initSqlJs({
      locateFile: () => sqlWasm
    }).then(sql => {
      setSQL(sql);
      const newDb = new sql.Database();
      setDb(newDb);
    }).catch(err => {
      setError('Failed to load SQL.js: ' + err.message);
    });
  }, []);

  const processInsertStatement = (sql) => {
    return sql.replace(/INSERT\s+INTO\s+(\w+)\s*\(([^)]+)\)\s*VALUES\s*([^;]+);/gi, (match, table, columns, values) => {
      const columnsList = columns.split(',').map(c => c.trim());
      
      const idColumn = columnsList[0].toLowerCase();
      if (!idColumn.endsWith('_id')) {
        return match;
      }

      columnsList.shift();

      const valuePattern = /\(([^)]+)\)/g;
      const valueSets = [];
      let valueMatch;
      
      while ((valueMatch = valuePattern.exec(values)) !== null) {
        const valueSet = valueMatch[1].split(',').map(v => v.trim());
        valueSet.shift();
        valueSets.push(`(${valueSet.join(', ')})`);
      }

      return `INSERT INTO ${table} (${columnsList.join(', ')}) VALUES ${valueSets.join(',\n    ')};`;
    });
  };

  const convertMySQLToSQLite = (sql) => {
    sql = processInsertStatement(sql);

    sql = sql.replace(/CREATE\s+DATABASE\s+[^;]+;/gi, '');
    sql = sql.replace(/USE\s+[^;]+;/gi, '');

    sql = sql.replace(/AUTO_INCREMENT/gi, 'AUTOINCREMENT');

    sql = sql.replace(/\bINT\b(?:\(\d+\))?/gi, 'INTEGER');
    sql = sql.replace(/VARCHAR\(\d+\)/gi, 'TEXT');
    sql = sql.replace(/DATETIME/gi, 'TEXT');

    sql = sql.replace(/COMMENT\s+'[^']*'/gi, '');
    sql = sql.replace(/COMMENT\s+"[^"]*"/gi, '');

    const delimiterPattern = /DELIMITER\s+\$\$([\s\S]*?)\$\$/g;
    sql = sql.replace(delimiterPattern, (match, p1) => {
      return p1.replace(/\$\$/g, ';');
    });

    sql = sql.replace(/DELIMITER\s+[^\n]+/gi, '');

    sql = sql.replace(/FOR\s+EACH\s+ROW/gi, '');

    return sql;
  };

  const parseSqlStatements = (content) => {
    let sql = content
      .replace(/CREATE\s+DATABASE\s+[^;]+;/gi, '')
      .replace(/USE\s+[^;]+;/gi, '')
      .replace(/AUTO_INCREMENT/gi, 'AUTOINCREMENT')
      .replace(/\bINT\b(?:\(\d+\))?/gi, 'INTEGER')
      .replace(/VARCHAR\(\d+\)/gi, 'TEXT')
      .replace(/DATETIME/gi, 'TEXT')
      .replace(/COMMENT\s+'[^']*'/gi, '')
      .replace(/COMMENT\s+"[^"]*"/gi, '');

    sql = sql
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/--[^\n]*/g, '');

    const statements = [];
    let currentStatement = '';
    let inTrigger = false;
    let bracketCount = 0;

    const lines = sql.split('\n');

    for (const line of lines) {
      const trimmedLine = line.trim();
      
      if (!trimmedLine) continue;

      if (trimmedLine.toUpperCase().includes('CREATE TRIGGER')) {
        inTrigger = true;
        bracketCount = 0;
      }

      if (inTrigger) {
        if (trimmedLine.toUpperCase().includes('BEGIN')) {
          bracketCount++;
        }
        if (trimmedLine.toUpperCase().includes('END')) {
          bracketCount--;
          if (bracketCount === 0) {
            currentStatement += line;
            if (currentStatement.trim()) {
              statements.push(currentStatement.trim());
            }
            currentStatement = '';
            inTrigger = false;
            continue;
          }
        }
        currentStatement += line + '\n';
        continue;
      }

      if (trimmedLine.includes(';')) {
        const parts = trimmedLine.split(';');
        for (let i = 0; i < parts.length - 1; i++) {
          const stmt = currentStatement + parts[i] + ';';
          if (stmt.trim() && !stmt.trim().toUpperCase().startsWith('CREATE DATABASE') && !stmt.trim().toUpperCase().startsWith('USE')) {
            statements.push(stmt.trim());
          }
          currentStatement = '';
        }
        currentStatement = parts[parts.length - 1];
      } else {
        currentStatement += line + '\n';
      }
    }

    if (currentStatement.trim() && !currentStatement.trim().toUpperCase().startsWith('CREATE DATABASE') && !currentStatement.trim().toUpperCase().startsWith('USE')) {
      statements.push(currentStatement.trim());
    }

    return statements;
  };

  const convertTriggerToSQLite = (triggerStmt) => {
    let stmt = triggerStmt
      .replace(/DELIMITER\s+\$\$/g, '')
      .replace(/\$\$/g, '')
      .replace(/DELIMITER\s+;/g, '')
      .replace(/FOR\s+EACH\s+ROW/gi, '')
      .trim();

    const triggerMatch = stmt.match(/CREATE\s+TRIGGER\s+(\w+)\s+AFTER\s+INSERT\s+ON\s+(\w+)\s+BEGIN([\s\S]+?)END/i);
    
    if (!triggerMatch) {
      throw new Error('Invalid trigger syntax');
    }

    const [, triggerName, tableName, triggerBody] = triggerMatch;

    const formattedBody = triggerBody
      .trim()
      .replace(/NEW\./gi, 'NEW.')
      .replace(/\s+/g, ' ')
      .replace(/;?\s*$/, ';');

    return `CREATE TRIGGER IF NOT EXISTS ${triggerName} 
AFTER INSERT ON ${tableName}
BEGIN
    ${formattedBody}
END;`.trim();
  };

  const executeSqlStatements = (content) => {
    if (!db) return;

    try {
      db.run('PRAGMA foreign_keys = ON;');

      const statements = parseSqlStatements(content);
      
      const schemaStatements = [];
      const triggerStatements = [];
      const dataStatements = [];

      statements.forEach(stmt => {
        const upperStmt = stmt.trim().toUpperCase();
        if (upperStmt.startsWith('CREATE TRIGGER')) {
          triggerStatements.push(stmt);
        } else if (upperStmt.startsWith('INSERT INTO')) {
          dataStatements.push(stmt);
        } else if (!upperStmt.startsWith('DELIMITER')) {
          schemaStatements.push(stmt);
        }
      });

      schemaStatements.forEach(stmt => {
        console.log('Executing schema statement:', stmt);
        try {
          db.run(stmt);
        } catch (err) {
          console.error('Error executing schema statement:', stmt);
          console.error('Error:', err);
          throw new Error(`Error in schema statement: ${stmt}\nError: ${err.message}`);
        }
      });

      triggerStatements.forEach(stmt => {
        console.log('Processing trigger statement:', stmt);
        try {
          const sqliteTrigger = convertTriggerToSQLite(stmt);
          console.log('Converted trigger:', sqliteTrigger);
          
          db.run(sqliteTrigger);
        } catch (err) {
          console.error('Error executing trigger statement:', stmt);
          console.error('Error:', err);
          throw new Error(`Error in trigger statement: ${stmt}\nError: ${err.message}`);
        }
      });

      dataStatements.forEach(stmt => {
        console.log('Executing data statement:', stmt);
        try {
          db.run(stmt);
        } catch (err) {
          console.error('Error executing data statement:', stmt);
          console.error('Error:', err);
          throw new Error(`Error in data statement: ${stmt}\nError: ${err.message}`);
        }
      });

      const tablesResult = db.exec("SELECT name FROM sqlite_master WHERE type='table'");
      const allResults = [];

      if (tablesResult.length > 0) {
        for (const [tableName] of tablesResult[0].values) {
          // Пропускаем системную таблицу sqlite_sequence
          if (tableName === 'sqlite_sequence') continue;
          
          try {
            const tableInfo = db.exec(`PRAGMA table_info(${tableName})`);
            const columns = tableInfo[0].values.map(col => ({
              name: col[1],
              type: col[2]
            }));

            const tableData = db.exec(`SELECT * FROM ${tableName}`);
            const values = tableData.length > 0 ? tableData[0].values : [];

            allResults.push({
              tableName,
              columns: columns.map(col => col.name),
              columnTypes: columns.map(col => col.type),
              values
            });
          } catch (err) {
            console.error(`Error processing table ${tableName}:`, err);
          }
        }
      }

      return allResults;
    } catch (err) {
      throw err;
    }
  };

  const handleFileUpload = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    setFileName(file.name);

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        if (SQL && db) {
          const newDb = new SQL.Database();
          
          newDb.run('PRAGMA foreign_keys = ON;');
          
          setDb(newDb);
          
          const content = e.target.result;
          const allResults = executeSqlStatements(content);
          
          setResults(allResults);
          setError(null);
        } else {
          throw new Error('SQL.js is not initialized');
        }
      } catch (err) {
        setError(err.message);
        setResults([]);
      }
    };
    reader.onerror = (e) => {
      setError('Error reading file: ' + e.target.error);
    };
    reader.readAsText(file);
  };

  return (
    <div className="sql-handler" style={{ padding: '20px' }}>
      <h2 style={{ marginBottom: '20px' }}>Выберите файл БД</h2>
      <input
        type="file"
        accept=".sql"
        onChange={handleFileUpload}
        style={{ marginBottom: '20px' }}
      />
      
      {fileName && (
        <div className="file-info" style={{ marginBottom: '20px' }}>
          <h3>Загруженный файл: {fileName}</h3>
        </div>
      )}
      
      {error && (
        <div className="error-message" style={{ 
          padding: '10px', 
          marginBottom: '20px', 
          backgroundColor: '#ffebee', 
          border: '1px solid #ffcdd2',
          borderRadius: '4px'
        }}>
          <h3 style={{ color: '#c62828', marginBottom: '10px' }}>Error:</h3>
          <pre style={{ margin: 0 }}>{error}</pre>
        </div>
      )}

      <div className="tables-container" style={{ display: 'grid', gap: '20px' }}>
        {results.map((result, i) => (
          <div key={i} className="results-table" style={{
            backgroundColor: '#fff',
            borderRadius: '8px',
            boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
            overflow: 'hidden'
          }}>
            <h3 style={{ 
              margin: 0, 
              padding: '15px 20px',
              backgroundColor: '#f5f5f5',
              borderBottom: '1px solid #e0e0e0'
            }}>
              Table: {result.tableName}
            </h3>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ 
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '14px'
              }}>
                <thead>
                  <tr>
                    {result.columns.map((col, j) => (
                      <th key={j} 
                          title={result.columnTypes[j]}
                          style={{
                            padding: '12px 16px',
                            textAlign: 'left',
                            borderBottom: '2px solid #e0e0e0',
                            backgroundColor: '#fafafa'
                          }}>
                        {col} <span style={{ color: '#666', fontSize: '12px' }}>({result.columnTypes[j]})</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.values.length > 0 ? (
                    result.values.map((row, k) => (
                      <tr key={k}>
                        {row.map((cell, l) => (
                          <td key={l} style={{
                            padding: '8px 16px',
                            borderBottom: '1px solid #e0e0e0'
                          }}>
                            {cell === null ? <span style={{ color: '#999' }}>NULL</span> : cell}
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td 
                        colSpan={result.columns.length} 
                        style={{
                          textAlign: 'center',
                          padding: '20px',
                          color: '#666'
                        }}>
                        Таблица пуста
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default SQLFileHandler; 