// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axios from "axios";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderAfterEarlyInput } from "@/test/earlyInput";
import { RequestAccessForm } from "./RequestAccessForm";

const SAM = { name: "Sam Ortiz", email: "sam@ortizmotors.example", dealership: "Ortiz Motors", role: "Buyer / acquisition manager", message: "Trucks, mostly." };
const send = () => userEvent.setup().click(screen.getByRole("button", { name: /request access/i }));

beforeEach(() => void vi.spyOn(axios, "post").mockResolvedValue({ data: { ok: true } }));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("sends what was filled in before the page was ready", async () => {
  renderAfterEarlyInput(<RequestAccessForm />, (page) => {
    for (const [id, value] of Object.entries(SAM)) page.querySelector<HTMLInputElement>(`#${id}`)!.value = value;
  });
  await send();
  expect(axios.post).toHaveBeenCalledWith("/api/access-requests", { ...SAM, website: "" });
  expect((await screen.findByRole("status")).textContent).toContain("Thanks, Sam. We'll be in touch at sam@ortizmotors.example soon.");
});

it("points out what's missing instead of sending it", async () => {
  render(<RequestAccessForm />);
  await send();
  expect(screen.getByText("Enter your name.")).toBeTruthy();
  expect(axios.post).not.toHaveBeenCalled();
});
