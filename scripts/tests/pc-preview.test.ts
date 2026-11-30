import assert from "node:assert/strict";
import { test } from "node:test";
import { allowedPreviewRequest, previewApiPath } from "../preview-local.js";

test("PC preview accepts only its exact loopback hosts and origins",()=>{
  assert.equal(allowedPreviewRequest("127.0.0.1:4173","http://127.0.0.1:4173"),true);
  assert.equal(allowedPreviewRequest("localhost:4173",undefined),true);
  assert.equal(allowedPreviewRequest("untrusted.example:4173",undefined),false);
  assert.equal(allowedPreviewRequest("127.0.0.1:4173","https://untrusted.example"),false);
  assert.equal(allowedPreviewRequest("127.0.0.1:4174",undefined),false);
});
test("PC preview forwards only known Alfred API paths to its fixed upstream",()=>{
  for(const path of ["/auth/guest","/auth/prepare","/auth/desktop-poll","/api/notes","/ready"])assert.equal(previewApiPath("/preview-api"+path),path);
  for(const path of ["/preview-api/https://untrusted.example","/preview-api//untrusted.example","/preview-api/admin","/auth/guest"])assert.equal(previewApiPath(path),null);
});
