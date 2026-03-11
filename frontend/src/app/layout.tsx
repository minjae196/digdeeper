import type { Metadata } from "next";
import GlobalPlayer from "@/components/GlobalPlayer";
import MobileHeader from "@/components/MobileHeader";
import Sidebar from "@/components/Sidebar";
import { AudioPlayerProvider } from "@/context/AudioPlayerContext";
import "./globals.css";

export const metadata: Metadata = {
  title: "Dig Deeper | Music Discovery Studio",
  description:
    "Discover, branch, and export taste-based music recommendations with Dig Deeper.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full">
      <body
        className="min-h-screen bg-[var(--canvas)] font-body text-[var(--text-main)] antialiased"
      >
        <AudioPlayerProvider>
          <div className="relative flex min-h-screen">
            <Sidebar />
            <div className="min-h-screen flex-1 lg:pl-[292px]">
              <MobileHeader />
              <main className="min-h-[calc(100vh-58px)] pb-44 lg:min-h-screen lg:pb-36">
                {children}
              </main>
            </div>
          </div>
          <GlobalPlayer />
        </AudioPlayerProvider>
      </body>
    </html>
  );
}
