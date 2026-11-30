// Google Apps Script: receives survey answers and writes one readable row per respondent.
// Paste into Extensions > Apps Script of your Google Sheet, then create a NEW deployment.

const FIELDS = [
  // [key sent by the page, column title shown in the Sheet, question wording for the Codebook]
  ["age_group", "Age group", "Which age group are you in?"],
  ["gender", "Gender (optional)", "What is your gender? (optional)"],
  ["field", "Field of study", "What is your field of study?"],
  ["P1", "P1 | Willing to take risks (0-10)", "How willing are you to take risks in general? 0 = not at all, 10 = very willing"],
  ["P2", "P2 | Sure RM50 vs 50% chance of RM120", "Sure RM50, or 50% chance of RM120 (otherwise RM0)? Sure thing = took the sure RM50"],
  ["P3", "P3 | Accept coin flip (win RM100 / lose RM60)", "Would you accept a coin flip: heads win RM100, tails lose RM60?"],
  ["P4", "P4 | Sure RM50 vs 50% chance of RM90", "Sure RM50, or 50% chance of RM90 (otherwise RM0)? Sure thing = took the sure RM50"],
  ["P5", "P5 | Return favours (1-5)", "If someone helps me, I feel I should return the favour. 1 = strongly disagree, 5 = strongly agree"],
  ["P6", "P6 | Contribute more when others do (1-5)", "When others in a group contribute more, I also contribute more. 1-5 agree scale"],
  ["P7", "P7 | Donation out of found RM100 (RM)", "You find RM100. How much would you donate to charity? RM0-100"],
  ["P8", "P8 | Upset by free riders (1-5)", "I feel upset when someone in a group does not contribute but still benefits. 1-5 agree scale"],
  ["P9", "P9 | Protect what I have (1-5)", "I would rather protect what I already have than try to gain more. 1-5 agree scale"],
  ["P10", "P10 | Own interests first (1-5)", "In group situations, I usually think of my own interests first. 1-5 agree scale"],
  ["H1", "H1 (hidden) | Game: tokens given, no info (0-10)", "Public goods game: how many of your 10 tokens do you put in?"],
  ["H2", "H2 (hidden) | Game: tokens if others give 8 (0-10)", "Same game, others put in 8 on average: how many do you put in?"],
  ["H3", "H3 (hidden) | Game: tokens if others give 2 (0-10)", "Same game, others put in 2 on average: how many do you put in?"],
  ["H4", "H4 (hidden) | Sure RM30 vs 25% chance of RM150", "Sure RM30, or 25% chance of RM150 (otherwise RM0)? Sure thing = took the sure RM30"],
  ["H5", "H5 (hidden) | Guilt if others do the work (1-5)", "I feel guilty when I let others do all the work in a group. 1-5 agree scale"],
  ["H6", "H6 (hidden) | Lend notes to unfamiliar classmate (1-5)", "I would lend my notes to a classmate I do not know well. 1-5 agree scale"]
];
const TYPES = ["Risk-averse", "Risk-neutral", "Risk-seeking", "Loss-averse"];
const HEADERS = ["Timestamp", "Respondent ID"]
  .concat(FIELDS.map(f => f[1]))
  .concat(["Risk type (closest match)"], TYPES.map(t => t + " %"));
const LABELS = { sure: "Sure thing", gamble: "Gamble", yes: "Yes", no: "No" };

// ---- Risk-type rule: identical to scoring.py and index.html (uses only P1, P2, P3, P4, P9) ----
const PROTOTYPES = {
  "Risk-averse":  [0.2, 0, 0, 0, 0.8],
  "Risk-neutral": [0.5, 1, 1, 0, 0.5],
  "Risk-seeking": [0.9, 1, 1, 1, 0.2],
  "Loss-averse":  [0.4, 1, 0, 0, 0.9]
};
const POWER = 4;
function riskProfile(a) {
  const x = [Number(a.P1) / 10, a.P2 === "gamble" ? 1 : 0, a.P3 === "yes" ? 1 : 0, a.P4 === "gamble" ? 1 : 0, (Number(a.P9) - 1) / 4];
  const w = {}; let tot = 0;
  TYPES.forEach(t => {
    const sim = 1 - PROTOTYPES[t].reduce((s, p, k) => s + Math.abs(x[k] - p), 0) / 5;
    w[t] = Math.pow(sim, POWER); tot += w[t];
  });
  const pct = {}; TYPES.forEach(t => pct[t] = 100 * w[t] / tot);
  const top = TYPES.reduce((b, t) => pct[t] > pct[b] ? t : b, TYPES[0]);
  return { top: top, pct: pct };
}

function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheets()[0];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    const h = sheet.getRange(1, 1, 1, HEADERS.length);
    h.setFontWeight("bold").setBackground("#e8eaf6").setWrap(true).setVerticalAlignment("middle");
    sheet.setFrozenRows(1);
    sheet.setFrozenColumns(2);
    sheet.setColumnWidths(1, HEADERS.length, 130);
    sheet.setRowHeight(1, 80);
  }
  if (!ss.getSheetByName("Codebook")) {
    const cb = ss.insertSheet("Codebook");
    cb.appendRow(["Column in the data sheet", "Question wording / meaning"]);
    FIELDS.forEach(f => cb.appendRow([f[1], f[2]]));
    cb.appendRow(["Risk type (closest match) and the four % columns",
      "Calculated by the scoring rule from P1, P2, P3, P4 and P9 only (never the hidden H questions). Percentages add up to 100."]);
    cb.appendRow(["(H = hidden)", "H1-H6 are the hidden test questions. Do not show them to the AI twin."]);
    cb.getRange(1, 1, 1, 2).setFontWeight("bold").setBackground("#e8eaf6");
    cb.setColumnWidth(1, 330); cb.setColumnWidth(2, 600);
    cb.getRange(1, 1, cb.getLastRow(), 2).setWrap(true).setVerticalAlignment("top");
  }
  return sheet;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const data = JSON.parse(e.postData.contents);
    const sheet = getSheet();
    const rp = riskProfile(data);
    const row = [new Date(), data.respondent_id || ""]
      .concat(FIELDS.map(f => {
        const v = data[f[0]];
        if (v === undefined || v === null) return "";
        return LABELS[v] !== undefined ? LABELS[v] : v;
      }))
      .concat([rp.top], TYPES.map(t => Math.round(rp.pct[t] * 10) / 10));
    sheet.appendRow(row);
    return ContentService.createTextOutput("ok");
  } catch (err) {
    return ContentService.createTextOutput("error: " + err);
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return ContentService.createTextOutput("Survey endpoint is running.");
}
