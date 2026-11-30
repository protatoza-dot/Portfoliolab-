import { describe, expect, it } from "vitest";
import { yahooHistoryUrl } from "./source";

describe("yahooHistoryUrl", () => {
  it("opens the history page on the app's date range (end day included)", () => {
    expect(yahooHistoryUrl("AAPL", "2021-12-02", "2026-11-30")).toBe(
      "https://finance.yahoo.com/quote/AAPL/history/?period1=1638403200&period2=1796083200",
    );
  });
  it("encodes index and crypto symbols, keeps Thai suffixes", () => {
    expect(yahooHistoryUrl("^GSPC", "2024-01-01", "2024-01-02")).toContain("/quote/%5EGSPC/history/");
    expect(yahooHistoryUrl("BTC-USD", "2024-01-01", "2024-01-02")).toContain("/quote/BTC-USD/history/");
    expect(yahooHistoryUrl("PTT.BK", "2024-01-01", "2024-01-02")).toContain("/quote/PTT.BK/history/");
  });
});
