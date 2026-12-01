import type { MetadataRoute } from 'next';

/**
 * Manifiesto PWA. `start_url` pasa por la comprobación de sesión de `/`, así
 * que al abrir el acceso directo se recupera la cookie de 30 días y se entra al
 * feed sin volver a pedir la contraseña.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Withyouly',
    short_name: 'Withyouly',
    description: 'Refugio anónimo para compartir lo que sientes.',
    lang: 'es',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#FBFBFD',
    theme_color: '#6246F5',
    categories: ['social', 'lifestyle'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      {
        src: '/icons/maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      { name: 'Crear un relato', short_name: 'Crear', url: '/crear' },
      { name: 'Mi espacio', short_name: 'Mi espacio', url: '/mi-diario' },
    ],
  };
}
