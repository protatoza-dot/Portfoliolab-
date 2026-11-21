import { useState } from "react";
import { logoUrl } from "../lib/logos";
import { inkOn } from "../lib/palette";

/**
 * The company logo on a white tile, ringed in the ticker's colour. While the remote logo is still loading the tile
 * shows the ticker's initials (never an empty ring); if there is no logo at all, initials sit on the ticker colour.
 */
export function AssetLogo({ symbol, color, size = 38 }: { symbol: string; color: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const initials = symbol.replace(/[^A-Z0-9]/g, "").slice(0, 2);
  if (failed)
    return (
      <span className="logo logo--initials" style={{ width: size, height: size, background: color, color: inkOn(color) }} aria-hidden>
        {initials}
      </span>
    );
  return (
    <span className={`logo${loaded ? " is-loaded" : ""}`} style={{ width: size, height: size, boxShadow: `0 0 0 2px ${color}` }} aria-hidden>
      {!loaded && <span className="logo__wait">{initials}</span>}
      <img
        src={logoUrl(symbol)}
        alt=""
        loading="lazy"
        decoding="async"
        crossOrigin="anonymous"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
      />
    </span>
  );
}
