import type { Metadata } from "next";
import { Fraunces } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  weight: "variable",
  style: ["normal", "italic"],
  axes: ["SOFT", "WONK", "opsz"],
  variable: "--font-fraunces",
  display: "swap",
  preload: true,
  fallback: ["Georgia", "serif"],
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
      className={`${fraunces.variable} ${fraunces.className} h-full antialiased font-sans`}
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
      <body className={`${fraunces.className} min-h-full flex flex-col font-sans`}>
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
