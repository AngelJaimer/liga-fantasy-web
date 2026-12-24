import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Geist } from "next/font/google";
import { BarraInferior, Cabecera } from "@/components/Navegacion";
import PasswordGate from "@/components/PasswordGate";
import { LigaProvider } from "@/lib/LigaProvider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// Títulos y cifras grandes, como en un marcador.
const barlow = Barlow_Condensed({
  variable: "--font-barlow",
  weight: "600",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Liga Fantasy 2026/27",
  description: "Premios de la liga y mercado de LaLiga Fantasy para el grupo",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0c1222",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${barlow.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-neutral-950 text-neutral-100">
        <PasswordGate>
          <LigaProvider>
            <Cabecera />
            <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
            <footer className="px-4 pb-[calc(5rem+env(safe-area-inset-bottom))] pt-4 text-center text-xs text-neutral-500 md:pb-6">
              Datos de LaLiga Fantasy. Los pagos salen del Google Sheet de la liga.
            </footer>
            <BarraInferior />
          </LigaProvider>
        </PasswordGate>
      </body>
    </html>
  );
}
