import Link from 'next/link';

export const metadata = { title: 'Datos de la demostración' };

export default function DataDeletionPage() {
  return (
    <main className="page">
      <header className="page-header"><h1>Restablecer datos de la demostración</h1></header>
      <p>Para borrar las modificaciones de prueba y volver a los ejemplos originales, elimina los datos de este sitio desde la configuración de tu navegador. Después, vuelve a abrir la demostración.</p>
      <Link className="btn-secondary" href="/login">Volver a la demostración</Link>
    </main>
  );
}
