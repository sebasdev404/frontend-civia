import Link from 'next/link';

export const metadata = { title: 'Privacidad de la demostración' };

export default function PrivacyPage() {
  return (
    <main className="page">
      <header className="page-header"><h1>Privacidad de la demostración</h1></header>
      <p>Esta copia muestra un corte histórico de Orden para Neiva. Las identidades, datos de contacto y textos personales se reservan en la demostración. Las acciones de prueba se conservan en el navegador que las realizó.</p>
      <p>Para recorrer la plataforma, usa nombres, archivos y datos de ejemplo.</p>
      <Link className="btn-secondary" href="/login">Volver a la demostración</Link>
    </main>
  );
}
