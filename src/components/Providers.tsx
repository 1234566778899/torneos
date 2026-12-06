"use client";

import {
  BrandVariants,
  createDOMRenderer,
  createLightTheme,
  FluentProvider,
  RendererProvider,
  renderToStyleElements,
  SSRProvider,
  Theme,
  Toaster,
} from "@fluentui/react-components";
import { useServerInsertedHTML } from "next/navigation";
import { useRef, useState } from "react";

// Rampa de marca TorneoPro (azul institucional #1F3A5F)
const brand: BrandVariants = {
  10: "#04070D", 20: "#0D1829", 30: "#132545", 40: "#17305C", 50: "#1B3B72",
  60: "#1F4687", 70: "#25529A", 80: "#2F5FA9", 90: "#416EB5", 100: "#537DC0",
  110: "#668CCA", 120: "#7A9CD3", 130: "#8EACDC", 140: "#A3BCE4", 150: "#B8CCEC", 160: "#CEDCF3",
};

const theme: Theme = { ...createLightTheme(brand), fontFamilyBase: "'Segoe UI', 'Segoe UI Web (West European)', -apple-system, BlinkMacSystemFont, Roboto, 'Helvetica Neue', sans-serif" };

export const TOASTER_ID = "app-toaster";

export function Providers({ children }: { children: React.ReactNode }) {
  const [renderer] = useState(() => createDOMRenderer());
  const didRender = useRef(false);

  useServerInsertedHTML(() => {
    if (didRender.current) return null;
    didRender.current = true;
    return <>{renderToStyleElements(renderer)}</>;
  });

  return (
    <RendererProvider renderer={renderer}>
      <SSRProvider>
        <FluentProvider theme={theme} style={{ minHeight: "100vh", background: "#F5F5F5" }}>
          {children}
          <Toaster toasterId={TOASTER_ID} position="bottom-end" />
        </FluentProvider>
      </SSRProvider>
    </RendererProvider>
  );
}
