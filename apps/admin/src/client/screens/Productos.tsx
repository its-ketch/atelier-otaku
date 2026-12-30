import { useEffect, useState } from 'react';
import { api } from '../api.ts';
import { AVAILABILITY_LABELS, formatPrice, imageUrl, PRODUCT_STATUS_LABELS } from '../format.ts';
import { Link } from '../router.tsx';
import type { AdminProduct, MeResponse } from '../types.ts';

const STATUS_FILTERS = [
  { value: 'all', label: 'Todos' },
  { value: 'published', label: 'Publicados' },
  { value: 'draft', label: 'Borradores' },
  { value: 'archived', label: 'Archivados' },
] as const;

export function Productos({ me }: { me: MeResponse }) {
  const [products, setProducts] = useState<AdminProduct[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  useEffect(() => {
    let active = true;
    api
      .products()
      .then((data) => {
        if (active) setProducts(data.products);
      })
      .catch((err: unknown) => {
        if (active)
          setError(err instanceof Error ? err.message : 'No se pudieron cargar los productos');
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <section className="panel" role="alert">
        <h2>No se pudieron cargar los productos</h2>
        <p>{error}</p>
      </section>
    );
  }

  const normalizedQuery = query.trim().toLowerCase();
  const filtered = (products ?? []).filter((product) => {
    if (statusFilter !== 'all' && product.status !== statusFilter) return false;
    if (!normalizedQuery) return true;
    return (
      product.title.toLowerCase().includes(normalizedQuery) ||
      product.categoryName.toLowerCase().includes(normalizedQuery) ||
      product.slug.toLowerCase().includes(normalizedQuery)
    );
  });

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Catálogo</p>
          <h1>Productos</h1>
          <p className="muted">
            {products ? `${products.length} piezas en la base de datos` : 'Cargando…'}
          </p>
        </div>
        <Link to="/productos/nuevo" className="btn btn-accent">
          Nuevo producto
        </Link>
      </div>

      <section className="panel filters-panel" aria-label="Filtros de productos">
        <label className="field">
          <span>Buscar</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Título, categoría o slug"
          />
        </label>
        <fieldset className="chip-row" aria-label="Filtrar por estado">
          {STATUS_FILTERS.map((filter) => (
            <button
              key={filter.value}
              type="button"
              className={`chip ${statusFilter === filter.value ? 'chip-active' : ''}`}
              aria-pressed={statusFilter === filter.value}
              onClick={() => setStatusFilter(filter.value)}
            >
              {filter.label}
            </button>
          ))}
        </fieldset>
      </section>

      {products === null ? (
        <p className="muted">Cargando productos…</p>
      ) : filtered.length === 0 ? (
        <p className="empty-state">No hay productos que coincidan con este filtro.</p>
      ) : (
        <section className="product-grid" aria-label="Lista de productos">
          {filtered.map((product) => {
            const thumb = imageUrl(me.mediaBaseUrl, product.images[0]);
            return (
              <Link key={product.id} to={`/productos/${product.id}`} className="product-card">
                <div className="product-thumb">
                  {thumb ? (
                    <img src={thumb} alt="" loading="lazy" width="160" height="160" />
                  ) : (
                    <span className="muted small">Sin imagen</span>
                  )}
                </div>
                <div className="product-body">
                  <div className="badge-row">
                    <span className={`badge badge-status-${product.status}`}>
                      {PRODUCT_STATUS_LABELS[product.status] ?? product.status}
                    </span>
                    <span className={`badge badge-avail-${product.availability}`}>
                      {AVAILABILITY_LABELS[product.availability] ?? product.availability}
                    </span>
                    {product.isFeatured ? (
                      <span className="badge badge-neutral">Destacado</span>
                    ) : null}
                  </div>
                  <h2>{product.title}</h2>
                  <p className="muted small">
                    {product.categoryName} · {formatPrice(product.priceCents, product.currency)}
                  </p>
                </div>
              </Link>
            );
          })}
        </section>
      )}
    </>
  );
}
