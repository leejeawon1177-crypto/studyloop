import type { Metadata, Viewport } from "next";
import InstallPrompt from "@/components/InstallPrompt";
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
  interactiveWidget: "resizes-content",
  viewportFit: "cover",
  themeColor: "#1d4ed8",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased max-md:scroll-pb-[calc(5rem+env(safe-area-inset-bottom))]">
      <body className="flex min-h-full flex-col bg-[#f7f8fa] text-[#111827] pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
        <InstallPrompt />
        {children}
      </body>
    </html>
  );
}
