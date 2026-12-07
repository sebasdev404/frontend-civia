'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { ArrowRight, Loader2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { DEMO_EMAIL } from '@/lib/demo/data';
import { safeReturnTo } from '@/lib/session';
import logo from '../../../public/logo.png';
import styles from './login.module.scss';

export default function DemoLogin() {
  const { login } = useAuth();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function enterDemo() {
    setLoading(true);
    setError('');
    try {
      await login(DEMO_EMAIL, '');
      router.replace(safeReturnTo(new URLSearchParams(window.location.search).get('next')));
    } catch {
      setError('No se pudo abrir la demostración. Vuelve a intentarlo.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className={styles['login-wrapper']}>
      <section className={styles['login-card']} aria-labelledby="demo-title">
        <header className={styles['brand-header']}>
          <Image src={logo} className={styles['brand-logo']} alt="" width={80} priority />
          <h1 id="demo-title" className={styles['brand-title']}>Orden para Neiva</h1>
          <p className={styles['brand-motto']}>Demostración con datos históricos de la plataforma</p>
        </header>
        <div className={styles['login-form']}>
          {error && <p role="alert" className={styles['error-banner']}>{error}</p>}
          <button type="button" className={styles['submit-btn']} onClick={() => void enterDemo()} disabled={loading}>
            {loading ? <><Loader2 size={18} aria-hidden="true" /> Abriendo…</> : <>Entrar a la demo <ArrowRight size={18} aria-hidden="true" /></>}
          </button>
        </div>
        <p className={styles['footer-security']}>Acceso de demostración sin contraseña.</p>
      </section>
    </main>
  );
}
