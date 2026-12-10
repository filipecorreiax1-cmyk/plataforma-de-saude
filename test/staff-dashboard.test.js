const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "public/staff.html"), "utf8");
const js = fs.readFileSync(path.join(root, "public/staff.js"), "utf8");
const css = fs.readFileSync(path.join(root, "public/staff-dashboard.css"), "utf8");
const publicHtml = fs.readFileSync(path.join(root, "public/index.html"), "utf8");
const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map((match) => match[1]);

test("staff panel keeps unique DOM IDs", () => {
  assert.equal(new Set(ids).size, ids.length, "staff.html must not contain duplicate IDs");
});

test("role-specific sidebar links point to existing staff sections", () => {
  const targets = [...js.matchAll(/href:"(#[^"]+)"/g)].map((match) => match[1].slice(1));
  assert.ok(targets.length >= 8, "expected navigation destinations for staff roles");
  for (const target of targets) {
    assert.ok(ids.includes(target), "missing staff navigation target #" + target);
  }
});

test("staff dashboard stylesheet is isolated from the citizen portal", () => {
  assert.match(html, /href="staff-dashboard\.css"/);
  assert.doesNotMatch(publicHtml, /staff-dashboard\.css/);
  assert.match(css, /\.staff-portal/);
  assert.match(css, /body\.staff-portal\.staff-menu-open/);
});

test("unit assignment forms use separate select IDs and matching handlers", () => {
  assert.equal((html.match(/id="assignment-staff-unit"/g) || []).length, 1);
  assert.equal((html.match(/id="assignment-doctor-unit"/g) || []).length, 1);
  assert.equal((js.match(/#assignment-staff-unit/g) || []).length, 3);
  assert.equal((js.match(/#assignment-doctor-unit/g) || []).length, 2);
  assert.doesNotMatch(js, /#assignment-unit/);
});

test("nurse vaccination view is moved out of the hidden admin container", () => {
  const nurseStart = js.indexOf('if(currentUser.role==="NURSE"){');
  const nurseEnd = js.indexOf(String.fromCharCode(10) + 'if(["RECEPTIONIST"', nurseStart);
  assert.ok(nurseStart >= 0 && nurseEnd > nurseStart, "nurse initialization block must be present");
  const nurseBranch = js.slice(nurseStart, nurseEnd);
  assert.ok(nurseBranch.includes('$("#nurse-area").append(vaccineView)'));
  assert.ok(!nurseBranch.includes('$("#admin-area").hidden=false'));
});
