import { describe, expect, it } from "vitest";
import {
	characterNameKey,
	createCharacterRequest,
	createInvitationRequest,
	createProjectRequest,
	errorResponse,
	updateSettingsRequest,
} from "../src/index";

describe("request schemas", () => {
	it("accepts a valid project and rejects bad ones", () => {
		expect(
			createProjectRequest.safeParse({ name: "Film", format: "film" }).success,
		).toBe(true);
		expect(
			createProjectRequest.safeParse({ name: "", format: "film" }).success,
		).toBe(false);
		expect(
			createProjectRequest.safeParse({ name: "x".repeat(201), format: "film" })
				.success,
		).toBe(false);
		expect(
			createProjectRequest.safeParse({ name: "Film", format: "comic" }).success,
		).toBe(false);
	});

	it("only lets invitations carry editor or viewer", () => {
		expect(createInvitationRequest.safeParse({ role: "editor" }).success).toBe(
			true,
		);
		expect(
			createInvitationRequest.safeParse({ role: "viewer", email: "a@b.co" })
				.success,
		).toBe(true);
		expect(createInvitationRequest.safeParse({ role: "owner" }).success).toBe(
			false,
		);
	});

	it("limits character names to 100 characters", () => {
		expect(
			createCharacterRequest.safeParse({ name: "Arjun", boardId: "b1" })
				.success,
		).toBe(true);
		expect(
			createCharacterRequest.safeParse({ name: "x".repeat(101), boardId: null })
				.success,
		).toBe(false);
	});

	it("validates settings", () => {
		expect(
			updateSettingsRequest.safeParse({ signupMode: "invite_only" }).success,
		).toBe(true);
		expect(updateSettingsRequest.safeParse({ signupMode: "x" }).success).toBe(
			false,
		);
		expect(updateSettingsRequest.safeParse({ maxUploadBytes: 0 }).success).toBe(
			false,
		);
	});

	it("describes the error shape", () => {
		expect(
			errorResponse.safeParse({
				error: { code: "not_found", message: "Not found" },
			}).success,
		).toBe(true);
	});
});

describe("characterNameKey", () => {
	it("upper-cases, trims, and collapses inner spaces", () => {
		expect(characterNameKey("  arjun   singh ")).toBe("ARJUN SINGH");
	});
});
