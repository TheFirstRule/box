import React, { useState } from 'react';
import './App.css';
import VideoPlayer from './player';
import SQLFileHandler from './components/SQLFileHandler';

function App() {
  const [tables, setTables] = useState([]);
  const [currentDb, setCurrentDb] = useState(null);
  const [showSqlHandler, setShowSqlHandler] = useState(false);

  const handleOpenDatabase = async () => {
    setShowSqlHandler(true);
  };

  return (
    <div className="App">
      <VideoPlayer/>
      <div className='result'> 
        <button className='scan-butt'>Анализ</button>
        <h1>Результат</h1>
        <div className='rate-container'>
          <p>Оценка модели: </p>
          <p>Время: 3.12 сек. </p>
          <p>Throw с 91.5%</p>
        </div>
        <div className='decidion-container'>
          <p>Решение: </p>
          <p>Модель: True</p>
          <p>Оператор</p>
        </div>
        <div className='result-buttons'>
          <button className='inc'>Inc</button>
          <button className='no-inc'>No inc</button>
        </div>
        <div className='db-button'>
          <button className='open-database' onClick={handleOpenDatabase}>
            {currentDb ? 'Сменить базу данных' : 'Открыть базу данных'}
          </button>
          {currentDb && (
            <p className="current-db">Текущая БД: {currentDb.split('\\').pop()}</p>
          )}
          {tables.length > 0 && (
            <div className='tables-list'>
              <h3>Таблицы в базе данных:</h3>
              <ul>
                {tables.map((table, index) => (
                  <li key={index}>{table}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
      
      {showSqlHandler && (
        <div className="modal-overlay">
          <div className="modal-content">
            <button className="close-modal" onClick={() => setShowSqlHandler(false)}>×</button>
            <SQLFileHandler onClose={() => setShowSqlHandler(false)} />
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
