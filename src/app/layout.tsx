import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "StudyLoop",
  applicationName: "StudyLoop",
  description: "목표 설정부터 복습까지, 과목별 AI 학습 도우미",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "StudyLoop", statusBarStyle: "default" },
  icons: { apple: "/icons/icon-180.png" },
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#4f46e5",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
