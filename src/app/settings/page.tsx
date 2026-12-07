'use client';

import { Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Activity, BrainCircuit, ExternalLink, Pencil, Plus, RefreshCw, Search, Shield, Trash2, Users } from 'lucide-react';
import { API, type OpinionModelSettings, type SystemDiagnostics } from '@/lib/api/client';
import { useAuth } from '@/context/AuthContext';
import { LoadingNotice } from '@/components/ui/LoadingNotice';
import { INITIAL_PASSWORD_PATTERN, PASSWORD_RULES, passwordPolicyError } from '@/lib/password-policy';
import { SystemStatus } from './SystemStatus';
import styles from './administration.module.scss';

interface Account {
  id: string;
  full_name: string;
  email: string;
  role: string;
  department?: string | null;
  is_active: boolean;
  account_revision: string;
  welcome_email_status?: string | null;
  welcome_email_detail?: string | null;
}

const emptyForm = { full_name: '', email: '', password: '1234', role: 'OPERADOR', department: '', is_active: true, reason: '' };
const roles: Record<string, string> = { ADMIN: 'Administrador', ALCALDE: 'Alcalde', SECRETARIO: 'Secretaría', OPERADOR: 'Operador' };
const views = [
  { id: 'users', label: 'Cuentas y permisos', icon: Users, loading: 'Cargando cuentas y permisos…' },
  { id: 'services', label: 'Estado del sistema', icon: Activity, loading: 'Consultando el estado del sistema…' },
  { id: 'analysis', label: 'Análisis de IA', icon: BrainCircuit, loading: 'Cargando el modelo de análisis…' },
] as const;
const welcomeLabels: Record<string, string> = { queued: 'En cola', retry: 'Pendiente de reintento', delivered: 'Aceptado por el servidor', failed: 'Error de envío' };
const count = new Intl.NumberFormat('es-CO');

