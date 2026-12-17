import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import { ConvexClientProvider } from "@/components/ConvexClientProvider";
import { FeedbackProvider } from "@/components/Feedback";
import { Header } from "@/components/Header";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "LendLoop", template: "%s | LendLoop" },
  description: "Borrow what you need. Lend what you don't. A tool-lending board for your neighborhood.",
};

export const viewport: Viewport = {
  themeColor: "#047857",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geist.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-stone-50 text-stone-900">
        <ClerkProvider>
          <ConvexClientProvider>
            <FeedbackProvider>
              <a
                href="#main"
                className="sr-only z-50 rounded-lg bg-white px-3 py-2 text-sm font-medium focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
              >
                Skip to content
              </a>
              <Header />
              <div id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pb-20 sm:px-6">
                {children}
              </div>
              <footer className="border-t border-stone-200 bg-white/60">
                <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-xs text-stone-500 sm:px-6">
                  <span>LendLoop. Borrow what you need. Lend what you don&apos;t.</span>
                  <span>Neighbors see first names only. Emails are never shown.</span>
                </div>
              </footer>
            </FeedbackProvider>
          </ConvexClientProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
