import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../api.ts';
import { COMMISSION_STATUS_LABELS, formatDate } from '../format.ts';
import { Link, useRouter } from '../router.tsx';
import type { Commission, MeResponse, OutboxMessage } from '../types.ts';

export function Solicitudes({ me }: { me: MeResponse }) {
  const [commissions, setCommissions] = useState<Commission[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outbox, setOutbox] = useState<OutboxMessage[] | null>(null);
  const [outboxError, setOutboxError] = useState<string | null>(null);

  const loadOutbox = useCallback(async () => {
    if (!me.isLocalDev) return;
    try {
      setOutboxError(null);
      const data = await api.outbox();
      setOutbox(data.messages);
    } catch (err) {
      setOutboxError(err instanceof Error ? err.message : 'No se pudo leer el outbox local');
    }
  }, [me.isLocalDev]);

  useEffect(() => {
    let active = true;
    api
      .commissions()
      .then((data) => {
        if (active) setCommissions(data.commissions);
      })
      .catch((err: unknown) => {
        if (active)
          setError(err instanceof Error ? err.message : 'No se pudieron cargar las solicitudes');
      });
    void loadOutbox();
    return () => {
      active = false;
    };
  }, [loadOutbox]);

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Encargos</p>
          <h1>Solicitudes</h1>
          <p className="muted">Peticiones recibidas desde el formulario de encargos.</p>
        </div>
      </div>

      {error ? (
        <p className="notice notice-danger" role="alert">
          {error}
        </p>
      ) : commissions === null ? (
        <p className="muted">Cargando solicitudes…</p>
      ) : commissions.length === 0 ? (
        <p className="empty-state">No hay solicitudes todavía.</p>
      ) : (
        <ul className="card-list">
          {commissions.map((commission) => (
            <li key={commission.id}>
              <Link to={`/solicitudes/${commission.id}`} className="list-card">
                <div className="list-card-head">
                  <strong>{commission.name}</strong>
                  <span className={`badge badge-commission-${commission.status}`}>
                    {COMMISSION_STATUS_LABELS[commission.status] ?? commission.status}
                  </span>
                </div>
                <p className="muted small">
                  {commission.contactType === 'email' ? 'Email' : 'Instagram'}: {commission.contact}
                </p>
                <p className="muted small">{formatDate(commission.createdAt)}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {me.isLocalDev ? (
        <section className="panel" aria-labelledby="local-outbox-heading">
          <div className="panel-head">
            <div>
              <h2 id="local-outbox-heading">Bandeja de salida local</h2>
              <p className="muted small">
                Avisos de encargo que en producción se enviarían por email. No sale ningún correo
                real.
              </p>
            </div>
            <button type="button" className="btn btn-sm" onClick={() => void loadOutbox()}>
              Actualizar
            </button>
          </div>
          {outboxError ? (
            <p className="notice notice-danger" role="alert">
              {outboxError}
            </p>
          ) : outbox === null ? (
            <p className="muted">Cargando bandeja de salida local…</p>
          ) : outbox.length === 0 ? (
            <p className="empty-state">No hay avisos en el outbox local.</p>
          ) : (
            <ul className="card-list">
              {outbox.map((message) => (
                <li key={message.id}>
                  <details className="list-card">
                    <summary>
                      <strong>{message.subject ?? 'Aviso de encargo'}</strong>
                    </summary>
                    <p className="muted small">
                      Para: {(message.to ?? []).join(', ') || '—'}
                      {message.reply_to ? ` · Responder a: ${message.reply_to}` : ''}
                    </p>
                    <p className="muted small">{formatDate(message.uploadedAt ?? null)}</p>
                    <pre className="outbox-text">{message.text ?? ''}</pre>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </>
  );
}

export function SolicitudDetalle({ id }: { id: string }) {
  const { navigate } = useRouter();
  const [commission, setCommission] = useState<Commission | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const data = await api.commission(id);
      setCommission(data.commission);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setCommission(null);
      } else {
        setError(err instanceof Error ? err.message : 'No se pudo cargar la solicitud');
      }
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const changeStatus = async (status: Commission['status']) => {
    if (!commission) return;
    setBusy(true);
    setError(null);
    try {
      const data = await api.updateCommission(commission.id, status);
      setCommission(data.commission);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar la solicitud');
    } finally {
      setBusy(false);
    }
  };

  const handleRetryNotification = async () => {
    if (!commission) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await api.retryCommissionNotification(commission.id);
      setNotice(
        response.mode === 'local'
          ? 'Aviso guardado en la bandeja de salida local.'
          : 'Aviso reenviado por email.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo reenviar el aviso');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!commission) return;
    const confirmed = window.confirm(
      '¿Eliminar esta solicitud y su imagen de referencia? Esta acción no se puede deshacer.',
    );
    if (!confirmed) return;
    setBusy(true);
    setError(null);
    try {
      await api.deleteCommission(commission.id);
      navigate('/solicitudes');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar la solicitud');
      setBusy(false);
    }
  };

  if (error && commission === undefined) {
    return (
      <section className="panel" role="alert">
        <h2>No se pudo cargar la solicitud</h2>
        <p>{error}</p>
        <Link to="/solicitudes" className="btn">
          Volver a solicitudes
        </Link>
      </section>
    );
  }

  if (commission === undefined) {
    return <p className="muted">Cargando solicitud…</p>;
  }

  if (commission === null) {
    return (
      <section className="panel">
        <h2>Solicitud no encontrada</h2>
        <Link to="/solicitudes" className="btn">
          Volver a solicitudes
        </Link>
      </section>
    );
  }

  const contactLink =
    commission.contactType === 'email' ? (
      <a href={`mailto:${commission.contact}`} className="text-link">
        {commission.contact}
      </a>
    ) : (
      <a
        href={`https://www.instagram.com/${encodeURIComponent(commission.contact)}/`}
        className="text-link"
        target="_blank"
        rel="noopener noreferrer"
      >
        @{commission.contact}
      </a>
    );

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">
            <Link to="/solicitudes" className="text-link">
              Solicitudes
            </Link>
          </p>
          <h1>{commission.name}</h1>
          <span className={`badge badge-commission-${commission.status}`}>
            {COMMISSION_STATUS_LABELS[commission.status] ?? commission.status}
          </span>
        </div>
      </div>

      {error ? (
        <p className="notice notice-danger" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="notice notice-success" role="status">
          {notice}
        </p>
      ) : null}

      <section className="panel">
        <dl className="meta-list">
          <div>
            <dt>Contacto</dt>
            <dd>
              {contactLink} ({commission.contactType === 'email' ? 'email' : 'Instagram'})
            </dd>
          </div>
          <div>
            <dt>Recibida</dt>
            <dd>{formatDate(commission.createdAt)}</dd>
          </div>
          <div>
            <dt>Presupuesto</dt>
            <dd>{commission.budget ?? 'No indicado'}</dd>
          </div>
          <div>
            <dt>Consentimiento</dt>
            <dd>{formatDate(commission.consentAt)}</dd>
          </div>
          <div>
            <dt>Idea</dt>
            <dd className="pre-line">{commission.message}</dd>
          </div>
        </dl>

        {commission.referenceImageKey ? (
          <figure className="reference-image">
            <img
              src={`/api/commissions/${encodeURIComponent(commission.id)}/reference`}
              alt="Imagen de referencia adjunta a la solicitud"
            />
            <figcaption className="muted small">Imagen de referencia privada</figcaption>
          </figure>
        ) : null}

        <div className="actions">
          <button
            type="button"
            className="btn btn-accent"
            disabled={busy || commission.status === 'replied'}
            onClick={() => void changeStatus('replied')}
          >
            Marcar respondida
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy || commission.status === 'archived'}
            onClick={() => void changeStatus('archived')}
          >
            Archivar
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={busy || commission.status === 'new'}
            onClick={() => void changeStatus('new')}
          >
            Marcar como nueva
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => void handleRetryNotification()}
          >
            Reenviar aviso por email
          </button>
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy}
            onClick={() => void handleDelete()}
          >
            Eliminar solicitud
          </button>
        </div>
      </section>
    </>
  );
}
