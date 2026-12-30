import { type ReactNode, useEffect, useState } from 'react';
import { ApiError, api } from './api.ts';
import { Link, RouterProvider, useRouter } from './router.tsx';
import { Ajustes } from './screens/Ajustes.tsx';
import { Contenido } from './screens/Contenido.tsx';
import { ProductoDetalle, ProductoNuevo } from './screens/ProductoDetalle.tsx';
import { Productos } from './screens/Productos.tsx';
import { Resumen } from './screens/Resumen.tsx';
import { SolicitudDetalle, Solicitudes } from './screens/Solicitudes.tsx';
import type { MeResponse } from './types.ts';

function IconBase({ children }: { children: ReactNode }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

function HomeIcon() {
  return (
    <IconBase>
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5.5 9.5V21h13V9.5" />
      <path d="M10 21v-6h4v6" />
    </IconBase>
  );
}

function BoxIcon() {
  return (
    <IconBase>
      <path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z" />
      <path d="M4 7.5 12 12l8-4.5" />
      <path d="M12 12v9" />
    </IconBase>
  );
}

function InboxIcon() {
  return (
    <IconBase>
      <path d="M4 5h16l1.5 9v5H2.5v-5L4 5Z" />
      <path d="M2.5 14h5l1.2 2.5h6.6L16.5 14h5" />
    </IconBase>
  );
}

function TextIcon() {
  return (
    <IconBase>
      <path d="M5 5h14" />
      <path d="M5 10h14" />
      <path d="M5 15h9" />
      <path d="M5 20h6" />
    </IconBase>
  );
}

function SettingsIcon() {
  return (
    <IconBase>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.8v2.4M12 18.8v2.4M4.9 4.9l1.7 1.7M17.4 17.4l1.7 1.7M2.8 12h2.4M18.8 12h2.4M4.9 19.1l1.7-1.7M17.4 6.6l1.7-1.7" />
    </IconBase>
  );
}

function StarMark() {
  return <img className="brand-logo" src="/brand/logo.jpg" alt="" width={36} height={36} />;
}

const NAV_ITEMS: {
  to: string;
  label: string;
  icon: ReactNode;
  isActive: (path: string) => boolean;
}[] = [
  { to: '/', label: 'Resumen', icon: <HomeIcon />, isActive: (path) => path === '/' },
  {
    to: '/productos',
    label: 'Productos',
    icon: <BoxIcon />,
    isActive: (path) => path === '/productos' || path.startsWith('/productos/'),
  },
  {
    to: '/solicitudes',
    label: 'Solicitudes',
    icon: <InboxIcon />,
    isActive: (path) => path === '/solicitudes' || path.startsWith('/solicitudes/'),
  },
  {
    to: '/contenido',
    label: 'Contenido',
    icon: <TextIcon />,
    isActive: (path) => path === '/contenido',
  },
  {
    to: '/ajustes',
    label: 'Ajustes',
    icon: <SettingsIcon />,
    isActive: (path) => path === '/ajustes',
  },
];

function normalizePath(path: string): string {
  if (path.length > 1) return path.replace(/\/+$/, '') || '/';
  return path;
}

function renderRoute(path: string, me: MeResponse) {
  if (path === '/') return <Resumen me={me} />;
  if (path === '/productos') return <Productos me={me} />;
  if (path === '/productos/nuevo') return <ProductoNuevo me={me} />;
  const productMatch = /^\/productos\/([^/]+)$/.exec(path);
  if (productMatch?.[1]) {
    return <ProductoDetalle me={me} id={decodeURIComponent(productMatch[1])} />;
  }
  if (path === '/solicitudes') return <Solicitudes me={me} />;
  const commissionMatch = /^\/solicitudes\/([^/]+)$/.exec(path);
  if (commissionMatch?.[1]) {
    return <SolicitudDetalle id={decodeURIComponent(commissionMatch[1])} />;
  }
  if (path === '/contenido') return <Contenido me={me} />;
  if (path === '/ajustes') return <Ajustes me={me} />;
  return (
    <section className="panel">
      <p className="eyebrow">Error 404</p>
      <h1>Página no encontrada</h1>
      <p className="muted">La ruta que buscas no existe en el panel.</p>
      <Link to="/" className="btn">
        Volver al resumen
      </Link>
    </section>
  );
}

function AppShell() {
  const { path } = useRouter();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);

  useEffect(() => {
    let active = true;
    api
      .me()
      .then((response) => {
        if (active) setMe(response);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError({
          status: err instanceof ApiError ? err.status : undefined,
          message: err instanceof Error ? err.message : 'No se pudo iniciar sesión',
        });
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <div className="boot-screen">
        <section className="panel" role="alert">
          <h1>No se pudo abrir el panel</h1>
          <p>
            {error.status === 401
              ? 'Tu sesión no es válida o ha caducado. Vuelve a iniciar sesión con Cloudflare Access.'
              : error.message}
          </p>
        </section>
      </div>
    );
  }

  if (!me) {
    return (
      <div className="boot-screen">
        <p className="muted">Cargando administración…</p>
      </div>
    );
  }

  const cleanPath = normalizePath(path);
  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Saltar al contenido
      </a>
      <header className="app-header">
        <div className="header-inner">
          <Link to="/" className="brand" aria-label="Atelier Otaku, ir al resumen">
            <StarMark />
            <span className="brand-name">Atelier Otaku</span>
            <span className="brand-tag">Admin</span>
          </Link>
          <div className="header-meta">
            {me.isLocalDev ? <span className="pill pill-local">Entorno local</span> : null}
            <span className="identity" title={me.identity.email}>
              {me.identity.email}
            </span>
          </div>
        </div>
      </header>

      <nav className="app-nav" aria-label="Navegación principal">
        {NAV_ITEMS.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="nav-link"
            aria-current={item.isActive(cleanPath) ? 'page' : undefined}
          >
            {item.icon}
            <span>{item.label}</span>
          </Link>
        ))}
      </nav>

      <main id="main-content" className="app-main" tabIndex={-1}>
        {renderRoute(cleanPath, me)}
      </main>
    </div>
  );
}

export function App() {
  return (
    <RouterProvider>
      <AppShell />
    </RouterProvider>
  );
}
