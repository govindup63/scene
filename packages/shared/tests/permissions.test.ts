import { describe, expect, it } from "vitest";
import { type Action, atLeast, can, ROLES, type Role } from "../src/index";

const table: Record<Action, Record<Role, boolean>> = {
	read: { viewer: true, editor: true, owner: true },
	export: { viewer: true, editor: true, owner: true },
	edit: { viewer: false, editor: true, owner: true },
	"rename-project": { viewer: false, editor: true, owner: true },
	"manage-members": { viewer: false, editor: false, owner: true },
	"download-archive": { viewer: false, editor: false, owner: true },
	"delete-project": { viewer: false, editor: false, owner: true },
};

describe("can", () => {
	for (const [action, byRole] of Object.entries(table)) {
		for (const role of ROLES) {
			it(`${role} ${byRole[role] ? "may" : "may not"} ${action}`, () => {
				expect(can(role, action as Action)).toBe(byRole[role]);
			});
		}
	}
});

describe("atLeast", () => {
	it("orders viewer < editor < owner", () => {
		expect(atLeast("owner", "editor")).toBe(true);
		expect(atLeast("editor", "editor")).toBe(true);
		expect(atLeast("viewer", "editor")).toBe(false);
		expect(atLeast("editor", "owner")).toBe(false);
		expect(atLeast("viewer", "viewer")).toBe(true);
	});
});
