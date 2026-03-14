import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OpenRAG",
  description: "Plataforma de busca inteligente de documentos",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body>
        <div>{children}</div>
      </body>
    </html>
  );
}
