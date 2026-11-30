export const metadata = { title: "Bol Ke Bharo", description: "Fill any form by talking" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#fafaf7", color: "#1a1a1a" }}>
        {children}
      </body>
    </html>
  );
}