function Settings() {
  const { user, isLoading: sessionLoading } = useAuth();
  const router = useRouter();
  const requestedView = useSearchParams().get('view');
  const activeView = views.find(({ id }) => id === (requestedView === 'connections' ? 'analysis' : requestedView)) ?? views[0];
  const view = activeView.id;
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [services, setServices] = useState<SystemDiagnostics | null>(null);
  const [analysis, setAnalysis] = useState<OpinionModelSettings | null>(null);
  const [model, setModel] = useState('');
  const [loadedView, setLoadedView] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [editor, setEditor] = useState<Account | 'new' | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [deleting, setDeleting] = useState<Account | null>(null);
  const editorName = useRef<HTMLInputElement>(null);
  const requestSequence = useRef(0);
  const loading = loadedView !== view;

  const refresh = useCallback(async () => {
    if (user?.role !== 'ADMIN') return;
    const request = ++requestSequence.current;
    setLoadedView('');
    setError('');
    try {
      if (view === 'users') {
        const data = await API.auth.getUsers();
        if (request === requestSequence.current) setAccounts(data);
      } else if (view === 'services') {
        const data = await API.system.getDiagnostics();
        if (request === requestSequence.current) setServices(data);
      } else {
        const data = await API.system.getOpinionModel();
        if (request === requestSequence.current) {
          setAnalysis(data);
          setModel(data.model);
        }
      }
    } catch (failure) {
      if (request === requestSequence.current) setError(failure instanceof Error ? failure.message : 'No se pudo consultar el servidor.');
    } finally {
      if (request === requestSequence.current) setLoadedView(view);
    }
  }, [user?.role, view]);

  // eslint-disable-next-line react-hooks/set-state-in-effect -- This effect starts the request and owns its loading state.
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { if (editor) editorName.current?.focus(); }, [editor]);

  if (sessionLoading) return <LoadingNotice label="Verificando el acceso a Configuración…" />;
  if (user?.role !== 'ADMIN') return <div className="page"><h1>Administración</h1><p>Esta sección requiere una cuenta administradora.</p><Link href="/account">Ir a mi cuenta y seguridad</Link></div>;

  function edit(account: Account | 'new') {
    setDeleting(null);
    setError('');
    setNotice('');
    setForm(account === 'new' ? emptyForm : { ...emptyForm, ...account, department: account.department ?? '' });
    setEditor(account);
  }

  async function saveAccount(event: FormEvent) {
    event.preventDefault();
    if (!editor || busy) return;
    setError('');
    setNotice('');
    if (editor === 'new' && form.password !== '1234') {
      const passwordError = passwordPolicyError(form.password);
      if (passwordError) { setError(passwordError); return; }
    }
    setBusy(true);
    try {
      let message = 'Cuenta guardada en el servidor.';
      if (editor === 'new') {
        const created = await API.auth.createUser({
          email: form.email, password: form.password, full_name: form.full_name, role: form.role, department: form.department,
        });
        message = 'Cuenta creada. ' + (created.welcome_email_detail || 'Correo de bienvenida pendiente de envío.');
      } else {
        await API.auth.updateUser(editor.id, {
          full_name: form.full_name, role: form.role, department: form.department, is_active: form.is_active,
          reason: form.reason, expected_revision: editor.account_revision,
        });
      }
      setEditor(null);
      setNotice(message);
      await refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudo guardar la cuenta.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteAccount() {
    if (!deleting || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await API.auth.deleteUser(deleting.id);
      setDeleting(null);
      setNotice('Cuenta eliminada.');
      await refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se confirmó la eliminación.');
    } finally {
      setBusy(false);
    }
  }

  async function saveModel(event: FormEvent) {
    event.preventDefault();
    if (!model || busy || loading || model === analysis?.model) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data = await API.system.setOpinionModel(model);
      setAnalysis(data);
      setModel(data.model);
      setNotice('Modelo guardado para los próximos análisis de Opinión Johan.');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudo guardar el modelo.');
    } finally {
      setBusy(false);
    }
  }

  const term = search.trim().toLocaleLowerCase('es-CO');
  const displayedAccounts = accounts.filter(account =>
    [account.full_name, account.email, account.department].join(' ').toLocaleLowerCase('es-CO').includes(term),
  );
  const selectedModel = analysis?.options.find(option => option.id === model);
  const activeModel = analysis?.options.find(option => option.id === analysis.model);

  return (
    <div className="page">
      <header className={styles.pageHeading}>
        <div><h1>Administración de Orden para Neiva</h1><p>Gestiona las cuentas, consulta el sistema y configura el análisis de opiniones.</p></div>
        <Link className="btn-secondary" href="/audit"><Shield size={17} aria-hidden="true" />Auditoría y eventos</Link>
      </header>
      <div className={styles.navigation}>
        <nav className={styles.settingsTabs} aria-label="Administración">
          {views.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" className={styles.tab} aria-pressed={view === id} disabled={busy}
              onClick={() => { setEditor(null); setDeleting(null); setNotice(''); router.replace('/settings?view=' + id, { scroll: false }); }}>
              <Icon size={17} aria-hidden="true" />{label}
            </button>
          ))}
        </nav>
        <button className="btn-secondary" disabled={loading || busy} onClick={() => void refresh()}>
          <RefreshCw size={16} aria-hidden="true" />{loading ? 'Consultando…' : 'Actualizar'}
        </button>
      </div>

      {error && <p role="alert" className={styles.error}>{error}</p>}
      {notice && <p role="status" className={styles.notice}>{notice}</p>}
      {loading && <LoadingNotice label={activeView.loading} />}

      {view === 'users' && (
        <>
          {editor && (
            <section className={styles.card} aria-labelledby="account-editor-title">
              <h2 id="account-editor-title">{editor === 'new' ? 'Nueva cuenta' : 'Editar cuenta'}</h2>
              <form onSubmit={saveAccount}>
                <fieldset disabled={busy} className={styles.form}>
                  <label>Nombre completo<input ref={editorName} required maxLength={150} value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} /></label>
                  {editor === 'new' ? (
                    <>
                      <label>Correo de acceso<input type="email" required autoComplete="off" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></label>
                      <label>Contraseña inicial<input type="password" required minLength={4} maxLength={72} pattern={INITIAL_PASSWORD_PATTERN}
                        autoComplete="new-password" aria-describedby="initial-password-help" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} />
                        <small id="initial-password-help">La contraseña inicial es 1234. Si eliges otra, {PASSWORD_RULES} El usuario podrá cambiarla en Mi cuenta.</small>
                      </label>
                    </>
                  ) : <p>Correo de acceso · {editor.email}</p>}
                  <label>Rol<select value={form.role} disabled={editor !== 'new' && editor.id === user.id} onChange={e => setForm({ ...form, role: e.target.value })}>
                    {Object.entries(roles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select></label>
                  <label>Dependencia o equipo<input maxLength={150} value={form.department} onChange={e => setForm({ ...form, department: e.target.value })} /></label>
                  {editor !== 'new' && (
                    <>
                      <label className={styles.check}><input type="checkbox" checked={form.is_active} disabled={editor.id === user.id} onChange={e => setForm({ ...form, is_active: e.target.checked })} />Cuenta activa</label>
                      <label>Motivo de la modificación<textarea required minLength={20} maxLength={2000} value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} /></label>
                      <p>Un cambio de rol o activación invalida los accesos anteriores de esa cuenta.</p>
                    </>
                  )}
                  {editor === 'new' && <p>Al guardar, el sistema pondrá en cola el correo de bienvenida con el enlace de acceso y las credenciales iniciales.</p>}
                  <div className={styles.rowActions}>
                    <button className="btn-primary">{busy ? 'Guardando…' : 'Guardar cuenta'}</button>
                    <button type="button" className="btn-secondary" onClick={() => setEditor(null)}>Cancelar</button>
                  </div>
                </fieldset>
              </form>
            </section>
          )}

          <section className={styles.panel} aria-labelledby="accounts-title" aria-busy={loading}>
            <header className={styles.panelToolbar}>
              <div>
                <h2 id="accounts-title">Usuarios</h2>
                {!loading && !error && <p>{count.format(displayedAccounts.length)} de {count.format(accounts.length)} cuentas</p>}
              </div>
              <div className={styles.accountTools}>
                <label className={styles.search}>
                  <Search size={17} aria-hidden="true" />
                  <input type="search" aria-label="Buscar usuarios" placeholder="Nombre, correo o equipo" value={search} onChange={e => setSearch(e.target.value)} />
                </label>
                <button className="btn-primary" disabled={busy} onClick={() => edit('new')}><Plus size={17} aria-hidden="true" />Crear cuenta</button>
              </div>
            </header>
            {(!loading && !error || accounts.length > 0) && (
              <div className={styles.tableScroll} role="region" aria-label="Listado de usuarios" tabIndex={0}>
                <table className={styles.accountTable} aria-labelledby="accounts-title">
                  <thead><tr><th scope="col">Usuario</th><th scope="col">Rol</th><th scope="col">Equipo</th><th scope="col">Estado</th><th scope="col">Bienvenida</th><th scope="col">Acciones</th></tr></thead>
                  <tbody>
                    {displayedAccounts.map(account => (
                      <AccountRows account={account} key={account.id} ownAccount={account.id === user.id} busy={busy}
                        confirming={deleting?.id === account.id} onEdit={() => edit(account)}
                        onDelete={() => { setEditor(null); setDeleting(account); }}
                        onConfirm={() => void deleteAccount()} onCancel={() => setDeleting(null)} />
                    ))}
                    {displayedAccounts.length === 0 && (
                      <tr><td colSpan={6} className={styles.emptyRow}>{term ? 'No se encontraron cuentas con esa búsqueda.' : 'Todavía no hay cuentas registradas.'}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {view === 'services' && services && <SystemStatus data={services} />}

      {view === 'analysis' && analysis && (
        <section className={styles.panel} aria-labelledby="analysis-settings-title" aria-busy={loading}>
          <div className={styles.analysisPanel}>
            <header className={styles.sectionTitle}>
              <span className={styles.sectionIcon}><BrainCircuit size={20} aria-hidden="true" /></span>
              <div><h2 id="analysis-settings-title">Modelo de Opinión Johan</h2>
                <p>Se usa para clasificar la postura, la emoción y el tema de los comentarios en los próximos análisis.</p></div>
            </header>
            <dl className={styles.analysisFacts}>
              <div><dt>Modelo activo</dt><dd>{activeModel?.label ?? analysis.model}</dd></div>
              <div><dt>OpenAI</dt><dd><span className={styles.badge} data-tone={analysis.provider_configured ? 'configured' : 'not_configured'}>
                {analysis.provider_configured ? 'Configurada · por verificar' : 'Sin configurar'}
              </span></dd></div>
            </dl>
            <form className={styles.modelForm} onSubmit={saveModel}>
              <label htmlFor="analysis-model">Modelo para nuevos análisis</label>
              <div className={styles.modelControls}>
                <select id="analysis-model" value={model} onChange={e => setModel(e.target.value)} disabled={busy || loading}
                  aria-describedby="model-description">
                  {analysis.options.map(option => <option value={option.id} key={option.id}>{option.label}</option>)}
                </select>
                <button className="btn-primary" disabled={!model || model === analysis.model || busy || loading}>
                  {busy ? 'Guardando…' : 'Guardar modelo'}
                </button>
              </div>
              <p id="model-description">{selectedModel?.description}</p>
            </form>
            <p className={styles.analysisFootnote}>Los trabajos en curso y los que reanudes conservan el modelo con el que se iniciaron.</p>
          </div>
          <footer className={styles.analysisFooter}>
            <span>El consumo y los cargos se consultan en la cuenta de OpenAI.</span>
            <a href="https://platform.openai.com/settings/organization/billing/overview" target="_blank" rel="noopener noreferrer">
              Ver facturación en OpenAI <ExternalLink size={15} aria-hidden="true" />
            </a>
          </footer>
        </section>
      )}
    </div>
  );
}

function AccountRows({ account, ownAccount, busy, confirming, onEdit, onDelete, onConfirm, onCancel }: {
  account: Account;
  ownAccount: boolean;
  busy: boolean;
  confirming: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const welcomeLabel = account.welcome_email_status ? welcomeLabels[account.welcome_email_status] : null;
  return (
    <>
      <tr>
        <th scope="row"><span className={styles.accountName}>{account.full_name}{ownAccount && <small>Tu cuenta</small>}</span>
          <span className={styles.accountEmail}>{account.email}</span></th>
        <td>{roles[account.role] ?? account.role}</td>
        <td>{account.department || 'Sin equipo'}</td>
        <td><span className={styles.badge} data-tone={account.is_active ? 'operational' : 'not_configured'}>{account.is_active ? 'Activa' : 'Inactiva'}</span></td>
        <td>
          {welcomeLabel && <span className={styles.welcome} data-failed={account.welcome_email_status === 'failed'}>{welcomeLabel}</span>}
          {!welcomeLabel && <span className={styles.welcomeDetail}>{account.welcome_email_detail || 'Sin registro'}</span>}
          {account.welcome_email_status === 'failed' && account.welcome_email_detail && (
            <span className={styles.welcomeDetail}>{account.welcome_email_detail}</span>
          )}
        </td>
        <td><div className={styles.rowActions}>
          <button className="btn-secondary" disabled={busy} onClick={onEdit} aria-label={'Editar cuenta de ' + account.full_name}><Pencil size={15} aria-hidden="true" />Editar</button>
          {!ownAccount && <button className="btn-secondary" disabled={busy} onClick={onDelete} aria-expanded={confirming}
            aria-label={'Eliminar cuenta de ' + account.full_name}><Trash2 size={15} aria-hidden="true" />Eliminar</button>}
        </div></td>
      </tr>
      {confirming && (
        <tr><td colSpan={6} className={styles.confirmCell}><div role="group" aria-label="Confirmar eliminación">
          <p>Se eliminará el acceso de <strong>{account.full_name}</strong> y se conservará su historial de actuaciones. Para conservar también su perfil, desactiva la cuenta desde Editar.</p>
          <div className={styles.rowActions}>
            <button className="btn-primary" disabled={busy} onClick={onConfirm}>{busy ? 'Eliminando…' : 'Confirmar eliminación'}</button>
            <button className="btn-secondary" disabled={busy} onClick={onCancel}>Cancelar</button>
          </div>
        </div></td></tr>
      )}
    </>
  );
}

export default function SettingsPage() {
  return <Suspense fallback={<LoadingNotice label="Cargando administración…" />}><Settings /></Suspense>;
}
