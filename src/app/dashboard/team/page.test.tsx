// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const session = vi.fn();
vi.mock("next-auth/react", () => ({ useSession: () => session() }));
vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), isAxiosError: (error: { response?: unknown }) => Boolean(error?.response) } }));

import axios from "axios";
import TeamPage from "./page";

const [get, post, patch, remove] = [axios.get, axios.post, axios.patch, axios.delete] as unknown as Mock[];
const person = (name: string, extra = {}) => ({ id: name, email: `${name}@north.example`, role: "member", openCars: 0, you: false, locked: false, ...extra });
const ada = person("ada", { role: "admin", you: true });
const cam = person("cam", { openCars: 4 });
const waiting = { id: "i1", email: "dee@north.example", role: "member", invitedBy: ada.email, expiresAt: new Date(Date.now() + 6 * 86_400_000).toISOString() };
const team = (overrides = {}) => ({ canManage: true, people: [ada, cam], invites: [], ...overrides });
const row = async (name: string) => within((await screen.findByText(name)).closest("li")!);

beforeEach(() => {
  vi.clearAllMocks();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  Element.prototype.scrollIntoView = vi.fn();
  session.mockReturnValue({ data: { user: { email: ada.email } } });
  get.mockResolvedValue({ data: team() });
  for (const call of [patch, remove]) call.mockResolvedValue({ data: { ok: true } });
  post.mockResolvedValue({ data: { email: "dee@north.example", token: "secret-token" } });
});
afterEach(cleanup);

describe("TeamPage", () => {
  it("makes a link, shows it once, and helps send it", async () => {
    const user = userEvent.setup();
    render(<TeamPage />);
    await user.type(await screen.findByLabelText("Work email"), "Dee@North.example");
    await user.click(screen.getByRole("radio", { name: "Admin" }));
    expect(screen.getByText(/Admins can also take over/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Create invite link" }));

    expect(post).toHaveBeenCalledWith("/api/team/invites", { email: "Dee@North.example", role: "admin" });
    const link = (await screen.findByRole("textbox", { name: "Invite link" })) as HTMLInputElement;
    expect(link.value).toBe(`${window.location.origin}/invite#secret-token`);
    const copy = screen.getByRole("button", { name: "Copy link" });
    expect(document.activeElement).toBe(copy);
    await user.click(copy);
    expect(await navigator.clipboard.readText()).toBe(link.value);
    expect(await screen.findByText("Link copied")).toBeTruthy();
    const mail = screen.getByRole("link", { name: "Email it" }).getAttribute("href")!;
    expect(mail.startsWith("mailto:dee@north.example?subject=")).toBe(true);
    expect(decodeURIComponent(mail)).toContain(link.value);

    await user.click(screen.getByRole("button", { name: "Done with this link" }));
    expect(screen.queryByRole("textbox", { name: "Invite link" })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Work email")));
  });

  it("says why an invite didn't work, and keeps what was typed", async () => {
    post.mockRejectedValue({ response: { data: { error: "cam@north.example is already on your team." } } });
    render(<TeamPage />);
    await userEvent.type(await screen.findByLabelText("Work email"), "cam@north.example{Enter}");
    expect((await screen.findByRole("alert")).textContent).toBe("cam@north.example is already on your team.");
    expect((screen.getByLabelText("Work email") as HTMLInputElement).value).toBe("cam@north.example");
  });

  it("changes a role, and keeps the keyboard on the same button", async () => {
    get.mockResolvedValueOnce({ data: team() }).mockResolvedValue({ data: team({ people: [ada, { ...cam, role: "admin" }] }) });
    render(<TeamPage />);
    const button = (await row(cam.email)).getByRole("button", { name: `Make admin: ${cam.email}` });
    await userEvent.click(button);
    expect(patch).toHaveBeenCalledWith("/api/team", { id: "cam", role: "admin" });
    expect((await screen.findByRole("button", { name: `Make member: ${cam.email}` }))).toBe(button);
    expect(document.activeElement).toBe(button);
    expect(screen.getByText("cam@north.example is now an admin.")).toBeTruthy();
  });

  it("asks before removing someone, and says what happens to their cars", async () => {
    get.mockResolvedValueOnce({ data: team() }).mockResolvedValue({ data: team({ people: [ada] }) });
    render(<TeamPage />);
    const theirs = await row(cam.email);
    await userEvent.click(theirs.getByRole("button", { name: `Remove: ${cam.email}` }));
    expect(theirs.getByText("Remove them and unassign 4 open cars?")).toBeTruthy();
    expect(document.activeElement?.textContent).toBe("Cancel");
    await userEvent.keyboard("{Escape}");
    expect(remove).not.toHaveBeenCalled();

    await userEvent.click(theirs.getByRole("button", { name: `Remove: ${cam.email}` }));
    await userEvent.click(theirs.getByRole("button", { name: "Remove" }));
    expect(remove).toHaveBeenCalledWith("/api/team", { params: { id: "cam" } });
    expect(await screen.findByRole("heading", { name: "1 person" })).toBeTruthy();
    expect(document.activeElement?.textContent).toBe("1 person");
  });

  it("can cancel an invite, or replace a lost link", async () => {
    get.mockResolvedValue({ data: team({ invites: [waiting] }) });
    render(<TeamPage />);
    const theirs = await row(waiting.email);
    expect(theirs.getByText("Member · link expires in 6 days")).toBeTruthy();
    await userEvent.click(theirs.getByRole("button", { name: `Cancel invite: ${waiting.email}` }));
    await userEvent.click(theirs.getByRole("button", { name: "Cancel invite" }));
    expect(remove).toHaveBeenCalledWith("/api/team/invites", { params: { id: "i1" } });

    await userEvent.click(theirs.getByRole("button", { name: `New link: ${waiting.email}` }));
    expect(post).toHaveBeenCalledWith("/api/team/invites", { email: waiting.email, role: "member" });
    expect(await screen.findByRole("textbox", { name: "Invite link" })).toBeTruthy();
  });

  it("offers nothing on your own account, or the one that runs Spotr", async () => {
    get.mockResolvedValue({ data: team({ people: [ada, person("owner", { role: "admin", locked: true })] }) });
    render(<TeamPage />);
    for (const name of [ada.email, "owner@north.example"]) expect((await row(name)).queryAllByRole("button")).toEqual([]);
  });

  it("shows members the team, and who to ask", async () => {
    get.mockResolvedValue({ data: team({ canManage: false, people: [person("ada", { role: "admin" }), { ...cam, you: true }] }) });
    render(<TeamPage />);
    expect((await row(cam.email)).getByText("You")).toBeTruthy();
    expect(screen.getByText(/Ask an admin to add someone/)).toBeTruthy();
    expect(screen.queryByLabelText("Work email")).toBeNull();
    expect(screen.queryAllByRole("button")).toEqual([]);
  });

  it("explains itself in the demo, which is only ever one person", async () => {
    session.mockReturnValue({ data: { user: { demo: true } } });
    get.mockResolvedValue({ data: team({ canManage: false, people: [person("visitor", { you: true })] }) });
    render(<TeamPage />);
    expect(screen.getByText("It's just you in the demo")).toBeTruthy();
    expect(screen.queryByText(/demo\.invalid|visitor@/)).toBeNull();
  });

  it("can retry when the team didn't load", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    get.mockRejectedValueOnce(new Error("offline"));
    render(<TeamPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText(cam.email)).toBeTruthy();
  });
});
