import type { Metadata, Viewport } from "next";
import { cookies, headers } from "next/headers";
import "./globals.css";
// Sistema visual del prototipo Withyouly v7: las reglas viven bajo .wy, así que
// solo afectan a las pantallas que envuelven su contenido en esa clase.
import "./withyouly.css";
// Capa de paridad con la entrega v58: tipografia, colores y controles finales.
import "./withyouly-v58-parity.css";
// Correcciones medidas en la verificacion E2E (se cargan al final).
import "./withyouly-e2e-fixes.css";
// Paletas de acento: capa aditiva cargada al final; violeta no se altera.
import "./palettes.css";
// Inicio/feed alineado con la demo live v61 (geometría, composer y tarjetas).
import "./withyouly-feed-v61.css";
// Selector de idioma: control propio con globo, valor y chevron.
import "./withyouly-language.css";
import ReadingSizeSync from "@/components/ReadingSizeSync";
import SessionExpiredGuard from "@/components/providers/SessionExpiredGuard";
import LogoutFailedGuard from "@/components/providers/LogoutFailedGuard";
import ChunkReloadGuard from "@/components/providers/ChunkReloadGuard";
import { I18nProvider } from "@/components/providers/I18nProvider";
import { ThemeProvider } from "@/components/providers/ThemeProvider";
import { normalizePalette, normalizeTheme } from "@/lib/appearance";
import { DEFAULT_LANGUAGE, type Language } from "@/lib/i18n/messages";

// Base para las URLs absolutas de las vistas previas (Open Graph). En Vercel se
// usa el dominio del despliegue; NEXT_PUBLIC_SITE_URL permite fijar el dominio propio.
const siteUrl =
  process.env.NEXT_PUBLIC_SITE_URL ??
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "http://localhost:3000");

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: "Whityouly",
  description: "Refugio anónimo",
  applicationName: "Withyouly",
  appleWebApp: {
    capable: true,
    title: "Withyouly",
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  other: {
    "mobile-web-app-capable": "yes",
    "apple-mobile-web-app-capable": "yes",
  },
};

// En móvil el teclado virtual debe reducir el área visible: así el panel de
// comentarios y su campo de escritura quedan por encima del teclado.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: "#6246F5",
};

/**
 * Elige el idioma inicial a partir de `accept-language` cuando aún no hay
 * cookie: gana el idioma que aparezca antes en la cabecera; si no hay
 * preferencia reconocible, se mantiene el español por defecto.
 */
function preferredLanguage(acceptLanguage: string | null): Language {
  if (!acceptLanguage) return DEFAULT_LANGUAGE;

  let englishAt = -1;
  let spanishAt = -1;

  acceptLanguage.split(",").forEach((entry, index) => {
    const code = entry.trim().toLowerCase().split(";")[0]?.trim().slice(0, 2);
    if (code === "en" && englishAt === -1) englishAt = index;
    if (code === "es" && spanishAt === -1) spanishAt = index;
  });

  if (englishAt !== -1 && (spanishAt === -1 || englishAt < spanishAt)) {
    return "en";
  }
  return DEFAULT_LANGUAGE;
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const store = await cookies();
  const value = store.get("withyouly-language")?.value?.toLowerCase().slice(0, 2);
  // La cookie manda; sin cookie (o con un valor desconocido) se negocia con
  // `accept-language` antes de caer en el español por defecto.
  const language: Language =
    value === "en" || value === "es"
      ? value
      : preferredLanguage((await headers()).get("accept-language"));

  // El tema también se decide en el servidor para evitar un destello: solo se
  // fija `data-theme` cuando es claro u oscuro; «sistema» deja actuar al CSS.
  const theme = normalizeTheme(store.get("withyouly-theme")?.value);
  // La paleta se fija siempre en SSR para evitar un destello de color.
  const palette = normalizePalette(store.get("withyouly-palette")?.value);

  return (
    <html
      lang={language}
      data-theme={theme === "system" ? undefined : theme}
      data-palette={palette}
    >
      <head>
        {/* v58 declara Inter en la pila tipográfica pero no la descarga: se ve con la
            fuente del sistema. No se carga ninguna webfont para conservar ese aspecto. */}
      </head>
      <body className={`antialiased font-body-md`}>
        <I18nProvider initialLanguage={language}>
          <ThemeProvider initialTheme={theme} initialPalette={palette}>
            <ReadingSizeSync />
            <SessionExpiredGuard />
            <LogoutFailedGuard />
            <ChunkReloadGuard />
            {children}
          </ThemeProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
