import type { Config } from "tailwindcss";
import tailwindcssAnimate from "tailwindcss-animate";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        "on-primary": "hsl(var(--primary-foreground))",
        "primary-container": "hsl(var(--primary-container))",
        "on-primary-container": "hsl(var(--primary-foreground))",
        "primary-soft": "hsl(var(--primary-soft))",
        "on-primary-soft": "hsl(var(--on-primary-soft))",
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        "on-secondary": "hsl(var(--secondary-foreground))",
        "secondary-container": "#F3EEFF",
        "on-secondary-container": "#3A28C0",
        tertiary: "#703700",
        "on-tertiary": "#FFFFFF",
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        error: "#BA1A1A",
        "on-error": "#FFFFFF",
        "error-container": "#FFDAD6",
        "on-error-container": "#93000A",
        success: "#006E2D",
        "on-success": "#FFFFFF",
        "success-container": "#DCFCE7",
        "on-success-container": "#004D1F",
        warning: "#904D00",
        "on-warning": "#FFFFFF",
        "warning-container": "#FFDCC3",
        "on-warning-container": "#2F1500",
        surface: "#F9F9FF",
        "surface-container-lowest": "#FFFFFF",
        "surface-container-low": "#F3F3FA",
        "surface-container": "#EDEDF4",
        "surface-container-high": "#E7E8EF",
        "surface-container-highest": "#E1E2E9",
        "on-surface": "#191C20",
        "surface-variant": "#DEE2EF",
        "on-surface-variant": "#424751",
        outline: "#727782",
        "outline-variant": "#C2C6D3",
        "inverse-surface": "#2E3036",
        "inverse-on-surface": "#F0F0F7",
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      fontFamily: {
        sans: ['"Instrument Sans"', "ui-sans-serif", "system-ui", "sans-serif"],
        display: ['"Wix Madefor Display"', "ui-sans-serif", "system-ui", "sans-serif"],
        headline: ['"Wix Madefor Display"', "ui-sans-serif", "system-ui", "sans-serif"],
        title: ['"Instrument Sans"', "ui-sans-serif", "system-ui", "sans-serif"],
        body: ['"Instrument Sans"', "ui-sans-serif", "system-ui", "sans-serif"],
        label: ['"Instrument Sans"', "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ['"Source Code Pro"', "ui-monospace", "SFMono-Regular", "monospace"],
      },
      fontSize: {
        "display-md": ["36px", { lineHeight: "42px", letterSpacing: "-0.5px", fontWeight: "700" }],
        "display-md-mobile": ["28px", { lineHeight: "34px", letterSpacing: "-0.25px", fontWeight: "700" }],
        "headline-lg": ["28px", { lineHeight: "34px", letterSpacing: "-0.25px", fontWeight: "700" }],
        "headline-md": ["22px", { lineHeight: "28px", letterSpacing: "-0.15px", fontWeight: "600" }],
        "title-lg": ["18px", { lineHeight: "24px", letterSpacing: "0px", fontWeight: "600" }],
        "title-md": ["16px", { lineHeight: "22px", letterSpacing: "0px", fontWeight: "600" }],
        "body-lg": ["16px", { lineHeight: "24px", letterSpacing: "0px", fontWeight: "400" }],
        "body-md": ["14px", { lineHeight: "20px", letterSpacing: "0px", fontWeight: "400" }],
        "label-lg": ["14px", { lineHeight: "20px", letterSpacing: "0.1px", fontWeight: "600" }],
        "label-md": ["12px", { lineHeight: "16px", letterSpacing: "0.2px", fontWeight: "600" }],
        "label-sm": ["11px", { lineHeight: "14px", letterSpacing: "0.3px", fontWeight: "500" }],
        "mono-md": ["13px", { lineHeight: "18px", letterSpacing: "0px", fontWeight: "500" }],
      },
      spacing: {
        "gutter-xs": "4px",
        "gutter-sm": "8px",
        "gutter-md": "16px",
        "gutter-lg": "24px",
        "gutter-xl": "32px",
      },
      transitionDuration: {
        "state-change": "120ms",
        "surface-enter": "220ms",
        "surface-exit": "150ms",
      },
      transitionTimingFunction: {
        "state-change": "ease-out",
        "surface-enter": "cubic-bezier(0.2, 0, 0, 1)",
        "surface-exit": "cubic-bezier(0.3, 0, 1, 1)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-in": {
          "0%": {
            opacity: "0",
            transform: "translateY(10px)",
          },
          "100%": {
            opacity: "1",
            transform: "translateY(0)",
          },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in 0.3s ease-out",
      },
    },
  },
  plugins: [tailwindcssAnimate],
};

export default config;
