import assert from "node:assert/strict";
import { test } from "node:test";
import {
  memberUrl,
  publicShareUrl,
  webListingUrl,
} from "../src/contact-handoff";

const id = "00000000-0000-4000-8000-000000000151";
void test("contact handoff uses only the configured web origin and validated listing identity", () => {
  assert.equal(
    webListingUrl("https://pachi-web.example.test", id),
    `https://pachi-web.example.test/listings/${id}`,
  );
  assert.equal(
    webListingUrl("http://localhost:3000/", id),
    `http://localhost:3000/listings/${id}`,
  );
  assert.equal(
    webListingUrl("http://127.0.0.1:3000", id),
    `http://127.0.0.1:3000/listings/${id}`,
  );
  assert.equal(
    webListingUrl("http://[::1]:3000", id),
    `http://[::1]:3000/listings/${id}`,
  );
  for (const origin of [
    undefined,
    "",
    "//example.test",
    "javascript:alert(1)",
    "file:///tmp/pachi",
    "http://example.test",
    "http://localhost.example.test",
    "https://user:secret@example.test",
    "https://example.test/path",
    "https://example.test/?returnTo=https://elsewhere.test",
    "https://example.test/#contact",
    " https://example.test",
    "https://example.test\n",
    "https://example.test\\@elsewhere.test",
  ]) {
    assert.equal(memberUrl(origin, "saved"), null);
    assert.equal(
      webListingUrl(origin, id),
      null,
      `Reject untrusted origin shape: ${origin}`,
    );
  }
  for (const invalid of [
    "",
    "../account",
    `${id}?token=private`,
    `${id}/../../account`,
    "https://elsewhere.test",
  ]) {
    assert.equal(
      webListingUrl("https://pachi-web.example.test", invalid),
      null,
    );
  }
});

void test("member destinations only use the configured site and never submit a save", () => {
  const origin = "https://pachi-web.example.test";
  assert.equal(memberUrl(origin, "messages"), origin + "/conversations");
  assert.equal(memberUrl(origin, "profile"), origin + "/account");
  assert.equal(memberUrl(origin, "saved"), origin + "/saved");
  assert.equal(
    memberUrl(origin, "saved", id),
    origin + "/listings/" + id + "#saved-control",
  );
  for (const bad of ["", "../account", [id], id + "?next=other"])
    assert.equal(memberUrl(origin, "saved", bad), null);
  assert.equal(memberUrl(origin, "messages", id), null);
});

void test("share requires a matching canonical HTTPS release origin and only a public listing ID", () => {
  const site = "https://public.marketplace.cm";
  assert.equal(publicShareUrl(site, site, id, false), site + "/listings/" + id);
  assert.equal(publicShareUrl(site, site, id, true), null);
  assert.equal(publicShareUrl(site, undefined, id, false), null);
  assert.equal(publicShareUrl(site, "https://other.cm", id, false), null);
  assert.equal(
    publicShareUrl(site, site, id + "?returnTo=/member", false),
    null,
  );
  for (const origin of [
    "http://public.marketplace.cm",
    "https://127.0.0.1",
    "https://10.0.0.3",
    "https://[::1]",
    "https://localhost",
    "https://pachi-web.example.test",
    "https://staging.marketplace.cm",
    "https://site.local",
    "https://user@marketplace.cm",
    "https://site.cm/path",
    "https://site.cm#private",
    "https://site.cm:8080",
  ]) {
    assert.equal(publicShareUrl(origin, origin, id, false), null);
  }
});
