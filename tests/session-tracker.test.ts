import { describe, it, expect, beforeEach, vi } from "vitest";

describe("session-tracker", () => {
  let createSession: typeof import("../src/session-tracker.js").createSession;
  let getSession: typeof import("../src/session-tracker.js").getSession;
  let deleteSession: typeof import("../src/session-tracker.js").deleteSession;
  let getChildSessions: typeof import("../src/session-tracker.js").getChildSessions;
  let updateSessionTitle: typeof import("../src/session-tracker.js").updateSessionTitle;

  beforeEach(async () => {
    vi.resetModules();
    const mod = await import("../src/session-tracker.js");
    createSession = mod.createSession;
    getSession = mod.getSession;
    deleteSession = mod.deleteSession;
    getChildSessions = mod.getChildSessions;
    updateSessionTitle = mod.updateSessionTitle;
  });

  describe("createSession", () => {
    it("creates a main session without parentID", () => {
      const session = createSession("s1", "My Session", "/path/file.md");
      expect(session.id).toBe("s1");
      expect(session.title).toBe("My Session");
      expect(session.filePath).toBe("/path/file.md");
      expect(session.parentID).toBeUndefined();
      expect(session.childSessionIDs).toEqual([]);
      expect(getSession("s1")).toBe(session);
    });

    it("creates a child session with parentID", () => {
      createSession("parent1", "Parent", "/path/parent.md");
      const child = createSession("child1", "Subagent", "/path/child.md", "parent1");
      expect(child.id).toBe("child1");
      expect(child.parentID).toBe("parent1");
      const parent = getSession("parent1");
      expect(parent?.childSessionIDs).toEqual(["child1"]);
    });

    it("resolves pending children when parent is created after child", () => {
      createSession("child2", "Subagent", "/path/child.md", "parent2");
      expect(getSession("parent2")).toBeUndefined();
      const parent = createSession("parent2", "Parent", "/path/parent.md");
      expect(parent.childSessionIDs).toEqual(["child2"]);
    });
  });

  describe("getSession", () => {
    it("returns session for known id", () => {
      createSession("s2", "Test", "/path.md");
      expect(getSession("s2")).toBeDefined();
      expect(getSession("s2")!.title).toBe("Test");
    });

    it("returns undefined for unknown id", () => {
      expect(getSession("nonexistent")).toBeUndefined();
    });
  });

  describe("deleteSession", () => {
    it("removes session", () => {
      createSession("s3", "To Delete", "/path.md");
      expect(getSession("s3")).toBeDefined();
      deleteSession("s3");
      expect(getSession("s3")).toBeUndefined();
    });
  });

  describe("getChildSessions", () => {
    it("returns child sessions for known parent", () => {
      createSession("p1", "Parent", "/p.md");
      createSession("c1", "Child1", "/c1.md", "p1");
      createSession("c2", "Child2", "/c2.md", "p1");
      const children = getChildSessions("p1");
      expect(children.length).toBe(2);
      expect(children.map((c) => c.id)).toEqual(["c1", "c2"]);
    });

    it("returns empty array for unknown parent", () => {
      expect(getChildSessions("unknown")).toEqual([]);
    });
  });

  describe("updateSessionTitle", () => {
    it("updates session title", () => {
      createSession("s4", "Old Title", "/path.md");
      updateSessionTitle("s4", "New Title");
      expect(getSession("s4")!.title).toBe("New Title");
    });
  });
});
