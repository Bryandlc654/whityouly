import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "./globals.css";
// Sistema visual del prototipo Withyouly v7: las reglas viven bajo .wy, así que
// solo afectan a las pantallas que envuelven su contenido en esa clase.
import "./withyouly.css";
// Capa de paridad con la entrega v58: tipografia, colores y controles finales.
import "./withyouly-v58-parity.css";
// Correcciones medidas en la verificacion E2E (se cargan al final).
import "./withyouly-e2e-fixes.css";
import ReadingSizeSync from "@/components/ReadingSizeSync";
import SessionExpiredGuard from "@/components/providers/SessionExpiredGuard";
import ChunkReloadGuard from "@/components/providers/ChunkReloadGuard";
import { I18nProvider } from "@/components/providers/I18nProvider";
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

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const store = await cookies();
  const value = store.get("withyouly-language")?.value?.toLowerCase().slice(0, 2);
  const language: Language = value === "en" ? "en" : DEFAULT_LANGUAGE;

  return (
    <html lang={language}>
      <head>
        {/* v58 declara Inter en la pila tipográfica pero no la descarga: se ve con la
            fuente del sistema. No se carga ninguna webfont para conservar ese aspecto. */}
      </head>
      <body className={`antialiased font-body-md`}>
        <I18nProvider initialLanguage={language}>
          <ReadingSizeSync />
          <SessionExpiredGuard />
          <ChunkReloadGuard />
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
