import { expect, it } from "vitest";
import { describeTeamEvent, type TeamEventType } from "./teamHistory";

const [ada, cam] = ["ada@north.example", "cam@north.example"];
const say = (type: TeamEventType, reader: string, role: "admin" | "member" = "member") => describeTeamEvent({ type, actor: ada, person: cam, role }, reader);

it("tells each reader what happened, from their side", () => {
  const types: TeamEventType[] = ["joined", "role_changed", "password_reset", "removed"];
  expect(types.map((type) => say(type, "ben@north.example"))).toEqual([
    "cam@north.example joined as a member, invited by ada@north.example",
    "ada@north.example made cam@north.example a member",
    "cam@north.example's password was reset with a link from ada@north.example",
    "ada@north.example removed cam@north.example",
  ]);
  expect(types.map((type) => say(type, ada, "admin"))).toEqual([
    "cam@north.example joined as an admin, invited by you",
    "You made cam@north.example an admin",
    "cam@north.example's password was reset with a link from you",
    "You removed cam@north.example",
  ]);
  expect([say("joined", cam), say("role_changed", cam, "admin"), say("password_reset", cam)]).toEqual([
    "You joined as a member, invited by ada@north.example",
    "ada@north.example made you an admin",
    "Your password was reset with a link from ada@north.example",
  ]);
});
