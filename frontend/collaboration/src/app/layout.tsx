import type { Metadata } from "next";
import localFont from "next/font/local";
import { NuqsAdapter } from "nuqs/adapters/next/app";

import "@liveblocks/react-ui/styles.css";
import "@liveblocks/react-tiptap/styles.css";
import "@livekit/components-styles";
import "./globals.css";

import { Toaster } from "@/components/ui/sonner";
import { ConvexClientProvider } from "@/components/convex-client-provider";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: {
    default: "ConnectVee · Collaboration",
    template: "ConnectVee · %s",
  },
  description: "Real-time document collaboration with video meetings",
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" data-theme="dark" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var p=new URLSearchParams(location.search).get("theme");var pt={};try{pt=JSON.parse(localStorage.getItem("connectvee_page_themes")||"{}")||{};}catch(e){}var g=localStorage.getItem("connectvee_theme");var t=(p==="light"||p==="dark")?p:(pt.collaboration==="light"||pt.collaboration==="dark")?pt.collaboration:(g==="light"||g==="dark")?g:"dark";var r=document.documentElement;r.dataset.theme=t;r.classList.toggle("dark",t==="dark");r.classList.toggle("light",t==="light");}catch(e){}})();`,
          }}
        />
      </head>
      <body className={`${geistSans.className} antialiased`}>
        <ConvexClientProvider>
          <NuqsAdapter>
            <Toaster />
            {children}
          </NuqsAdapter>
        </ConvexClientProvider>
      </body>
    </html>
  );
}
