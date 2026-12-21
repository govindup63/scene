import {
	createCipheriv,
	createDecipheriv,
	hkdfSync,
	randomBytes,
} from "node:crypto";

// The stored form is base64url of iv (12 bytes), auth tag (16 bytes), then the ciphertext.

function keyFrom(secret: string): Buffer {
	return Buffer.from(hkdfSync("sha256", secret, "scene", "reader api key", 32));
}

export function encryptKey(secret: string, apiKey: string): string {
	const iv = randomBytes(12);
	const cipher = createCipheriv("aes-256-gcm", keyFrom(secret), iv);
	const encrypted = Buffer.concat([
		cipher.update(apiKey, "utf8"),
		cipher.final(),
	]);
	return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString(
		"base64url",
	);
}

export function decryptKey(secret: string, stored: string): string {
	const bytes = Buffer.from(stored, "base64url");
	const decipher = createDecipheriv(
		"aes-256-gcm",
		keyFrom(secret),
		bytes.subarray(0, 12),
	);
	decipher.setAuthTag(bytes.subarray(12, 28));
	return Buffer.concat([
		decipher.update(bytes.subarray(28)),
		decipher.final(),
	]).toString("utf8");
}
