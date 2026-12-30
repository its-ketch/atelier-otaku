import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, PublishValidationError } from '../api.ts';
import { formatDate, shortRevision } from '../format.ts';
import { Link } from '../router.tsx';
import type { MeResponse, PublishIssue, SummaryResponse } from '../types.ts';

interface StatusBadge {
  label: string;
  tone: 'success' | 'warning' | 'danger' | 'neutral';
}

function publishBadge(summary: SummaryResponse): StatusBadge {
  const { publish } = summary;
  switch (publish.confirmation) {
    case 'hook_failed':
      return { label: 'Error al solicitar el despliegue', tone: 'danger' };
    case 'live':
      return {
        label: summary.isLocalDev ? 'En vivo (entorno local)' : 'En vivo',
        tone: 'success',
      };
    case 'pending':
      return { label: 'Publicación solicitada', tone: 'warning' };
    case 'unconfirmed':
      return { label: 'Publicación no confirmada', tone: 'danger' };
    case 'not_published':
      return { label: 'Sin publicar', tone: 'neutral' };
  }
}

export function Resumen({ me }: { me: MeResponse }) {
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [issues, setIssues] = useState<PublishIssue[]>([]);

  const load = useCallback(async () => {
    try {
      setLoadError(null);
      setSummary(await api.summary());
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'No se pudo cargar el resumen');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (summary?.publish.confirmation !== 'pending') return;
    const timer = window.setInterval(() => {
      void load();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [summary?.publish.confirmation, load]);

  const handlePublish = async () => {
    setPublishing(true);
    setMessage(null);
    setActionError(null);
    setIssues([]);
    try {
      await api.publish();
      setMessage(
        summary?.isLocalDev
          ? 'Publicado en el snapshot local. La web de desarrollo lo mostrará en la siguiente carga.'
          : 'Publicación solicitada. Se confirmará cuando el build esté en vivo.',
      );
      await load();
    } catch (error) {
      if (error instanceof PublishValidationError) {
        setIssues(error.issues);
      } else if (error instanceof ApiError) {
        setActionError(error.message);
      } else {
        setActionError('No se pudo publicar');
      }
      await load();
    } finally {
      setPublishing(false);
    }
  };

  if (loadError) {
    return (
      <section className="panel" role="alert">
        <h2>No se pudo cargar el resumen</h2>
        <p>{loadError}</p>
        <button type="button" className="btn" onClick={() => void load()}>
          Reintentar
        </button>
      </section>
    );
  }

  if (!summary) {
    return <p className="muted">Cargando resumen…</p>;
  }

  const badge = publishBadge(summary);
  const { publish, counts } = summary;
  const allIssues = issues.length > 0 ? issues : publish.validationErrors;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Resumen</p>
          <h1>Hola, {me.identity.email === 'dev@localhost' ? 'equipo' : me.identity.email}</h1>
          <p className="muted">Estado del catálogo, solicitudes y publicación de la web pública.</p>
        </div>
        <Link to="/productos/nuevo" className="btn btn-accent">
          Nuevo producto
        </Link>
      </div>

      <section className="stat-grid" aria-label="Recuento del catálogo">
        <article className="stat-card">
          <span className="stat-label">Publicados</span>
          <strong className="stat-value">{counts.products.published}</strong>
          <span className="muted small">de {counts.products.total} piezas</span>
        </article>
        <article className="stat-card">
          <span className="stat-label">Borradores</span>
          <strong className="stat-value">{counts.products.draft}</strong>
          <span className="muted small">nunca visibles en público</span>
        </article>
        <article className="stat-card">
          <span className="stat-label">Archivados</span>
          <strong className="stat-value">{counts.products.archived}</strong>
          <span className="muted small">ocultos, con historial</span>
        </article>
        <article className="stat-card">
          <span className="stat-label">Solicitudes nuevas</span>
          <strong className="stat-value">{counts.commissions.new}</strong>
          <span className="muted small">{counts.commissions.total} en total</span>
        </article>
      </section>

      <section className="panel" aria-labelledby="publish-heading">
        <div className="panel-head">
          <div>
            <h2 id="publish-heading">Publicación</h2>
            <p className="muted small">
              Los cambios se guardan en la base de datos y solo salen a la web al publicar.
            </p>
          </div>
          <span className={`badge badge-${badge.tone}`}>{badge.label}</span>
        </div>

        <div className="status-row">
          <span className={`badge badge-${publish.hasUnpublishedChanges ? 'warning' : 'success'}`}>
            {publish.hasUnpublishedChanges ? 'Cambios sin publicar' : 'Sin cambios pendientes'}
          </span>
          <span className="muted small">
            Revisión publicada: <code>{shortRevision(publish.currentPointer?.revision)}</code>
          </span>
          <span className="muted small">
            Revisión pendiente: <code>{shortRevision(publish.pendingRevision)}</code>
          </span>
        </div>

        <dl className="meta-list">
          <div>
            <dt>Última publicación</dt>
            <dd>{formatDate(publish.latestEvent?.requestedAt)}</dd>
          </div>
          <div>
            <dt>Confirmada</dt>
            <dd>{formatDate(publish.latestEvent?.confirmedAt)}</dd>
          </div>
          <div>
            <dt>Snapshot actual</dt>
            <dd>
              <code>{publish.currentPointer?.snapshotKey ?? '—'}</code>
            </dd>
          </div>
          <div>
            <dt>Revisión en build.json</dt>
            <dd>
              <code>{shortRevision(publish.manifestRevision)}</code>
            </dd>
          </div>
          <div>
            <dt>Límite de confirmación</dt>
            <dd>{formatDate(publish.confirmationDeadline)}</dd>
          </div>
        </dl>

        {publish.manifestError ? (
          <p className="notice notice-warning" role="status">
            No se pudo comprobar la publicación en vivo: {publish.manifestError}.
          </p>
        ) : null}

        {publish.confirmation === 'unconfirmed' ? (
          <p className="notice notice-danger" role="alert">
            La revisión solicitada no aparece confirmada en <code>build.json</code>. La web anterior
            sigue activa; revisa Workers Builds y vuelve a intentarlo.
          </p>
        ) : null}

        {publish.latestEvent?.note ? (
          <p className="notice notice-danger" role="alert">
            {publish.latestEvent.note}
          </p>
        ) : null}

        {allIssues.length > 0 ? (
          <div className="notice notice-danger" role="alert">
            <p>Revisa estos datos antes de publicar:</p>
            <ul>
              {allIssues.map((issue) => (
                <li key={`${issue.path}-${issue.message}`}>
                  <code>{issue.path}</code> — {issue.message}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {message ? (
          <p className="notice notice-success" role="status">
            {message}
          </p>
        ) : null}
        {actionError ? (
          <p className="notice notice-danger" role="alert">
            {actionError}
          </p>
        ) : null}

        <div className="actions">
          <button
            type="button"
            className="btn btn-accent"
            disabled={publishing}
            onClick={() => void handlePublish()}
          >
            {publishing
              ? 'Publicando…'
              : publish.confirmation === 'hook_failed' || publish.confirmation === 'unconfirmed'
                ? 'Reintentar publicación'
                : 'Publicar cambios'}
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => void load()}>
            Actualizar estado
          </button>
        </div>
      </section>

      <section className="split-grid">
        <article className="panel">
          <h2>Disponibilidad</h2>
          <ul className="plain-list">
            <li>
              <span>Disponibles</span>
              <strong>{counts.availability.available}</strong>
            </li>
            <li>
              <span>Reservados</span>
              <strong>{counts.availability.reserved}</strong>
            </li>
            <li>
              <span>Vendidos</span>
              <strong>{counts.availability.sold}</strong>
            </li>
          </ul>
          <Link to="/productos" className="text-link">
            Ver productos
          </Link>
        </article>
        <article className="panel">
          <h2>Bandeja de solicitudes</h2>
          <p className="muted">
            {counts.commissions.new > 0
              ? `Tienes ${counts.commissions.new} solicitud(es) nueva(s) por revisar.`
              : 'No hay solicitudes nuevas pendientes.'}
          </p>
          <Link to="/solicitudes" className="text-link">
            Abrir solicitudes
          </Link>
        </article>
      </section>
    </>
  );
}
