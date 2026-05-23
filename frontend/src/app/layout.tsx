import type { Metadata } from "next"
import { Toaster } from "react-hot-toast"
import { AuthProvider } from "@/providers/AuthProvider"
import "./globals.css"

export const metadata: Metadata = {
  title: "EduPlatform",
  description: "AI-powered learning management system",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          {children}
        </AuthProvider>
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 4000,
            style: { fontSize: "14px" },
            success: { iconTheme: { primary: "#6366f1", secondary: "#fff" } },
          }}
        />
      </body>
    </html>
  )
}
