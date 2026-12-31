// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderAfterEarlyInput } from "@/test/earlyInput";
import { FeedPreview } from "./FeedPreview";

const rows = () => within(screen.getByRole("list", { name: /best score first/i })).getAllByRole("button");
const row = (name: RegExp) => screen.getByRole("button", { name });
const moveSlider = (label: string, value: number) => fireEvent.change(screen.getByLabelText(label), { target: { value: String(value) } });

describe("FeedPreview", () => {
  beforeEach(() => render(<FeedPreview />));
  afterEach(cleanup);

  it("labels the cars as sample data and the values as estimates", () => {
    expect(screen.getByText("Sample data")).toBeTruthy();
    expect(screen.getByText(/Spotr estimates, not appraisals/)).toBeTruthy();
  });

  it("starts on the highest-scoring car", () => {
    expect(rows()).toHaveLength(5);
    expect(rows()[0].textContent).toContain("Porsche 911");
    expect(rows()[0].getAttribute("aria-current")).toBe("true");
  });

  it("changes recommendations as the gross target moves", () => {
    expect(row(/McLaren 720S/).textContent).toContain("INVESTIGATE");
    moveSlider("Target gross", 2000);
    expect(row(/McLaren 720S/).textContent).toContain("BUY");
    moveSlider("Target gross", 12000);
    expect(row(/2013 Ferrari/).textContent).toContain("INVESTIGATE");
  });

  it("turns a make's cars into a pass once it's set to Avoid", () => {
    fireEvent.click(row(/^Ferrari: Opportunistic/));
    expect(row(/^Ferrari: Avoid/)).toBeTruthy();
    expect(row(/2013 Ferrari/).textContent).toContain("PASS");
    expect(rows()[1].textContent).not.toContain("Ferrari");
  });

  it("keeps showing the car the visitor picked while the ranking changes", () => {
    fireEvent.click(row(/Toyota Tacoma/));
    moveSlider("Target gross", 12000);
    expect(row(/Toyota Tacoma/).getAttribute("aria-current")).toBe("true");
  });

  it("offers a reset only after something changed, and restores everything", () => {
    const before = rows().map((item) => item.textContent);
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
    moveSlider("Max mileage", 10000);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(rows().map((item) => item.textContent)).toEqual(before);
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
  });

  it("moves focus to the controls on reset instead of dropping it", () => {
    moveSlider("Max mileage", 10000);
    const reset = screen.getByRole("button", { name: "Reset" });
    reset.focus();
    fireEvent.click(reset);
    expect(document.activeElement).toBe(screen.getByLabelText("Target gross"));
  });

  it("stops offering a reset once the settings are back where they started", () => {
    for (let clicks = 0; clicks < 3; clicks++) fireEvent.click(row(/^Porsche: /));
    expect(row(/^Porsche: Core/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reset" })).toBeNull();
  });

  it("reads each score out as a score", () => {
    expect(row(/2013 Ferrari/).textContent).toContain("Score 86");
  });
});

it("FeedPreview keeps up with sliders moved before the page was ready", () => {
  renderAfterEarlyInput(<FeedPreview />, (page) => {
    const [gross, miles] = page.querySelectorAll("input");
    gross.value = "2000";
    miles.value = "60000";
  });
  expect(screen.getByLabelText("Target gross").getAttribute("aria-valuetext")).toBe("$2,000");
  expect(screen.getByLabelText("Max mileage").getAttribute("aria-valuetext")).toBe("60,000 mi");
  expect(row(/McLaren 720S/).textContent).toContain("BUY");
  expect(screen.getByRole("button", { name: "Reset" })).toBeTruthy();
  cleanup();
});
