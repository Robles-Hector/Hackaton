import { useState } from 'react';
import MapaRutas from './components/MapaRutas';
import Simulador from './components/Simulador';
import Verificador from './components/Verificador';

const PESTANAS = [
  { id: 'mapa', etiqueta: 'Mapa y rutas' },
  { id: 'simulador', etiqueta: 'Simulador' },
  { id: 'verificador', etiqueta: 'Verificar rumor' }
];

export default function App() {
  const [pestanaActiva, setPestanaActiva] = useState('mapa');

  return (
    <div className="app-layout">
      <header className="app-header">
        <div className="app-brand">
          <h1>RutaSegura SD</h1>
          <span>Santo Domingo de los Tsáchilas</span>
        </div>

        <nav className="tabs-nav" aria-label="Secciones principales">
          {PESTANAS.map((pestana) => (
            <button
              key={pestana.id}
              type="button"
              className={`tab-btn ${pestanaActiva === pestana.id ? 'active' : ''}`}
              onClick={() => setPestanaActiva(pestana.id)}
            >
              {pestana.etiqueta}
            </button>
          ))}
        </nav>
      </header>

      <main className="app-main">
        {pestanaActiva === 'mapa' && <MapaRutas />}
        {pestanaActiva === 'simulador' && <Simulador />}
        {pestanaActiva === 'verificador' && <Verificador />}
      </main>
    </div>
  );
}
