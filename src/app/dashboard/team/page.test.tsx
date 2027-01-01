// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const session = vi.fn();
vi.mock("next-auth/react", () => ({ useSession: () => session() }));
vi.mock("axios", () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), isAxiosError: (error: { response?: unknown }) => Boolean(error?.response) } }));

import axios from "axios";
import { demoEmail } from "@/lib/demoTeam";
import TeamPage from "./page";

const [get, post, patch, remove] = [axios.get, axios.post, axios.patch, axios.delete] as unknown as Mock[];
const person = (name: string, extra = {}) => ({ id: name, email: `${name}@north.example`, role: "member", openCars: 0, you: false, locked: false, resetLink: null, ...extra });
const ada = person("ada", { role: "admin", you: true });
const cam = person("cam", { openCars: 4 });
const waiting = { id: "i1", email: "dee@north.example", role: "member", invitedBy: ada.email, expiresAt: new Date(Date.now() + 6 * 86_400_000).toISOString() };
const team = (overrides = {}) => ({ canManage: true, people: [ada, cam], invites: [], history: { entries: [], more: false }, ...overrides });
const row = async (name: string) => within((await screen.findByText(name)).closest("li")!);

beforeEach(() => {
  vi.clearAllMocks();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  Element.prototype.scrollIntoView = vi.fn();
  session.mockReturnValue({ data: { user: { email: ada.email } } });
  get.mockResolvedValue({ data: team() });
  for (const call of [patch, remove]) call.mockResolvedValue({ data: { ok: true } });
  post.mockResolvedValue({ data: { email: "dee@north.example", token: "secret-token", replaced: false } });
});
afterEach(cleanup);

