// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Sheet } from "@/components/ui/Sheet";
import { demoEmail } from "@/lib/demoTeam";
import { AssignButton } from "./AssignButton";

const person = (name: string, openCars = 0) => ({ id: `id-${name}`, email: `${name}@north.example`, role: "member" as const, openCars, you: false, locked: false, resetLink: null });
const [casey, morgan] = [person("casey", 1), person("morgan", 3)];
const member = { email: "sam@north.example", role: "member" };
const admin = { email: "sam@north.example", role: "admin" };
const refresh = vi.fn();
const onAssign = vi.fn();

/** With the buttons it sits between on a card. */
const row = (assignedTo: string | null, { viewer = member, people = [casey, morgan], busy = false } = {}) => (
  <div>
    <button type="button">Open dossier</button>
    <AssignButton assignedTo={assignedTo} viewer={viewer} teammates={{ people, refresh }} busy={busy} onAssign={onAssign} />
    <button type="button">Pass</button>
  </div>
);
const arrow = () => screen.getByRole("button", { name: "Assign to someone else" });
const picker = () => screen.queryByRole("dialog", { name: "Assign to" });
/** The names in the picker, as buttons. */
const names = () => within(picker()!).getAllByRole("listitem").map((item) => within(item).getByRole("button"));
const pick = (name: string) => userEvent.click(within(picker()!).getByRole("button", { name: new RegExp(`^${name}@`) }));

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("AssignButton", () => {
  it("claims a car in one click, and gives it to a teammate in two", async () => {
    const { rerender } = render(row(null));
    await userEvent.click(screen.getByRole("button", { name: "Assign to me" }));
    expect(onAssign).toHaveBeenLastCalledWith("assign");

    await userEvent.click(arrow());
    // How many cars each of them has may have changed since the page loaded.
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(names().map((name) => name.textContent)).toEqual(["Ccasey@north.example1 open car", "Mmorgan@north.example3 open cars"]);
    await pick("morgan");
    expect(onAssign).toHaveBeenLastCalledWith("assign", morgan.id);
    expect(picker()).toBeNull();

    // Said out loud once it's saved, and not before.
    expect(screen.getByRole("status").textContent).toBe("");
    rerender(row(morgan.email));
    expect(screen.getByRole("status").textContent).toBe("Assigned to morgan@north.example");
  });

  it("calls a demo's teammates by name, and says they aren't real", async () => {
    const alex = { ...casey, email: demoEmail("alex", "workspace1") };
    const { rerender } = render(row(null, { people: [alex] }));
    await userEvent.click(arrow());
    expect(names().map((name) => name.textContent)).toEqual(["AAlexMade up · 1 open car"]);
    // Nobody's there to hand it back.
    expect(screen.getByText(/In this demo, that means it stays with them\.$/)).toBeTruthy();
    await userEvent.click(names()[0]);
    rerender(row(alex.email, { people: [alex] }));
    expect(screen.getByRole("status").textContent).toBe("Assigned to Alex");
  });

  it("works from the keyboard", async () => {
    const user = userEvent.setup();
    render(row(member.email));
    arrow().focus();
    await user.keyboard("{Enter}");
    const [first, second] = names();
    await waitFor(() => expect(document.activeElement).toBe(first));
    for (const [key, name] of [["ArrowDown", second], ["ArrowDown", first], ["ArrowUp", second], ["Home", first], ["End", second]] as const) {
      await user.keyboard(`{${key}}`);
      expect(document.activeElement, key).toBe(name);
    }
    // Still works after a click on the edge, which takes the keyboard off the list.
    await user.click(screen.getByText("Assign to"));
    expect([first, second]).not.toContain(document.activeElement);
    await user.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(second);
    await user.keyboard("{Escape}");
    expect(picker()).toBeNull();
    expect(document.activeElement).toBe(arrow());
    expect(onAssign).not.toHaveBeenCalled();
  });

  it("tells a member they can't take it back, and moves the keyboard once the buttons are gone", async () => {
    const { rerender } = render(row(null));
    await userEvent.click(arrow());
    const note = screen.getByText("Once you pick someone, only they or an admin can reassign it.");
    expect(picker()!.getAttribute("aria-describedby")).toBe(note.id);
    // Before the names, so it can't scroll out of sight on a big team.
    expect(note.compareDocumentPosition(names()[0])).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await pick("casey");
    expect(document.activeElement).toBe(arrow());
    rerender(row(casey.email));
    expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["Open dossier", "Pass"]);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open dossier" }));
  });

  it("lets an admin move someone else's car, but not to the person who has it", async () => {
    render(row(casey.email, { viewer: admin }));
    expect(screen.getByRole("button", { name: "Take over" })).toBeTruthy();
    await userEvent.click(arrow());
    expect(names().map((name) => name.textContent)).toEqual(["Mmorgan@north.example3 open cars"]);
    expect(screen.queryByText(/only they or an admin/)).toBeNull();
  });

  it("keeps the keyboard's place on a team of two, where the arrow goes once the other one has it", async () => {
    const { rerender } = render(row(null, { viewer: admin, people: [casey] }));
    await userEvent.click(arrow());
    await pick("casey");
    rerender(row(casey.email, { viewer: admin, people: [casey] }));
    expect(screen.queryByRole("button", { name: "Assign to someone else" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Take over" }));
  });

  it("only offers what this person can do", () => {
    // A member can't touch a teammate's car.
    const { rerender } = render(row(casey.email));
    expect(screen.queryByRole("button", { name: /Assign|Take over/ })).toBeNull();
    // Someone who works alone can only claim it.
    rerender(row(null, { viewer: admin, people: [] }));
    expect(screen.getByRole("button", { name: "Assign to me" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Assign to someone else" })).toBeNull();
  });

  it("ignores clicks while the last change is saving, without losing the keyboard's place", async () => {
    const { rerender } = render(row(null));
    arrow().focus();
    rerender(row(null, { busy: true }));
    expect(document.activeElement).toBe(arrow());
    await userEvent.click(arrow());
    await userEvent.click(screen.getByRole("button", { name: "Assign to me" }));
    expect(picker()).toBeNull();
    expect(onAssign).not.toHaveBeenCalled();
  });

  it.each([
    ["a click outside", () => userEvent.click(document.querySelector('[aria-hidden="true"][style*="fixed"]')!)],
    ["the button for screen readers", () => userEvent.click(within(picker()!).getByRole("button", { name: "Close" }))],
    ["turning the phone", () => window.dispatchEvent(new Event("resize"))],
  ])("closes with %s, and lets the page scroll again", async (_name, close) => {
    render(row(null));
    await userEvent.click(arrow());
    expect(document.body.style.overflow).toBe("hidden");
    await close();
    await waitFor(() => expect(picker()).toBeNull());
    expect(document.body.style.overflow).toBe("");
    expect(onAssign).not.toHaveBeenCalled();
  });

  it("lets the next page scroll when Back takes the dossier away with this still open", async () => {
    const { unmount } = render(<Sheet onClose={() => {}} ariaLabel="Dossier" header="Car">{row(null)}</Sheet>);
    await userEvent.click(arrow());
    unmount();
    expect(document.body.style.overflow).toBe("");
  });

  it("opens over the button when there's no room under it, and stays on the screen", async () => {
    render(row(null));
    const at = (rect: Partial<DOMRect>) => vi.spyOn(arrow().parentElement!, "getBoundingClientRect").mockReturnValue(rect as DOMRect);
    const place = () => [picker()!.style.top, picker()!.style.bottom, picker()!.style.left];
    // jsdom's window is 1024 by 768.
    at({ left: 40, top: 100, bottom: 130 });
    await userEvent.click(arrow());
    expect(place()).toEqual(["136px", "", "40px"]);
    await userEvent.keyboard("{Escape}");
    at({ left: 900, top: 700, bottom: 730 });
    await userEvent.click(arrow());
    expect(place()).toEqual(["", "74px", "732px"]);
  });
});
