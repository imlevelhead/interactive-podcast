import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Interactive Podcast",
  description: "Talk to any podcast. Upload an MP3, clone the host's voice, and interrupt with questions.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