describe("TeamPage", () => {
  it("makes a link, shows it once, and helps send it", async () => {
    const user = userEvent.setup();
    render(<TeamPage />);
    await user.type(await screen.findByLabelText("Work email"), "Dee@North.example");
    await user.click(screen.getByRole("radio", { name: "Admin" }));
    expect(screen.getByText(/Admins can also reassign/)).toBeTruthy();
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
    const input = screen.getByLabelText("Work email") as HTMLInputElement;
    expect([input.value, document.activeElement]).toEqual(["cam@north.example", input]);
    // The warning goes away once they start fixing it.
    await userEvent.type(input, "x");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("asks before making someone an admin, then keeps the keyboard on that button", async () => {
    get.mockResolvedValueOnce({ data: team() }).mockResolvedValue({ data: team({ people: [ada, { ...cam, role: "admin" }] }) });
    render(<TeamPage />);
    const theirs = await row(cam.email);
    await userEvent.click(theirs.getByRole("button", { name: `Make admin: ${cam.email}` }));
    expect(theirs.getByText("They could remove people too, including you.")).toBeTruthy();
    expect(patch).not.toHaveBeenCalled();
    await userEvent.click(theirs.getByRole("button", { name: "Make admin" }));
    expect(patch).toHaveBeenCalledWith("/api/team", { id: "cam", role: "admin" });
    const button = await screen.findByRole("button", { name: `Make member: ${cam.email}` });
    await waitFor(() => expect(document.activeElement).toBe(button));
    expect(screen.getByText("cam@north.example is now an admin.")).toBeTruthy();
  });

  it("doesn't warn whoever runs Spotr that they could be removed, since they can't", async () => {
    get.mockResolvedValue({ data: team({ people: [{ ...ada, locked: true }, cam] }) });
    render(<TeamPage />);
    const theirs = await row(cam.email);
    await userEvent.click(theirs.getByRole("button", { name: `Make admin: ${cam.email}` }));
    expect(theirs.getByText("They could invite and remove people too.")).toBeTruthy();
  });

  it("only asks about making someone a member when that cancels links they made", async () => {
    const ben = person("ben", { role: "admin" });
    get.mockResolvedValue({ data: team({ people: [ada, ben] }) });
    const { unmount } = render(<TeamPage />);
    await userEvent.click((await row(ben.email)).getByRole("button", { name: `Make member: ${ben.email}` }));
    expect(patch).toHaveBeenCalledWith("/api/team", { id: "ben", role: "member" });
    unmount();

    patch.mockClear();
    const intoCam = { ...cam, resetLink: { madeBy: ben.email, expiresAt: waiting.expiresAt } };
    get.mockResolvedValue({ data: team({ people: [ada, ben, intoCam], invites: [{ ...waiting, invitedBy: ben.email }] }) });
    render(<TeamPage />);
    const theirs = await row(ben.email);
    await userEvent.click(theirs.getByRole("button", { name: `Make member: ${ben.email}` }));
    expect(theirs.getByText("This will also cancel the 2 links they made.")).toBeTruthy();
    await userEvent.click(theirs.getByRole("button", { name: "Never mind" }));
    await userEvent.click(theirs.getByRole("button", { name: `Remove: ${ben.email}` }));
    expect(theirs.getByText("This will sign them out, unassign their cars and cancel the 2 links they made.")).toBeTruthy();
    expect(patch).not.toHaveBeenCalled();
  });

  it("asks before removing someone, and says what happens to their cars", async () => {
    get.mockResolvedValueOnce({ data: team() }).mockResolvedValue({ data: team({ people: [ada] }) });
    render(<TeamPage />);
    const theirs = await row(cam.email);
    await userEvent.click(theirs.getByRole("button", { name: `Remove: ${cam.email}` }));
    expect(theirs.getByText("This will sign them out and unassign their cars (4 open).")).toBeTruthy();
    expect(document.activeElement?.textContent).toBe("Never mind");
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toBe(theirs.getByRole("button", { name: `Remove: ${cam.email}` })));
    expect(remove).not.toHaveBeenCalled();

    await userEvent.click(theirs.getByRole("button", { name: `Remove: ${cam.email}` }));
    await userEvent.click(theirs.getByRole("button", { name: "Remove" }));
    expect(remove).toHaveBeenCalledWith("/api/team", { params: { id: "cam" } });
    expect(await screen.findByText("cam@north.example is off the team. 4 open cars now need someone.")).toBeTruthy();
    expect(document.activeElement?.textContent).toBe("1 person");
  });

  it("keeps a problem on the row it's about, and lets them try again", async () => {
    remove.mockRejectedValue({ response: { status: 500, data: { error: "Something went wrong on our side. Please try again." } } });
    render(<TeamPage />);
    const theirs = await row(cam.email);
    await userEvent.click(theirs.getByRole("button", { name: `Remove: ${cam.email}` }));
    await userEvent.click(theirs.getByRole("button", { name: "Remove" }));
    expect((await theirs.findByRole("alert")).textContent).toBe("Something went wrong on our side. Please try again.");
    await waitFor(() => expect(document.activeElement).toBe(theirs.getByRole("button", { name: `Remove: ${cam.email}` })));
  });

  it("catches up when another admin already did it", async () => {
    remove.mockRejectedValue({ response: { status: 404, data: { error: "They're not on your team anymore." } } });
    get.mockResolvedValueOnce({ data: team() }).mockResolvedValue({ data: team({ people: [ada] }) });
    render(<TeamPage />);
    const theirs = await row(cam.email);
    await userEvent.click(theirs.getByRole("button", { name: `Remove: ${cam.email}` }));
    await userEvent.click(theirs.getByRole("button", { name: "Remove" }));
    expect(await screen.findByText("They're not on your team anymore.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "1 person" })).toBeTruthy();
  });

  it("makes a link to reset someone's password, and says what it does", async () => {
    const user = userEvent.setup();
    const pending = { ...cam, resetLink: { madeBy: ada.email, expiresAt: new Date(Date.now() + 23.6 * 3_600_000).toISOString() } };
    get.mockResolvedValueOnce({ data: team() }).mockResolvedValue({ data: team({ people: [ada, pending] }) });
    post.mockResolvedValue({ data: { email: cam.email, token: "reset-token", replaced: false } });
    render(<TeamPage />);
    const theirs = await row(cam.email);
    await user.click(theirs.getByRole("button", { name: `Reset password: ${cam.email}` }));
    expect(post).toHaveBeenCalledWith("/api/team/resets", { id: "cam" });
    const link = (await screen.findByRole("textbox", { name: "Password reset link" })) as HTMLInputElement;
    expect(link.value).toBe(`${window.location.origin}/reset#reset-token`);
    expect(screen.getByText(/Their old one works until then\..*whoever uses it gets into their account/)).toBeTruthy();
    expect(decodeURIComponent(screen.getByRole("link", { name: "Email it" }).getAttribute("href")!)).toContain("set a new Spotr password");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Copy link" }));
    expect(await theirs.findByText("Reset link from you, expires in 24 hours")).toBeTruthy();

    // Closing the card goes back to the row it came from, and a lost link is one step to replace.
    await user.click(screen.getByRole("button", { name: "Done with this link" }));
    await waitFor(() => expect(document.activeElement).toBe(theirs.getByRole("button", { name: `Cancel reset: ${cam.email}` })));
    await user.click(theirs.getByRole("button", { name: `New link: ${cam.email}` }));
    await user.click(theirs.getByRole("button", { name: "Make new link" }));
    expect(post).toHaveBeenLastCalledWith("/api/team/resets", { id: "cam" });
    await screen.findByRole("textbox", { name: "Password reset link" });

    // Cancelling it takes it off the screen, so nobody sends a dead link.
    await user.click(theirs.getByRole("button", { name: `Cancel reset: ${cam.email}` }));
    await user.click(theirs.getByRole("button", { name: "Cancel reset" }));
    expect(remove).toHaveBeenCalledWith("/api/team/resets", { params: { id: "cam" } });
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Password reset link" })).toBeNull());
  });

  it("shows admins the team's history, and goes back as far as they like", async () => {
    const entry = (index: number) => ({ id: `e${index}`, type: "role_changed", actor: ada.email, person: `p${index}@north.example`, role: "admin", at: "2026-12-30T15:00:00.000Z" });
    const pages: Record<string, unknown> = { e1: { entries: [entry(2), entry(3)], more: true }, e3: { entries: [entry(4)], more: false } };
    let failing = true;
    get.mockImplementation((url: string, config?: { params: { before: string } }) => {
      if (url === "/api/team") return Promise.resolve({ data: team({ history: { entries: [entry(0), entry(1)], more: true } }) });
      return failing ? Promise.reject(new Error("offline")) : Promise.resolve({ data: pages[config!.params.before] });
    });
    render(<TeamPage />);
    const history = within(await screen.findByRole("region", { name: "Recent changes" }));
    expect(history.getByText("You made p0@north.example an admin")).toBeTruthy();
    await userEvent.click(history.getByRole("button", { name: "Show older" }));
    expect((await history.findByRole("alert")).textContent).toMatch(/Couldn't load more/);
    failing = false;
    await userEvent.click(history.getByRole("button", { name: "Show older" }));
    expect(await history.findByText("You made p3@north.example an admin")).toBeTruthy();
    await userEvent.click(history.getByRole("button", { name: "Show older" }));
    expect(await history.findByText("You made p4@north.example an admin")).toBeTruthy();
    expect(history.getAllByRole("listitem")).toHaveLength(5);
    expect(history.queryByRole("button", { name: "Show older" })).toBeNull();
  });

  it("tells someone who reset their password, so nobody can do it quietly", async () => {
    const history = { more: false, entries: [{ id: "e1", type: "password_reset", actor: "ben@north.example", person: cam.email, role: "member", at: "2026-12-30T15:00:00.000Z" }] };
    get.mockResolvedValue({ data: team({ canManage: false, people: [person("ada", { role: "admin" }), { ...cam, you: true }], history }) });
    render(<TeamPage />);
    const mine = within(await screen.findByRole("region", { name: "Changes to your account" }));
    expect(mine.getByText("Your password was reset with a link from ben@north.example")).toBeTruthy();
  });

  it("catches up when they're gone before a reset link is made", async () => {
    post.mockRejectedValue({ response: { status: 404, data: { error: "They're not on your team anymore." } } });
    get.mockResolvedValueOnce({ data: team() }).mockResolvedValue({ data: team({ people: [ada] }) });
    render(<TeamPage />);
    await userEvent.click((await row(cam.email)).getByRole("button", { name: `Reset password: ${cam.email}` }));
    expect(await screen.findByText("They're not on your team anymore.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "1 person" })).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Password reset link" })).toBeNull();
  });

  it("replaces a lost link, and takes it off the screen when the invite is cancelled", async () => {
    get.mockResolvedValue({ data: team({ invites: [waiting] }) });
    post.mockResolvedValue({ data: { email: waiting.email, token: "secret-token", replaced: true } });
    render(<TeamPage />);
    const theirs = await row(waiting.email);
    expect(theirs.getByText("Member · link expires in 6 days")).toBeTruthy();
    await userEvent.click(theirs.getByRole("button", { name: `New link: ${waiting.email}` }));
    expect(theirs.getByText("The link they have will stop working.")).toBeTruthy();
    await userEvent.click(theirs.getByRole("button", { name: "Make new link" }));
    expect(post).toHaveBeenCalledWith("/api/team/invites", { email: waiting.email, role: "member" });
    expect(await screen.findByText(/The one made before doesn't work anymore/)).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Copy link" }));

    await userEvent.click(theirs.getByRole("button", { name: `Cancel invite: ${waiting.email}` }));
    await userEvent.click(theirs.getByRole("button", { name: "Cancel invite" }));
    expect(remove).toHaveBeenCalledWith("/api/team/invites", { params: { id: "i1" } });
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Invite link" })).toBeNull());
  });

  it("says how to copy a link the browser won't", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
    render(<TeamPage />);
    await user.type(await screen.findByLabelText("Work email"), "dee@north.example{Enter}");
    await user.click(await screen.findByRole("button", { name: "Copy link" }));
    expect(await screen.findByText(/The link is selected, so copy it from there/)).toBeTruthy();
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

  it("shows a demo's made-up team by name, and says so", async () => {
    session.mockReturnValue({ data: { user: { demo: true } } });
    const people = [person("alex", { role: "admin", email: demoEmail("alex", "workspace1") }), person("visitor", { you: true, email: demoEmail("visitor", "workspace1") })];
    get.mockResolvedValue({ data: team({ canManage: false, people }) });
    render(<TeamPage />);
    const rows = within(await screen.findByRole("region", { name: "2 people" })).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([expect.stringMatching(/^AAlexMade up/), expect.stringMatching(/^DDemo visitorYou/)]);
    expect(screen.getByText(/In a real workspace, an admin invites people/)).toBeTruthy();
    expect(screen.queryByText(/demo\.invalid/)).toBeNull();
  });

  it("can retry when the team didn't load", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    get.mockRejectedValueOnce(new Error("offline"));
    render(<TeamPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText(cam.email)).toBeTruthy();
  });
});
