import { useQuery } from '@tanstack/react-query';

interface HealthResponse {
  status: string;
  database: string;
  timestamp: string;
}

async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return res.json() as Promise<HealthResponse>;
}

export function App() {
  const { data, error, isLoading } = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
    retry: false,
  });

  return (
    <main style={{ maxWidth: 820, margin: '48px auto', padding: '0 24px' }}>
      <header style={{ borderBottom: '1px solid #1e293b', paddingBottom: 16, marginBottom: 24 }}>
        <span style={{ fontSize: 12, letterSpacing: 1.5, textTransform: 'uppercase', color: '#38bdf8' }}>
          Fase 1 · Core + MCP
        </span>
        <h1 style={{ margin: '8px 0 4px', fontSize: 28 }}>Contextia</h1>
        <p style={{ margin: 0, color: '#94a3b8' }}>
          Sistema Central de Contexto, Implementaciones y Validación de Desviaciones.
        </p>
      </header>

      <section
        style={{
          background: '#111827',
          border: '1px solid #1f2937',
          borderRadius: 12,
          padding: 20,
          marginBottom: 20,
        }}
      >
        <h2 style={{ marginTop: 0, fontSize: 16 }}>Estado de la API (<code>/api/health</code>)</h2>
        {isLoading && <p style={{ color: '#94a3b8' }}>Consultando servicio...</p>}
        {error && (
          <p style={{ color: '#f87171' }}>
            Error al conectar con la API: {error instanceof Error ? error.message : 'Desconocido'}
          </p>
        )}
        {data && (
          <pre
            style={{
              background: '#020617',
              padding: 12,
              borderRadius: 8,
              overflowX: 'auto',
              color: '#34d399',
              margin: 0,
            }}
          >
            {JSON.stringify(data, null, 2)}
          </pre>
        )}
      </section>

      <section
        style={{
          background: '#111827',
          border: '1px solid #1f2937',
          borderRadius: 12,
          padding: 20,
        }}
      >
        <h2 style={{ marginTop: 0, fontSize: 16 }}>Próxima Fase</h2>
        <p style={{ color: '#cbd5e1', marginBottom: 0 }}>
          El servidor MCP Streamable HTTP está activo en <code>/mcp</code> y la API REST en{' '}
          <code>/api/v1</code>. La Bandeja de Validación del PO, Detalle de HU y Gestión de Tokens se
          construirán en Fase 2 sobre este shell.
        </p>
      </section>
    </main>
  );
}
