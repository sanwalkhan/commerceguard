import { describe, expect, it } from "vitest";
import { accessMode, createSession, SESSION_MAX_AGE, verifySession } from "@/lib/session";

const SECRET = "s".repeat(32);
const PASSWORD = "correct horse";
const ID = "ab".repeat(32);

describe("session", () => {
  it("accepts its own token and nothing altered", async () => {
    const token = await createSession(SECRET, PASSWORD, ID);
    expect(await verifySession(token, SECRET, PASSWORD)).toBe(ID);
    const [v, exp, id, sig] = token.split(".");
    for (const bad of [undefined, "", "v1", `${v}.${Number(exp) + 1}.${id}.${sig}`, `${v}.${exp}.${"cd".repeat(32)}.${sig}`, `${token}x`, `${token}.x`]) expect(await verifySession(bad, SECRET, PASSWORD)).toBeNull();
  });
  it("expires, and ends when the password or secret changes", async () => {
    const token = await createSession(SECRET, PASSWORD, ID);
    expect(await verifySession(token, SECRET, PASSWORD, Date.now() + (SESSION_MAX_AGE + 1) * 1000)).toBeNull();
    expect(await verifySession(token, SECRET, "another password")).toBeNull();
    expect(await verifySession(token, "t".repeat(32), PASSWORD)).toBeNull();
  });
  it("runs open in production only when public access is switched on", () => {
    const locked = { NODE_ENV: "production", APP_PASSWORD: PASSWORD, SESSION_SECRET: SECRET };
    expect(accessMode({ ...locked, PUBLIC_ACCESS: "on" })).toBe("open");
    expect(accessMode({ ...locked, PUBLIC_ACCESS: " On " })).toBe("open");
    for (const off of ["", "off", "false", "true", "1"]) expect(accessMode({ ...locked, PUBLIC_ACCESS: off })).toBe("password");
    expect(accessMode({ NODE_ENV: "production", PUBLIC_ACCESS: "off" })).toBe("unconfigured");
  });
  it("never runs open in production by default", () => {
    expect(accessMode({ NODE_ENV: "development" })).toBe("open");
    expect(accessMode({ NODE_ENV: "production" })).toBe("unconfigured");
    expect(accessMode({ NODE_ENV: "development", APP_PASSWORD: PASSWORD })).toBe("unconfigured");
    expect(accessMode({ NODE_ENV: "production", APP_PASSWORD: PASSWORD, SESSION_SECRET: SECRET })).toBe("password");
  });
});
