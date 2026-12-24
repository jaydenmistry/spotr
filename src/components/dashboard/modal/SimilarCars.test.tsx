// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("axios", () => ({ default: { get: vi.fn(), isAxiosError: (error: { response?: unknown }) => Boolean(error?.response) } }));

import axios from "axios";
import type { LeadRecord } from "@/lib/vehicleAnalytics";
import { SimilarCars } from "./SimilarCars";

const lead = { id: "lead-1", year: 2021, make: "Honda", model: "Accord", miles: 32000, price: 24900 } as LeadRecord;
const estimate = { low: 25210, mid: 26480, high: 27790, count: 3, source: "similar cars" };
const comparables = [{ year: 2021, miles: 30000, price: 26900 }, { year: 2020, miles: 41000, price: 24500 }, { year: 2022, miles: 12000, price: 29900 }];
const get = axios.get as Mock;

beforeEach(() => get.mockReset().mockResolvedValue({ data: { estimate, comparables, provider: "Marketcheck" } }));
afterEach(cleanup);

describe("SimilarCars", () => {
  it("waits for a click before spending a lookup on a real car", async () => {
    const onEstimate = vi.fn();
    render(<SimilarCars lead={lead} sample={false} onEstimate={onEstimate} />);
    expect(get).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Find similar cars" }));
    expect(await screen.findByText("$25,200 to $27,800")).toBeTruthy();
    expect(screen.getByText("Last listed prices from Marketcheck, not sale prices.")).toBeTruthy();
    expect(onEstimate).toHaveBeenCalledExactlyOnceWith(estimate);
    // The button is gone, so the keyboard moves to what replaced it.
    await waitFor(() => expect(document.activeElement?.textContent).toContain("3 similar cars"));
  });

  it("shows a sample car's straight away, and never calls them real", async () => {
    get.mockResolvedValue({ data: { estimate, comparables, provider: "Sample data" } });
    render(<SimilarCars lead={lead} sample />);
    expect(await screen.findByText(/^Simulated listings, not real cars\./)).toBeTruthy();
    expect(screen.queryByText(/metered/)).toBeNull();
  });

  it("lists everything on the chart in a table, this car included", async () => {
    render(<SimilarCars lead={lead} sample />);
    await userEvent.click(await screen.findByRole("button", { name: "Show as table" }));
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1).map((row) => row.textContent);
    expect(rows).toEqual(["202041,000 mi$24,500", "2021 (this car)32,000 mi$24,900", "202130,000 mi$26,900", "202212,000 mi$29,900"]);
  });

  it("offers a plain retry when a sample's lookup fails", async () => {
    get.mockRejectedValueOnce({ response: { data: { error: "Too many lookups. Try again in a few minutes." } } });
    render(<SimilarCars lead={lead} sample />);
    expect((await screen.findByRole("alert")).textContent).toBe("Too many lookups. Try again in a few minutes.");
    expect(screen.queryByText(/metered/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("img", { name: /This car asks \$24,900/ })).toBeTruthy();
  });

  it("says what's missing when there's nothing to compare", async () => {
    get.mockResolvedValue({ data: { estimate: null, comparables: [], provider: "Marketcheck" } });
    const { rerender } = render(<SimilarCars key="a" lead={lead} sample />);
    expect(await screen.findByText(/Not enough similar cars/)).toBeTruthy();
    rerender(<SimilarCars key="b" lead={{ ...lead, miles: null }} sample />);
    expect(await screen.findByText(/This listing has no mileage/)).toBeTruthy();
  });

  it("labels more than one mileage along the bottom", async () => {
    get.mockResolvedValue({ data: { estimate, comparables: [{ year: 2021, miles: 9600, price: 28900 }, { year: 2021, miles: 36500, price: 24100 }], provider: "Sample data" } });
    render(<SimilarCars lead={{ ...lead, miles: 18400 }} sample />);
    await screen.findByRole("img");
    expect(screen.getAllByText(/^\d+K mi$/).map((label) => label.textContent)).toEqual(["10K mi", "20K mi", "30K mi"]);
  });

  it("draws an axis even when every price is the same", async () => {
    get.mockResolvedValue({ data: { estimate: { ...estimate, low: 24900, mid: 24900, high: 24900 }, comparables: [{ year: 2021, miles: 32000, price: 24900 }], provider: "Sample data" } });
    const { container } = render(<SimilarCars lead={lead} sample />);
    await screen.findByRole("img");
    expect(container.innerHTML).not.toContain("NaN");
  });
});
