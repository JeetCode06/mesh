import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/lib/auth/auth-context";
import { ToastProvider } from "@/components/toast";
import { TopNav } from "@/components/top-nav";
import { MembershipConfirmGate } from "@/components/membership-confirm-gate";
import { OnboardingRedirect } from "@/components/onboarding-redirect";
import { SiteFooter } from "@/components/site-footer";
import { TermsGate } from "@/components/terms-gate";
import { MetaProvider } from "@/lib/meta/meta-context";
import { NumberInputFocus } from "@/components/number-input-focus";
import { AccessProvider } from "@/lib/auth/access-context";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Mesh",
  description: "Mesh - clubs, events, and registrations for your college.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-surface-base" suppressHydrationWarning>
        <AuthProvider>
          <MetaProvider>
            <AccessProvider>
            <ToastProvider>
              <TopNav />
              {children}
              <SiteFooter />
              <OnboardingRedirect />
              <MembershipConfirmGate />
              <TermsGate />
              <NumberInputFocus />
            </ToastProvider>
            </AccessProvider>
          </MetaProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
