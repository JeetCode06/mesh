import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/lib/auth/auth-context";
import { ToastProvider } from "@/components/toast";
import { TopNav } from "@/components/top-nav";
import { MembershipConfirmGate } from "@/components/membership-confirm-gate";
import { OnboardingRedirect } from "@/components/onboarding-redirect";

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
          <ToastProvider>
            <TopNav />
            {children}
            <OnboardingRedirect />
            <MembershipConfirmGate />
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
