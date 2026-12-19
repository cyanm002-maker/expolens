import { useState } from 'react';

function App() {
  const [count, setCount] = useState(0);

  return (
    <main className="app">
      <h1>ExoLens</h1>
      <p>React frontend powered by Webpack 5 and Babel (JavaScript).</p>
      <button type="button" onClick={() => setCount((c) => c + 1)}>
        Count is {count}
      </button>
    </main>
  );
}

export default App;
