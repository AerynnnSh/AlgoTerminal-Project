import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { Terminal } from "@/components/Terminal";
import "./globals.css";
import "./detail.css";
import "./tracker.css";
import "./exchange.css";
import "./analytics.css";

const sans = Geist({ variable: "--sans", subsets: ["latin"] });
const mono = Geist_Mono({ variable: "--mono", subsets: ["latin"] });
export const metadata: Metadata = {
  title: {
    default: "AlgoTerminal · Crypto markets",
    template: "%s · AlgoTerminal",
  },
  description:
    "Compare crypto markets, track favorites and explore price history in USD and IDR.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={sans.variable + " " + mono.variable + " antialiased"}>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem={false}
          disableTransitionOnChange
        >
          <Terminal>{children}</Terminal>
        </ThemeProvider>
      </body>
    </html>
  );
}
