import { test } from "node:test";
import assert from "node:assert/strict";
import { extractEmailConfirmationTokenHash } from "../classroom/assets/js/core/email-confirmation-token.mjs";

const invitationToken = "a".repeat(64);
const confirmationHash = "b".repeat(64);

test("reads a normal Supabase token_hash query parameter", () => {
  assert.equal(
    extractEmailConfirmationTokenHash(`?token_hash=${confirmationHash}&type=email`),
    confirmationHash
  );
});

test("reads token_hash appended with a second question mark after invitation token", () => {
  assert.equal(
    extractEmailConfirmationTokenHash(
      `?invite_token=${invitationToken}?token_hash=${confirmationHash}&type=email`
    ),
    confirmationHash
  );
});

test("reads token_hash appended after other redirect query parameters", () => {
  assert.equal(
    extractEmailConfirmationTokenHash(
      `?invite_token=${invitationToken}&type=email?token_hash=${confirmationHash}&type=email`
    ),
    confirmationHash
  );
});

test("returns an empty value when no valid confirmation hash exists", () => {
  assert.equal(extractEmailConfirmationTokenHash(`?invite_token=${invitationToken}`), "");
  assert.equal(extractEmailConfirmationTokenHash("?token_hash=not-a-hash&type=email"), "");
  assert.equal(extractEmailConfirmationTokenHash(""), "");
});
