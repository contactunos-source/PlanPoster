import type { Metadata } from "next";
import { Geist, Geist_Mono, Inter } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Plan Poster - Social Media Management & Intelligence",
    template: "%s",
  },
  description: "Enterprise multi-platform social media publishing, scheduling, and intelligence with Plan Poster",
  icons: {
    icon: "/plan-poster-bird.svg",
    shortcut: "/plan-poster-bird.svg",
    apple: "/images/plan-poster-logo-dark.png",
  },
  verification: {
    other: {
      "facebook-domain-verification": ["zminikzspmwfatpq2bwexmu1ffx908"],
    },
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${geistSans.variable} ${geistMono.variable} h-full antialiased font-sans`}
    >
      <head>
        {/* Google Tag Manager / Google Analytics (GTM-KPWPPCT4) */}
        <script async src="https://www.googletagmanager.com/gtm.js?id=GTM-KPWPPCT4" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              window.dataLayer = window.dataLayer || [];
              function gtag(){dataLayer.push(arguments);}
              gtag('js', new Date());
              gtag('config', 'GTM-KPWPPCT4');
            `,
          }}
        />
        <meta name="facebook-domain-verification" content="zminikzspmwfatpq2bwexmu1ffx908" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  localStorage.removeItem('postingtube_theme');
                  document.documentElement.classList.remove('dark');
                  document.documentElement.removeAttribute('data-theme');
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col font-sans">
        {/* Google Tag Manager (noscript fallback) */}
        <noscript>
          <iframe
            src="https://www.googletagmanager.com/ns.html?id=GTM-KPWPPCT4"
            height="0"
            width="0"
            style={{ display: 'none', visibility: 'hidden' }}
          />
        </noscript>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
