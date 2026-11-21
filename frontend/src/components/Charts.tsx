// Lazy-loaded (Plotly is large). Keeps the PRODUCT.md rule: a minimal mode bar with scroll zoom, drag to pan,
// pinch zoom and double-click reset, exactly like the Streamlit app.
import Plotly from "plotly.js-cartesian-dist-min"; // scatter + heatmap only: about a third of the full bundle
import createPlotlyComponent from "react-plotly.js/factory";
import type { Result } from "../lib/types";
import { ASSET_COLORS, LINE_DASHES } from "../lib/palette";

const Plot = createPlotlyComponent(Plotly);

const MODEBAR_REMOVE = [
  "lasso2d", "select2d", "autoScale2d", "zoom2d", "pan2d", "zoomIn2d", "zoomOut2d", "toImage",
  "sendDataToCloud", "toggleSpikelines", "hoverClosestCartesian", "hoverCompareCartesian",
] as const;
const CONFIG = {
  displayModeBar: true,
  // Same list as the Streamlit app; Plotly's typings lag behind some button ids, so cast.
  modeBarButtonsToRemove: [...MODEBAR_REMOVE] as unknown as Plotly.ModeBarDefaultButtons[],
  scrollZoom: true,
  doubleClick: "reset+autosize" as const,
  responsive: true,
  displaylogo: false,
};

function theme(dark: boolean) {
  return {
    ink: dark ? "#e8eaf6" : "#0f172a",
    muted: dark ? "#9aa0c3" : "#64748b",
    grid: dark ? "rgba(154,160,195,0.16)" : "rgba(100,116,139,0.14)",
    hoverBg: dark ? "#1f2342" : "#ffffff",
  };
}

const FONT = "Prompt, system-ui, sans-serif";
const NUM_FONT = "Anuphan, Prompt, system-ui, sans-serif"; // tabular digits for ticks and cell values

interface Common {
  result: Result;
  colors: Record<string, string>;
  dark: boolean;
  labels: { y: string; value: string; corr: string };
}

export function PriceChart({ result, colors, dark, labels }: Common) {
  const th = theme(dark);
  const data = result.tickers.map((tk, i) => ({
    type: "scatter" as const,
    mode: "lines" as const,
    name: tk,
    x: result.rebased.dates,
    y: result.rebased.series[tk],
    line: { color: colors[tk], width: 2, dash: LINE_DASHES[Math.floor(i / ASSET_COLORS.length) % LINE_DASHES.length] },
    hovertemplate: `<b>${tk}</b><br>%{x|%Y-%m-%d}<br>${labels.value}: %{y:.1f}<extra></extra>`,
  }));
  // Each line is named at its right end, so telling series apart never depends on colour alone. Labels that would
  // overlap are nudged apart vertically (in data units, with a minimum gap of 4.5% of the value range).
  const lastDate = result.rebased.dates[result.rebased.dates.length - 1];
  const isNum = (v: number | null): v is number => typeof v === "number" && Number.isFinite(v);
  const ends = result.tickers
    .map((tk) => ({ tk, y: [...result.rebased.series[tk]].reverse().find(isNum) }))
    .filter((e): e is { tk: string; y: number } => e.y !== undefined)
    .sort((a, b) => a.y - b.y);
  const all = result.tickers.flatMap((tk) => result.rebased.series[tk]).filter(isNum);
  const gap = (Math.max(...all) - Math.min(...all)) * 0.045 || 1;
  const placedY: number[] = [];
  ends.forEach((e, i) => placedY.push(i === 0 ? e.y : Math.max(e.y, placedY[i - 1] + gap)));
  const annotations = ends.map((e, i) => ({
    x: lastDate,
    y: placedY[i],
    xanchor: "left" as const,
    yanchor: "middle" as const,
    xshift: 6,
    // A short stroke in the line's colour, then the symbol in ink (light asset colours fail contrast as text).
    text: `<span style="color:${colors[e.tk]}">━</span> <b>${e.tk}</b>`,
    showarrow: false,
    font: { family: FONT, size: 12, color: th.ink },
  }));
  return (
    <Plot
      data={data}
      layout={{
        autosize: true,
        height: 440,
        // Room for the end labels: stroke + gap (~22px) + bold symbol (~9px a character) + xshift and breathing room.
        margin: { l: 56, r: 40 + 9 * Math.max(...result.tickers.map((tk) => tk.length)), t: 16, b: 40 },
        annotations,
        paper_bgcolor: "rgba(0,0,0,0)",
        plot_bgcolor: "rgba(0,0,0,0)",
        font: { family: FONT, color: th.ink, size: 13 },
        hovermode: "x unified",
        hoverlabel: { bgcolor: th.hoverBg, font: { family: FONT } },
        dragmode: "pan",
        legend: { orientation: "h", x: 0, y: -0.14, yanchor: "top", font: { color: th.ink } },
        // The axis ends at the data (autorange padded it out to the next year on phones).
        xaxis: { gridcolor: th.grid, zeroline: false, tickfont: { color: th.muted, family: NUM_FONT }, range: [result.rebased.dates[0], lastDate] },
        yaxis: { gridcolor: th.grid, zeroline: false, title: { text: labels.y, font: { color: th.muted } }, tickfont: { color: th.muted, family: NUM_FONT } },
        modebar: { bgcolor: "rgba(0,0,0,0)", color: th.muted, activecolor: "#4338ca" },
      }}
      config={CONFIG}
      useResizeHandler
      style={{ width: "100%" }}
    />
  );
}

export function CorrHeatmap({ result, dark, labels }: Common) {
  const th = theme(dark);
  return (
    <Plot
      data={[
        {
          type: "heatmap",
          z: result.corr,
          x: result.tickers,
          y: result.tickers,
          zmin: -1,
          zmax: 1,
          // Diverging scale with meaning: warm = move together (less spreading of risk), cool sky = move apart.
          // Neither end is an identity colour; ends stay light enough for the ink figures in each cell (≥4.5:1).
          colorscale: [
            [0, dark ? "#2c6a92" : "#8ccdf5"],
            [0.5, dark ? "#262a4a" : "#f1f3f9"],
            [1, dark ? "#9c5a1c" : "#f5b26b"],
          ],
          text: result.corr.map((r) => r.map((v) => (v == null ? "" : v.toFixed(2)))) as unknown as string[],
          texttemplate: "%{text}",
          textfont: { family: NUM_FONT, size: 12, color: th.ink },
          xgap: 3,
          ygap: 3,
          hovertemplate: `%{y} vs %{x}<br>${labels.corr}: %{z:.2f}<extra></extra>`,
          colorbar: { thickness: 10, outlinewidth: 0, tickfont: { color: th.muted, family: NUM_FONT }, len: 0.85 },
        },
      ]}
      layout={{
        autosize: true,
        height: 420,
        margin: { l: 70, r: 20, t: 16, b: 50 },
        paper_bgcolor: "rgba(0,0,0,0)",
        plot_bgcolor: "rgba(0,0,0,0)",
        font: { family: FONT, color: th.ink, size: 13 },
        yaxis: { autorange: "reversed", tickfont: { color: th.muted, family: NUM_FONT } },
        xaxis: { tickfont: { color: th.muted, family: NUM_FONT } },
        dragmode: "pan",
        modebar: { bgcolor: "rgba(0,0,0,0)", color: th.muted, activecolor: "#4338ca" },
      }}
      config={CONFIG}
      useResizeHandler
      style={{ width: "100%" }}
    />
  );
}
