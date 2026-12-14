import { test } from "node:test";
import assert from "node:assert/strict";
import { previewFromDraft, readBlock } from "../public/blocks.js";

const page = "<!doctype html>\n<html><body>Γεια</body></html>";

test("HTML preview recognizes pages across common model formats and interrupted fences", () => {
  for (const [open, close] of [["```html", "```"], ["```HTML title=index.html", "```"],
    ["~~~html", "~~~"], ["```", "```"], ["```html", ""], ["```index.html", "```"]]) {
    const raw = ["Κείμενο", open, page, close].join("\r\n");
    assert.equal(previewFromDraft(raw), page);
  }
  assert.equal(previewFromDraft("Δες τη σελίδα\n" + page + "\nΕπεξήγηση"), page);
  assert.equal(previewFromDraft("<button>OK</button>"), "<button>OK</button>");
});

test("code ending and surrounding text stay separate", () => {
  const block = readBlock(["````html", "<pre>", "```", "</pre>", "````", "after"], 0);
  assert.equal(block.code, "<pre>\n```\n</pre>");
  assert.equal(block.end, 5);
  assert.equal(previewFromDraft("```js\nconst demo = '<p>text</p>';\n```"), "");
  assert.equal(previewFromDraft("Γράψε μου HTML με ένα <button>."), "");
});
