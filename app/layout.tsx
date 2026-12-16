import type { Metadata, Viewport } from "next";
import "./globals.css";

// Site-wide defaults only. Each public page sets its own Open Graph and Twitter data (with its share image)
// through linkPreview() in lib/link-previews/meta.ts, so nothing here leaks the home image onto other pages.
export const metadata: Metadata = {
  title: { default: "x-algo", template: "%s · x-algo" },
  description: "X's open-source For You algorithm as an MCP server.",
  applicationName: "x-algo",
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fafafa" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
  colorScheme: "light dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        {/* Inter travels in here, so it's ready at first paint. Change v when the font changes: it's cached for good. */}
        <link rel="stylesheet" href="/inter.css?v=1" precedence="default" />
        {/* Browsers only unpack a font once text asks for it, a frame or two too late. This asks before there is any. */}
        <script dangerouslySetInnerHTML={{ __html: 'document.fonts.load("16px Inter")' }} />
        {children}
      </body>
    </html>
  );
}
