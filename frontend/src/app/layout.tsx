import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import Sidebar from "@/components/Sidebar";
import GlobalPlayer from "@/components/GlobalPlayer";
import { AudioPlayerProvider } from "@/context/AudioPlayerContext";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "Dig Deeper - Music Discovery",
  description: "Discover new music based on your taste",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${inter.variable} ${jetbrainsMono.variable} antialiased bg-[#0A0A0B] text-white`}>
        <AudioPlayerProvider>
          <div className="flex min-h-screen">
            <Sidebar />
            <main className="flex-1 ml-64 pb-20">{children}</main>
          </div>
          <GlobalPlayer />
        </AudioPlayerProvider>
      </body>
    </html>
  );
}
