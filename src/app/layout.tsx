import type { Metadata } from "next";
import { Nunito } from "next/font/google";
import Script from "next/script";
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

const SITE_URL = process.env.NEXT_PUBLIC_APP_URL || "https://planposter.com";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: "Plan Poster",
  title: {
    default: "Plan Poster - Social Media Management & Intelligence",
    template: "%s",
  },
  description: "Enterprise multi-platform social media publishing, scheduling, and intelligence with Plan Poster",
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48", type: "image/x-icon" },
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/images/plan-poster-icon-48.png", sizes: "48x48", type: "image/png" },
      { url: "/images/plan-poster-icon-96.png", sizes: "96x96", type: "image/png" },
      { url: "/images/plan-poster-icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "Plan Poster",
    title: "Plan Poster - Social Media Management & Intelligence",
    description: "Enterprise multi-platform social media publishing, scheduling, and intelligence with Plan Poster",
    images: [
      {
        url: "/images/plan-poster-og.png",
        width: 1200,
        height: 630,
        alt: "Plan Poster - Multi-Platform Social Media Scheduling",
      },
      {
        url: "/images/plan-poster-logo-512.png",
        width: 512,
        height: 512,
        alt: "Plan Poster Logo",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Plan Poster - Social Media Management & Intelligence",
    description: "Enterprise multi-platform social media publishing, scheduling, and intelligence with Plan Poster",
    images: ["/images/plan-poster-og.png"],
  },
  verification: {
    other: {
      "facebook-domain-verification": ["zminikzspmwfatpq2bwexmu1ffx908"],
    },
  },
};

const organizationSchema = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: "Plan Poster",
      alternateName: ["PlanPoster", "PlanPoster.com"],
      url: SITE_URL,
      logo: {
        "@type": "ImageObject",
        url: `${SITE_URL}/images/plan-poster-logo-512.png`,
        width: 512,
        height: 512,
        caption: "Plan Poster Logo",
      },
      image: `${SITE_URL}/images/plan-poster-logo-512.png`,
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: "Plan Poster",
      alternateName: "PlanPoster",
      publisher: {
        "@id": `${SITE_URL}/#organization`,
      },
    },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${nunito.variable} ${nunito.className} h-full antialiased font-sans`}
    >
      <head>
        <meta name="facebook-domain-verification" content="zminikzspmwfatpq2bwexmu1ffx908" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationSchema),
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  localStorage.removeItem('postingtube_theme');
                  localStorage.removeItem('planposter_theme');
                  document.documentElement.classList.remove('dark');
                  document.documentElement.removeAttribute('data-theme');
                  document.documentElement.style.colorScheme = 'light';
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className={`${nunito.className} min-h-full flex flex-col font-sans`}>
        {/* Google Tag Manager / Google Analytics (Deferred until after window load so mobile first-paint is instant) */}
        <Script
          src="https://www.googletagmanager.com/gtm.js?id=GTM-KPWPPCT4"
          strategy="lazyOnload"
        />
        <Script id="gtm-init" strategy="lazyOnload">
          {`
            window.dataLayer = window.dataLayer || [];
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
            gtag('config', 'GTM-KPWPPCT4');
          `}
        </Script>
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
