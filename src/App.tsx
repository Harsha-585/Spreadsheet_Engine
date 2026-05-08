import './App.css';
import { Spreadsheet } from './components/Spreadsheet';

function App() {
  return (
    <div className="app">
      <header className="app__header">
        <h1 className="app__title">Spreadsheet Engine</h1>
        <p className="app__subtitle">
          Type values, or formulas starting with <code>=</code>. Reference cells like <code>=A1+B2</code>.
        </p>
      </header>
      <main className="app__main">
        <Spreadsheet initialRows={10} initialCols={10} />
      </main>
      <footer className="app__footer">
        <span>Supports +, −, ×, ÷, parentheses, and functions: SUM, AVG, MIN, MAX, ABS, ROUND, IF.</span>
      </footer>
    </div>
  );
}

export default App;
