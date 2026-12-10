const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const html = fs.readFileSync(path.join(root, "public/staff.html"), "utf8");
const js = fs.readFileSync(path.join(root, "public/staff.js"), "utf8");
const css = fs.readFileSync(path.join(root, "public/staff-dashboard.css"), "utf8");
const publicHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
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

test("admin overview uses real loaded collections and existing sections", () => {
  for (const id of ["admin-metric-staff", "admin-metric-units", "admin-metric-doctors", "admin-metric-appointments"]) {
    assert.ok(ids.includes(id), "missing admin indicator #" + id);
  }
  for (const target of ["units", "staff", "appointments", "security"]) {
    assert.ok(html.includes('data-admin-shortcut="' + target + '"'));
  }
  assert.match(js, /adminStaff\.filter\(person=>person\.active\)\.length/);
  assert.match(js, /adminUnits\.filter\(unit=>unit\.active\)\.length/);
  assert.match(js, /adminDoctors\.filter\(doctor=>doctor\.active\)\.length/);
  assert.match(js, /admin-appointments.*querySelectorAll\("\.appointment-row"\)/);
});

test("admin visual styles remain scoped to internal staff area", () => {
  assert.match(css, /\.staff-portal \.admin-sidebar/);
  assert.match(css, /\.staff-portal \.admin-overview-metrics/);
  assert.match(css, /\.staff-portal \.admin-shortcut-card/);
  assert.doesNotMatch(publicHtml, /admin-overview-metrics/);
});

test("admin navigation uses line icons and a single profile logout", () => {
  assert.match(html, /id="admin-menu-toggle"[^>]*>[\\s\\S]*?<svg/);
  assert.doesNotMatch(html, /id="admin-menu-toggle"[^>]*>[\\s\\S]*?☰/);
  assert.match(js, /topActions\.hidden=true/);
  assert.match(js, /<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">/);
});

test("reception redesign preserves all existing workflow controls", () => {
  for (const id of [
    "walkin-identifier", "walkin-lookup", "walkin-search-results", "walkin-patient-found",
    "walkin-new-patient-form", "walkin-encounter-form", "walkin-service-type", "walkin-reason",
    "walkin-encounter-queue", "reception-unit", "reception-refresh", "reception-appointments",
    "reception-service-requests", "reception-summary", "reception-queue", "reception-message"
  ]) {
    assert.ok(ids.includes(id), "missing reception control #" + id);
  }
  assert.match(html, /class="reception-control-bar"/);
  assert.match(html, /class="reception-workspace-grid"/);
  assert.match(css, /\.reception-dashboard\[hidden\]/);
  assert.match(js, /api\("\/api\/reception\/patient-records\/lookup\?/);
  assert.match(js, /api\("\/api\/reception\/service-requests\?/);
});


test("nursing dashboard visually separates triage and existing immunization workflows", () => {
  assert.match(html, /id="nurse-area"/);
  assert.match(html, /id="nurse-queue"/);
  assert.match(html, /id="admin-view-vaccines"/);
  assert.match(html, /id="vaccine-form"/);
  assert.match(html, /id="event-form"/);
  assert.match(css, /\.staff-portal #nurse-area:not\(\[hidden\]\)/);
  assert.match(css, /#nurse-area #vaccine-area:not\(\[hidden\]\)/);
  assert.match(css, /@media \(max-width: 760px\)/);
  assert.match(js, /api\("\/api\/nurse\/encounters\?/);
  assert.match(js, /api\("\/api\/nurse\/encounters\/"\+form\.dataset\.nurseTriage\+"\/triage"/);
});


test("doctor dashboard styles only the existing authorized appointment list", () => {
  assert.match(html, /id="doctor-area" class="staff-section doctor-dashboard"/);
  assert.match(html, /id="doctor-appointments"/);
  assert.match(js, /api\("\/api\/appointments"\)/);
  assert.match(js, /async function loadDoctorAppointments\(\)/);
  assert.match(css, /\.staff-portal \.doctor-dashboard #doctor-appointments/);
  assert.match(css, /@media \(max-width: 760px\)/);
  assert.doesNotMatch(html, /id="doctor-medical-record|id="doctor-prescription/);
});


test("pharmacist workspace styles the existing operations without replacing its container", () => {
  assert.match(html, /id="pharmacist-operations"/);
  assert.match(html, /id="professional-pharmacy-ops"/);
  assert.match(js, /async function mountPharmacyOperations\(prefix,adminMode\)/);
  assert.match(js, /const can=permission=>adminMode\|\|Boolean\(state\.locations/);
  assert.match(css, /\.staff-portal #professional-pharmacy-ops/);
  assert.match(css, /@media \(max-width: 600px\)/);
});
