/** @type {import('next').NextConfig} */

// Origen de la API para la CSP. En producción viene de .env.production.local.
const apiOrigin = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000').origin;
  } catch {
    return 'http://localhost:3000';
  }
})();

const isDev = process.env.NODE_ENV === 'development';

// Next inserta scripts y estilos en línea, así que `unsafe-inline` es necesario.
// No se permite `unsafe-eval` fuera de desarrollo. El resto queda restringido a
// la propia web y al origen de la API.
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${apiOrigin}`,
  `media-src 'self' blob: ${apiOrigin}`,
  "font-src 'self' data:",
  `connect-src 'self' ${apiOrigin}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const securityHeaders = [
  {
    key: 'Content-Security-Policy',
    value: contentSecurityPolicy,
  },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=31536000; includeSubDomains; preload',
  },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(self), geolocation=(), payment=(), usb=()',
  },
  { key: 'X-DNS-Prefetch-Control', value: 'off' },
];

// Los 24 SVG del catálogo son inmutables: sin caché larga la galería vuelve a
// pedirlos todos en cada visita y puede chocar con el rate limit de nginx.
// Se excluye `/avatars/custom`, que fija su propia cabecera en su route handler.
const avatarCatalogSource = `/avatars/:file(${[
  ...Array.from({ length: 12 }, (_, index) => String(index + 25)),
  ...Array.from({ length: 12 }, (_, index) => `animal-${String(index + 1).padStart(2, '0')}`),
].join('|')}).svg`;

const nextConfig = {
  // Deja de anunciar la versión del framework.
  poweredByHeader: false,
  // El optimizador de imágenes es superficie de CPU/disco y aquí no aporta:
  // los avatares ya usan `unoptimized` y el resto de medios viene de la API.
  images: { unoptimized: true },
  // En la VM cada build va a su propia carpeta y el servidor lee un enlace
  // (.next-live) que se cambia al terminar: así un despliegue no borra los
  // archivos que está sirviendo. En local y en Vercel sigue siendo .next.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
      {
        source: avatarCatalogSource,
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
    ];
  },
  async redirects() {
    return [
      {
        // La sección se llama Feed; /dashboard era el nombre anterior.
        source: '/dashboard/:path*',
        destination: '/feed',
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
