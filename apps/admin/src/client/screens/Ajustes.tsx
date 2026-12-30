import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, downloadCatalogExport } from '../api.ts';
import { formatDate, shortRevision } from '../format.ts';
import type { Category, MeResponse, SummaryResponse } from '../types.ts';

export function Ajustes({ me }: { me: MeResponse }) {
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [summary, setSummary] = useState<SummaryResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [categoryMessage, setCategoryMessage] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [busy, setBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [categoryData, summaryData] = await Promise.all([api.categories(), api.summary()]);
    setCategories(categoryData.categories);
    setSummary(summaryData);
  }, []);

  useEffect(() => {
    let active = true;
    load().catch((error: unknown) => {
      if (active) {
        setLoadError(error instanceof Error ? error.message : 'No se pudieron cargar los ajustes');
      }
    });
    return () => {
      active = false;
    };
  }, [load]);

  const handleCreateCategory = async () => {
    if (busy) return;
    setCategoryError(null);
    setCategoryMessage(null);
    setBusy(true);
    try {
      await api.createCategory(newName);
      setNewName('');
      await load();
      setCategoryMessage('Categoría añadida. Ya está disponible al editar productos.');
    } catch (error) {
      setCategoryError(error instanceof Error ? error.message : 'No se pudo crear la categoría');
    } finally {
      setBusy(false);
    }
  };

  const handleRenameCategory = async (id: string) => {
    if (busy) return;
    setCategoryError(null);
    setCategoryMessage(null);
    setBusy(true);
    try {
      await api.updateCategory(id, editingName);
      setEditingId(null);
      setEditingName('');
      await load();
      setCategoryMessage('Categoría renombrada. El slug público no cambia.');
    } catch (error) {
      setCategoryError(
        error instanceof Error ? error.message : 'No se pudo renombrar la categoría',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleMoveCategory = async (index: number, direction: -1 | 1) => {
    if (busy || !categories) return;
    const target = index + direction;
    if (target < 0 || target >= categories.length) return;
    const ids = categories.map((category) => category.id);
    const current = ids[index];
    const other = ids[target];
    if (!current || !other) return;
    ids[index] = other;
    ids[target] = current;
    setCategoryError(null);
    setCategoryMessage(null);
    setBusy(true);
    try {
      const response = await api.reorderCategories(ids);
      setCategories(response.categories);
      setCategoryMessage('Orden de categorías actualizado.');
    } catch (error) {
      setCategoryError(
        error instanceof Error ? error.message : 'No se pudo guardar el orden de categorías',
      );
      await load().catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCategory = async (category: Category) => {
    if (busy) return;
    const confirmed = window.confirm(
      `¿Eliminar la categoría «${category.name}»? Esta acción no se puede deshacer.`,
    );
    if (!confirmed) return;
    setCategoryError(null);
    setCategoryMessage(null);
    setBusy(true);
    try {
      await api.deleteCategory(category.id);
      await load();
      setCategoryMessage('Categoría eliminada.');
    } catch (error) {
      if (error instanceof ApiError) setCategoryError(error.message);
      else setCategoryError('No se pudo eliminar la categoría');
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async () => {
    if (exportBusy) return;
    setExportBusy(true);
    setExportError(null);
    setExportMessage(null);
    try {
      await downloadCatalogExport();
      setExportMessage('Exportación descargada.');
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'No se pudo exportar el catálogo');
    } finally {
      setExportBusy(false);
    }
  };

  if (loadError) {
    return (
      <section className="panel" role="alert">
        <h2>No se pudieron cargar los ajustes</h2>
        <p>{loadError}</p>
      </section>
    );
  }

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Configuración</p>
          <h1>Ajustes</h1>
          <p className="muted">Cuenta, categorías, exportación y estado de la publicación.</p>
        </div>
      </div>

      <section className="panel">
        <h2>Cuenta</h2>
        <dl className="meta-list">
          <div>
            <dt>Identidad</dt>
            <dd>{me.identity.email}</dd>
          </div>
          <div>
            <dt>Entorno</dt>
            <dd>
              {me.environment ?? 'desconocido'}
              {me.isLocalDev ? ' (identidad local de desarrollo)' : ''}
            </dd>
          </div>
          <div>
            <dt>URL base de medios</dt>
            <dd>
              <code>{me.mediaBaseUrl}</code>
            </dd>
          </div>
        </dl>
      </section>

      <section className="panel" aria-labelledby="categories-heading">
        <div className="panel-head">
          <div>
            <h2 id="categories-heading">Categorías</h2>
            <p className="muted small">
              Añade, renombra u ordena las categorías del catálogo. Los slugs públicos se conservan
              al renombrar.
            </p>
          </div>
        </div>

        {categoryError ? (
          <p className="notice notice-danger" role="alert">
            {categoryError}
          </p>
        ) : null}
        {categoryMessage ? (
          <p className="notice notice-success" role="status">
            {categoryMessage}
          </p>
        ) : null}

        <form
          className="category-add-form"
          onSubmit={(event) => {
            event.preventDefault();
            void handleCreateCategory();
          }}
        >
          <div className="field">
            <label htmlFor="new-category-name">Nueva categoría</label>
            <input
              id="new-category-name"
              type="text"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              maxLength={60}
              required
              disabled={busy}
              placeholder="Por ejemplo, Broches"
            />
          </div>
          <button type="submit" className="btn btn-accent" disabled={busy || newName.trim() === ''}>
            Añadir categoría
          </button>
        </form>

        {categories === null ? (
          <p className="muted">Cargando categorías…</p>
        ) : categories.length === 0 ? (
          <p className="empty-state">
            Aún no hay categorías. Añade una para poder crear productos.
          </p>
        ) : (
          <ul className="category-manager">
            {categories.map((category, index) => {
              const isEditing = editingId === category.id;
              return (
                <li key={category.id} className="category-item">
                  <div className="category-item-main">
                    {isEditing ? (
                      <>
                        <label className="sr-only" htmlFor={`category-name-${category.id}`}>
                          Nombre de {category.name}
                        </label>
                        <input
                          id={`category-name-${category.id}`}
                          type="text"
                          value={editingName}
                          onChange={(event) => setEditingName(event.target.value)}
                          maxLength={60}
                          required
                          disabled={busy}
                        />
                        <button
                          type="button"
                          className="btn btn-sm btn-accent"
                          disabled={busy || editingName.trim() === ''}
                          onClick={() => void handleRenameCategory(category.id)}
                        >
                          Guardar
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-ghost"
                          disabled={busy}
                          onClick={() => {
                            setEditingId(null);
                            setEditingName('');
                          }}
                        >
                          Cancelar
                        </button>
                      </>
                    ) : (
                      <>
                        <strong>{category.name}</strong>
                        <code className="small">{category.slug}</code>
                        <span className="muted small">
                          {category.productCount} pieza(s) · posición {category.position + 1}
                        </span>
                      </>
                    )}
                  </div>
                  {!isEditing ? (
                    <div className="category-item-actions">
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy || index === 0}
                        aria-label={`Subir ${category.name}`}
                        onClick={() => void handleMoveCategory(index, -1)}
                      >
                        Subir
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy || index === categories.length - 1}
                        aria-label={`Bajar ${category.name}`}
                        onClick={() => void handleMoveCategory(index, 1)}
                      >
                        Bajar
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy}
                        onClick={() => {
                          setEditingId(category.id);
                          setEditingName(category.name);
                          setCategoryError(null);
                          setCategoryMessage(null);
                        }}
                      >
                        Renombrar
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        disabled={busy || category.productCount > 0}
                        title={
                          category.productCount > 0
                            ? 'Reasigna sus piezas a otra categoría antes de eliminarla'
                            : undefined
                        }
                        onClick={() => void handleDeleteCategory(category)}
                      >
                        Eliminar
                      </button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="panel" aria-labelledby="export-heading">
        <h2 id="export-heading">Exportación</h2>
        <p className="muted">
          Descarga un JSON con categorías, todas las piezas (incluidos borradores y archivadas),
          imágenes y contenido. No incluye solicitudes de encargo ni registros internos.
        </p>
        {exportError ? (
          <p className="notice notice-danger" role="alert">
            {exportError}
          </p>
        ) : null}
        {exportMessage ? (
          <p className="notice notice-success" role="status">
            {exportMessage}
          </p>
        ) : null}
        <div className="actions">
          <button
            type="button"
            className="btn btn-accent"
            disabled={exportBusy}
            onClick={() => void handleExport()}
          >
            {exportBusy ? 'Preparando exportación…' : 'Exportar catálogo (JSON)'}
          </button>
        </div>
      </section>

      <section className="panel">
        <h2>Publicación</h2>
        {summary === null ? (
          <p className="muted">Cargando estado…</p>
        ) : (
          <dl className="meta-list">
            <div>
              <dt>Revisión en vivo</dt>
              <dd>
                <code>{shortRevision(summary.publish.currentPointer?.revision)}</code>
              </dd>
            </div>
            <div>
              <dt>Revisión pendiente</dt>
              <dd>
                <code>{shortRevision(summary.publish.pendingRevision)}</code>
              </dd>
            </div>
            <div>
              <dt>Última solicitud</dt>
              <dd>{formatDate(summary.publish.latestEvent?.requestedAt)}</dd>
            </div>
            <div>
              <dt>Última confirmación</dt>
              <dd>{formatDate(summary.publish.latestEvent?.confirmedAt)}</dd>
            </div>
          </dl>
        )}
      </section>
    </>
  );
}
