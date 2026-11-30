import type { Metadata } from "next";
import { Nunito } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";

const nunito = Nunito({
  subsets: ["latin"],
  weight: "variable",
  style: ["normal", "italic"],
  variable: "--font-nunito",
  display: "swap",
  preload: true,
  fallback: ["-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"],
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
      className={`${nunito.variable} ${nunito.className} h-full antialiased font-sans`}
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
                  var saved = localStorage.getItem('planposter_theme');
                  var isDark = saved === 'dark';
                  document.documentElement.classList.toggle('dark', isDark);
                  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
                  document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className={`${nunito.className} min-h-full flex flex-col font-sans`}>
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
