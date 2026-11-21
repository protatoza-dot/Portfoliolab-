import { useEffect, useMemo, useState } from "react";
import { cachedLogoColor, logoColor } from "./logos";
import { colorMap } from "./palette";

/**
 * Asset colours for a set of tickers, read from each company's logo (cached per browser) and passed through the same
 * colorMap rules as the app, so a ticker looks the same on the intro page and in the tool.
 */
export function useAssetColors(tickers: string[]): Record<string, string> {
  const key = tickers.join(",");
  const [logo, setLogo] = useState<Record<string, string | null>>({});
  useEffect(() => {
    let alive = true;
    key.split(",").filter(Boolean).forEach((sym) => {
      const cached = cachedLogoColor(sym);
      if (cached !== undefined) {
        setLogo((m) => (sym in m ? m : { ...m, [sym]: cached }));
        return;
      }
      void logoColor(sym).then((c) => alive && setLogo((m) => ({ ...m, [sym]: c })));
    });
    return () => {
      alive = false;
    };
  }, [key]);
  return useMemo(() => colorMap(key.split(",").filter(Boolean), logo), [key, logo]);
}
