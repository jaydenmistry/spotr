// @vitest-environment jsdom
import { cleanup, configure, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ImgHTMLAttributes } from "react";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), isAxiosError: () => false } }));
vi.mock("next/image", () => ({
  default: ({ src, alt }: ImgHTMLAttributes<HTMLImageElement>) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={typeof src === "string" ? src : ""} alt={alt ?? ""} />
  ),
}));

import axios from "axios";
import { DEFAULT_BUY_BOX } from "@/lib/buyBox";
import { getOpportunityAssessment } from "@/lib/opportunity";
import type { LeadRecord } from "@/lib/vehicleAnalytics";
import LeadModal from "./LeadModal";

// The whole dossier mounts here, which can take over a second on a busy machine.
configure({ asyncUtilTimeout: 5000 });

// Scores depend on how old a car is, so they'd change with the year.
const NOW = new Date("2026-12-01T12:00:00Z");

const lead = {
  id: "lead-1", vin: "WP0AB2A99LS000001", year: 2020, make: "Porsche", model: "911", miles: 18400, price: 121900, distanceMiles: 12,
  city: "Duluth", state: "GA", source: "example-dealer.com", vdp_url: "https://example.com/car", photo_url: "https://example.com/car.jpg", stage: "New Leads", createdAt: NOW.toISOString(),
} as LeadRecord;
/** Similar cars list for a lot less than this one asks. */
const market = { low: 99000, mid: 104000, high: 109000, count: 18, source: "similar cars (all Carrera S) that dealers stopped listing in the last 90 days" };
const comparables = Array.from({ length: 18 }, (_, index) => ({ year: 2020, miles: 12000 + index * 1000, price: 104000 }));
const saved = () => getOpportunityAssessment(lead, DEFAULT_BUY_BOX);

let buyBox: () => Promise<unknown>;
let similar: () => Promise<unknown>;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  buyBox = async () => ({ data: { config: DEFAULT_BUY_BOX, persisted: true } });
  similar = async () => ({ data: { estimate: market, comparables, provider: "Marketcheck" } });
  (axios.get as Mock).mockImplementation((url: string) => (url === "/api/buybox" ? buyBox() : url === "/api/leads/comparables" ? similar() : Promise.resolve({ data: { activities: [] } })));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const recommendation = () => screen.getByText("Spotr heuristic recommendation").nextElementSibling!.textContent;

describe("who has the car", () => {
  // The inventory's dossier has no buttons, and still says so.
  it.each([
    ["casey@spotr.test", "Assigned to casey@spotr.test"],
    ["buyer@spotr.test", "Assigned to you"],
  ])("says so, whoever it is (%s)", async (assignedTo, text) => {
    render(<LeadModal lead={{ ...lead, assignedTo }} assessment={saved()} viewer={{ email: "buyer@spotr.test", role: "member" }} onClose={() => {}} />);
    expect(await screen.findByText(text)).toBeTruthy();
  });
});

describe("looking up similar cars in the dossier", () => {
  it("re-scores the car, and says the feed still goes by the asking price", async () => {
    const onLeadUpdated = vi.fn();
    render(<LeadModal lead={lead} assessment={saved()} buyBoxPersisted onClose={() => {}} onLeadUpdated={onLeadUpdated} />);
    expect(recommendation()).toBe("INVESTIGATE");
    await userEvent.click(await screen.findByRole("button", { name: "Find similar cars" }));
    expect((await screen.findByText(/^Re-scored with 18 similar cars/)).textContent).toBe(
      "Re-scored with 18 similar cars (it was INVESTIGATE). The results aren't saved, so your feed still goes by the asking price."
    );
    expect(recommendation()).toBe("PASS");
    // Marketcheck's terms don't allow keeping what it found.
    expect(onLeadUpdated).not.toHaveBeenCalled();
    expect(axios.post).not.toHaveBeenCalled();
  });

  it("keeps the new score when the page refreshes the car, and drops it for another one", async () => {
    const { rerender } = render(<LeadModal lead={lead} assessment={saved()} buyBoxPersisted onClose={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Find similar cars" }));
    await screen.findByText(/^Re-scored with/);
    rerender(<LeadModal lead={{ ...lead, watchedAt: new Date().toISOString() }} assessment={saved()} buyBoxPersisted onClose={() => {}} />);
    expect(recommendation()).toBe("PASS");
    rerender(<LeadModal lead={{ ...lead, id: "lead-2" }} assessment={saved()} buyBoxPersisted onClose={() => {}} />);
    expect(screen.queryByText(/^Re-scored with/)).toBeNull();
    expect(recommendation()).toBe(saved().recommendation);
  });

  it("says so when it had to use default settings", async () => {
    buyBox = () => Promise.reject(new Error("offline"));
    render(<LeadModal lead={lead} assessment={saved()} buyBoxPersisted onClose={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Find similar cars" }));
    expect(await screen.findByText("Couldn't load your buy box — assessed against default settings.")).toBeTruthy();
  });

  it("never says a sample car was re-scored", async () => {
    similar = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ data: { estimate: market, comparables, provider: "Sample data" } });
    render(<LeadModal lead={{ ...lead, vin: "SPOTR-DEMO-PORSCHE-911", market }} assessment={saved()} buyBoxPersisted onClose={() => {}} />);
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText(/^Simulated listings/)).toBeTruthy();
    expect(within(screen.getByRole("dialog")).queryByText(/^Re-scored with/)).toBeNull();
  });
});
