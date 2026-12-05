import { Activity, BrainCircuit, Database, Mail, Network, Server } from 'lucide-react';
import type { ServiceDiagnostic, SystemDiagnostics } from '@/lib/api/client';
import styles from './administration.module.scss';

const number = new Intl.NumberFormat('es-CO');
const timestamp = new Intl.DateTimeFormat('es-CO', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota',
});

const coreServices = [
  ['backend', 'API', Server],
  ['postgres', 'Base de datos', Database],
] as const;
const integrations = [
  ['meta', 'Meta', Network],
  ['ai', 'OpenAI', BrainCircuit],
  ['smtp', 'Correo', Mail],
] as const;

function serviceMetrics(key: keyof SystemDiagnostics, service: ServiceDiagnostic) {
  if (key === 'backend' && service.uptime_seconds != null) {
    const seconds = service.uptime_seconds;
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor(seconds / 3600) % 24;
    const minutes = Math.floor(seconds / 60) % 60;
    const units = [[days, 'd'], [hours, 'h'], [minutes, 'min']] as const;
    const uptime = units.filter(([value]) => value > 0).map(([value, unit]) => number.format(value) + ' ' + unit).join(' ')
      || number.format(seconds) + ' s';
    return <><span>Versión {service.version}</span><span>En ejecución {uptime}</span></>;
  }
  if (key === 'postgres' && service.latency_ms != null) {
    return <><span>Respuesta {number.format(service.latency_ms)} ms</span>
      {service.users_count != null && <span>{number.format(service.users_count)} cuentas</span>}
      {service.cases_count != null && <span>{number.format(service.cases_count)} expedientes</span>}</>;
  }
  if (key === 'ai' && service.model) return <span>Modelo {service.model}</span>;
}

export function SystemStatus({ data }: { data: SystemDiagnostics }) {
  const operational = coreServices.filter(([key]) => data[key].state === 'operational').length;
  const configured = integrations.filter(([key]) => data[key].state === 'configured').length;
  return (
    <div className={styles.statusLayout}>
      <section className={styles.statusOverview} aria-labelledby="system-overview-title">
        <div className={styles.sectionTitle}>
          <span className={styles.sectionIcon}><Activity size={20} aria-hidden="true" /></span>
          <div><h2 id="system-overview-title">Resumen del sistema</h2>
            <p>Última consulta <time dateTime={data.timestamp}>{timestamp.format(new Date(data.timestamp))}</time> · hora de Colombia</p></div>
        </div>
        <dl className={styles.overviewMetrics}>
          <div><dt>Servicios principales operativos</dt><dd>{operational} <span>de {coreServices.length}</span></dd></div>
          <div><dt>Integraciones configuradas</dt><dd>{configured} <span>de {integrations.length}</span></dd></div>
        </dl>
      </section>
      {[
        { title: 'Servicios principales', items: coreServices },
        { title: 'Integraciones externas', items: integrations },
      ].map(({ title, items }) => (
        <section className={styles.panel} key={title} aria-label={title}>
          <h2 className={styles.panelHeading}>{title}</h2>
          <ul className={styles.services}>
            {items.map(([key, label, Icon]) => {
              const service = data[key];
              return <li key={key}>
                <div className={styles.serviceName}><Icon size={18} aria-hidden="true" /><h3>{label}</h3></div>
                <div className={styles.serviceDescription}><p>{service.detail}</p>
                  <div className={styles.serviceMetrics}>{serviceMetrics(key, service)}</div></div>
                <span className={styles.badge} data-tone={service.state}>{service.status}</span>
              </li>;
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
