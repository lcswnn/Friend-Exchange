import { describe, expect, it } from "vitest";
import { redirectFor, type Viewer } from "./routes";

const table: [Viewer, Record<string, string | null>][] = [
  ["signed-out", { "/": null, "/login": null, "/signup": null, "/verify": null, "/reset": null, "/welcome": "/login", "/home": "/login", "/feed": "/login", "/exchange": "/login", "/start": "/login", "/x/abc": null, "/profile": "/login", "/settings": "/login" }],
  ["needs-ticker", { "/": null, "/login": "/welcome", "/signup": "/welcome", "/verify": "/welcome", "/reset": "/welcome", "/welcome": null, "/home": "/welcome", "/feed": "/welcome", "/exchange": "/welcome", "/start": "/welcome", "/x/abc": null, "/profile": "/welcome", "/settings": "/welcome" }],
  ["ready", { "/": "/home", "/login": "/home", "/signup": "/home", "/verify": "/home", "/reset": "/home", "/welcome": "/home", "/home": null, "/feed": null, "/exchange": null, "/start": null, "/x/abc": null, "/profile": null, "/settings": null }],
];

describe.each(table)("%s", (viewer, rows) => {
  it.each(Object.entries(rows))("%s goes to %s", (path, to) => expect(redirectFor(path, viewer)).toBe(to));
  it("never loops", () => {
    for (const path of Object.keys(rows)) {
      const to = redirectFor(path, viewer);
      if (to) expect(redirectFor(to, viewer)).toBeNull();
    }
  });
});
