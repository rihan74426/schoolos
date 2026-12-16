import plugin from "tailwindcss/plugin";

const alpha = (name) => ({ opacityValue }) => (opacityValue === undefined || opacityValue === "1" ? `var(${name})` : `color-mix(in srgb, var(${name}) ${Math.round(Number(opacityValue) * 100)}%, transparent)`);

/** @type {import('tailwindcss').Config} */
const config = {
  // Colours are CSS variables (app/tokens.css), so light/dark switching needs no `dark:` variants.
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    screens: { xs: "420px", sm: "640px", md: "768px", lg: "1024px", xl: "1280px" },
    extend: {
      colors: {
        // Function form so opacity modifiers (bg-surface/90, bg-bg/90) emit CSS; plain var() strings do not.
        bg: alpha("--bg"),
        surface: alpha("--surface"),
        "surface-2": "var(--surface-2)",
        fg: "var(--text)",
        "fg-muted": "var(--text-2)",
        line: "var(--border)",
        "line-strong": "var(--border-strong)",
        brand: { DEFAULT: "var(--brand)", 2: "var(--brand-2)", soft: "var(--brand-soft)" },
        side: { DEFAULT: "var(--side-bg)", text: "var(--side-text)", muted: "var(--side-muted)", hover: "var(--side-hover)", line: "var(--side-border)" },
        ok: "var(--ok)",
        err: "var(--err)",
        warn: "var(--warn)",
      },
      borderRadius: { card: "var(--radius)" },
      boxShadow: { card: "var(--shadow)" },
      backgroundImage: { grad: "var(--grad)" },
      transitionTimingFunction: { brand: "var(--ease)" },
      fontFamily: { sans: ["var(--font-latin)", "var(--font-bengali)", "var(--font-arabic)", "ui-sans-serif", "system-ui", "sans-serif"] },
      keyframes: { "page-in": { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "none" } } },
      animation: { "page-in": "page-in 0.25s var(--ease)" },
      borderColor: { DEFAULT: "var(--border)" },
      minHeight: { tap: "44px" },
      minWidth: { tap: "44px" },
    },
  },
  plugins: [
    // Two component patterns that need selectors Tailwind utilities cannot express.
    plugin(({ addComponents }) =>
      addComponents({
        // Long tables become stacked cards on phones. Cells carry data-label.
        "@media (max-width: 767px)": {
          ".table-cards thead": { display: "none" },
          ".table-cards, .table-cards tbody, .table-cards tr, .table-cards td": { display: "block", width: "100%" },
          ".table-cards tr": { marginBlockEnd: "10px", padding: "8px 12px", border: "1px solid var(--border)", borderRadius: "var(--radius)", background: "var(--surface)", boxShadow: "var(--shadow)" },
          ".table-cards td": { display: "flex", justifyContent: "space-between", gap: "12px", padding: "6px 0", border: "0", textAlign: "end" },
          ".table-cards td::before": { content: "attr(data-label)", flex: "0 0 auto", color: "var(--text-2)", fontSize: "12px", fontWeight: "600", textAlign: "start" },
          ".table-cards td[colspan]": { display: "block", textAlign: "center" },
          ".table-cards td[colspan]::before": { content: "none" },
          ".report-card table": { fontSize: "13px" },
          ".report-card th, .report-card td": { padding: "0.35rem 0.4rem" },
        },
        // Printable report card (exam results). Plain on paper.
        ".report-card": { maxInlineSize: "42rem", marginInline: "auto", padding: "clamp(0.75rem, 4vw, 1.5rem)", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "8px" },
        ".report-card h1": { fontSize: "clamp(1.25rem, 5vw, 1.75rem)" },
        ".report-card h2": { fontSize: "clamp(0.95rem, 3.5vw, 1.15rem)" },
        ".report-card table": { inlineSize: "100%", borderCollapse: "collapse" },
        ".report-card th, .report-card td": { padding: "0.4rem 0.5rem", border: "1px solid var(--border-strong)", textAlign: "start" },
        "@media print": { ".report-card": { border: "0", boxShadow: "none", maxInlineSize: "none", padding: "0" } },
      }),
    ),
  ],
};

export default config;
