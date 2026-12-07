"use strict";

const login = "zmaxitaxi";
const teamRepositories = [
  "21XDneverloses/Minecraft-kill-clipper",
  "BoppingNoodles/dss_datathon_fa2026",
  "BoppingNoodles/Sortify",
  "ericwu17/Huddle",
  "Gilaze/urban_planner_helper",
  "hiromaruyama/hackathon-hackw-bay4.0",
];
const timeZone = "America/Los_Angeles";
const dateKey = new Intl.DateTimeFormat("en-CA", {
  timeZone, year: "numeric", month: "2-digit", day: "2-digit",
});
const clock = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" });
const localHour = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", hourCycle: "h23" });
const shortDate = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
const cacheKey = "zmaxitaxi-commit-activity-v1";
const cacheAge = 60 * 60 * 1000;
const pageSize = 100;
const grades = [[100, "A+"], [50, "A"], [20, "B"], [1, "C"], [0, "D"]];
const heatThresholds = [0, 1, 3, 7, 15];
const repoName = /^[\w.-]+\/[\w.-]+$/;
const number = new Intl.NumberFormat("en-US");

const get = id => document.getElementById(id);
const status = get("status");
const refresh = get("refresh");
const weeksElement = get("weeks");
const daysElement = get("days");
const list = get("repositories");
let activity;
let weeks = [];
let weekButtons = [];
let dayButtons = [];
let dayColumns = [];
let selection;

function sum(days) {
  return days.reduce((total, day) => total + (day.count ?? 0), 0);
}

function gradeFor(count) {
  return grades.find(([minimum]) => count >= minimum)[1];
}

function formatDate(day) {
  return shortDate.format(new Date(day + "T12:00:00Z"));
}

function pacificDate(time) {
  const parts = dateKey.formatToParts(time);
  const value = type => parts.find(part => part.type === type).value;
  return value("year") + "-" + value("month") + "-" + value("day");
}

function shift(day, offset) {
  const value = new Date(day + "T12:00:00Z");
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
}

function pacificMidnight(day) {
  const midnight = new Date(day + "T08:00:00Z");
  midnight.setUTCHours(8 - Number(localHour.format(midnight)));
  return midnight;
}

function rangeLabel(first, last) {
  if (first === last) return formatDate(first);
  return formatDate(first) + "–" + formatDate(last);
}

function commitLabel(count) {
  return number.format(count) + (count === 1 ? " commit" : " commits");
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function historyLink(repo, first, last) {
  const from = pacificMidnight(first);
  const through = new Date(pacificMidnight(shift(last, 1)).getTime() - 1000);
  const query = new URLSearchParams({
    author: login, since: from.toISOString(), until: through.toISOString(),
  });
  return "https://github.com/" + repo + "/commits?" + query;
}

function displaySelection(kind, date) {
  selection = { kind, date };
  const weekIndex = weeks.findIndex(week => week.days.some(day => day.date === date));
  const week = weeks[weekIndex];
  const chosen = kind === "week"
    ? week.days.filter(day => day.count !== null)
    : week.days.filter(day => day.date === date);
  const first = chosen[0].date;
  const last = chosen.at(-1).date;
  const counts = new Map();
  for (const day of chosen) {
    for (const [repo, count] of Object.entries(day.repos)) {
      counts.set(repo, (counts.get(repo) ?? 0) + count);
    }
  }
  get("selection-title").textContent = rangeLabel(first, last);
  const active = chosen.filter(day => day.count > 0).length;
  const summary = kind === "week"
    ? commitLabel(week.count) + " · " + active + (active === 1 ? " active day" : " active days") + " · Grade " + week.grade
    : commitLabel(chosen[0].count);
  get("selection-summary").textContent = summary;

  weekButtons.forEach((button, index) => {
    button.setAttribute("aria-pressed", String(kind === "week" && index === weekIndex));
    button.classList.toggle("in-range", index === weekIndex);
  });
  dayColumns.forEach((column, index) => column.classList.toggle("in-range", index === weekIndex));
  for (const button of dayButtons) {
    const day = button.dataset.date;
    button.setAttribute("aria-pressed", String(kind === "day" && day === date));
    button.tabIndex = day === (kind === "day" ? date : last) ? 0 : -1;
  }

  const rows = [...counts].sort(([repoA, a], [repoB, b]) => b - a || repoA.localeCompare(repoB));
  list.replaceChildren();
  for (const [repo, count] of rows) {
    const item = element("li", "repository");
    const link = element("a", null, repo);
    link.href = historyLink(repo, first, last);
    item.append(link, element("span", null, commitLabel(count)));
    list.append(item);
  }
  if (!rows.length) list.append(element("li", "repository", "No commits in this period."));
}

function render(data) {
  activity = data;
  weeks = [];
  for (let index = 0; index < data.days.length; index += 7) {
    const days = data.days.slice(index, index + 7);
    const count = sum(days);
    weeks.push({ days, count, grade: gradeFor(count) });
  }
  const latest = weeks.at(-1);
  const month = data.asOf.slice(0, 7);
  get("month").textContent = number.format(sum(data.days.filter(day => day.date.startsWith(month))));
  get("total").textContent = number.format(sum(data.days));
  get("grade").textContent = latest.grade;
  get("daily-caption").textContent = "Daily commits · " + data.days.filter(day => day.count > 0).length + " active days";
  get("scope").textContent = rangeLabel(data.days[0].date, data.asOf) + ", " + data.asOf.slice(0, 4) +
    " · Pacific time · Default branches across " + data.repositories + " public repositories";
  const highest = Math.max(1, ...weeks.map(week => week.count));
  weekButtons = [];
  dayButtons = [];
  dayColumns = [];
  weeksElement.replaceChildren();
  daysElement.replaceChildren();

  for (const week of weeks) {
    const first = week.days[0].date;
    const last = week.days.filter(day => day.count !== null).at(-1).date;
    const button = element("button", "week");
    button.type = "button";
    button.setAttribute("aria-label", rangeLabel(first, last) + ", " + commitLabel(week.count) + ", grade " + week.grade);
    button.addEventListener("click", () => displaySelection("week", first));
    const plot = element("span", "bar-area");
    const bar = element("span", "bar");
    bar.style.setProperty("--height", Math.max(2, Math.round(week.count / highest * 83)) + "px");
    plot.append(element("span", "count", number.format(week.count)), bar);
    button.append(plot, element("span", "week-date", formatDate(first)), element("span", "week-grade", week.grade));
    weeksElement.append(button);
    weekButtons.push(button);

    const column = element("div", "heat-week");
    for (const day of week.days) {
      if (day.count === null) {
        const placeholder = element("span", "cell future");
        placeholder.setAttribute("aria-hidden", "true");
        column.append(placeholder);
        continue;
      }
      const cell = element("button", "cell");
      cell.type = "button";
      cell.dataset.date = day.date;
      cell.dataset.level = heatThresholds.findLastIndex(minimum => day.count >= minimum);
      cell.title = formatDate(day.date) + ", " + commitLabel(day.count);
      cell.setAttribute("aria-label", cell.title);
      cell.addEventListener("click", () => displaySelection("day", day.date));
      column.append(cell);
      dayButtons.push(cell);
    }
    daysElement.append(column);
    dayColumns.push(column);
  }

  const selectedDay = data.days.find(day => day.date === selection?.date && day.count !== null);
  if (selectedDay) displaySelection(selection.kind, selectedDay.date);
  else displaySelection("week", latest.days[0].date);
  get("dashboard").hidden = false;
}

daysElement.addEventListener("keydown", event => {
  const movement = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 };
  const offset = movement[event.key];
  if (offset === undefined) return;
  const index = dayButtons.indexOf(document.activeElement);
  if (index < 0) return;
  event.preventDefault();
  const next = dayButtons[index + offset];
  if (next) {
    next.click();
    next.focus();
  }
});

async function getPages(path, params, commits = false) {
  const url = new URL(path, "https://api.github.com");
  url.search = new URLSearchParams({ ...params, per_page: pageSize });
  const results = [];
  for (let page = 1; ; page++) {
    url.searchParams.set("page", page);
    const response = await fetch(url, {
      credentials: "omit",
      headers: { Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(12000),
    });
    if (commits && response.status === 409) return [];
    if (commits && response.status === 404) return null;
    if (!response.ok) throw new Error("GitHub returned " + response.status);
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error("Unexpected GitHub response");
    results.push(...rows);
    if (rows.length < pageSize) return results;
  }
}

async function latestActivity() {
  const now = new Date();
  const asOf = pacificDate(now);
  const weekday = new Date(asOf + "T12:00:00Z").getUTCDay();
  const daysSinceMonday = (weekday + 6) % 7;
  const start = shift(asOf, -49 - daysSinceMonday);
  const days = Array.from({ length: 56 }, (_, index) => {
    const date = shift(start, index);
    return { date, count: date > asOf ? null : 0, repos: {} };
  });
  const byDate = new Map(days.map(day => [day.date, day]));
  const owned = await getPages("/users/" + login + "/repos", { type: "owner" });
  const publicRepos = owned.filter(repo => !repo.private && repoName.test(repo.full_name) &&
    repo.owner?.login?.toLowerCase() === login && repo.name.toLowerCase() !== login);
  const repos = [...new Set([...teamRepositories, ...publicRepos.map(repo => repo.full_name)])];
  const seen = new Set();
  let repositories = 0;
  const query = {
    author: login,
    since: pacificMidnight(shift(start, -1)).toISOString(),
    until: now.toISOString(),
  };
  for (let index = 0; index < repos.length; index += 4) {
    const group = repos.slice(index, index + 4);
    const commits = await Promise.all(group.map(repo => getPages("/repos/" + repo + "/commits", query, true)));
    for (const [i, rows] of commits.entries()) {
      if (rows === null) continue;
      repositories++;
      for (const row of rows) {
        if (!row.sha || seen.has(row.sha) || row.author?.login?.toLowerCase() !== login) continue;
        const authored = new Date(row.commit?.author?.date);
        if (isNaN(authored.getTime())) continue;
        const day = byDate.get(pacificDate(authored));
        if (!day || day.count === null) continue;
        seen.add(row.sha);
        day.count++;
        day.repos[group[i]] = (day.repos[group[i]] ?? 0) + 1;
      }
    }
  }
  return { asOf, repositories, days, checkedAt: now.toISOString() };
}

function cachedActivity() {
  try {
    const stored = JSON.parse(localStorage.getItem(cacheKey));
    const age = Date.now() - Date.parse(stored?.checkedAt);
    if (stored?.days?.length === 56 && age >= 0 && age < cacheAge) return stored;
  } catch {
    // The dashboard still works when storage is unavailable.
  }
  return null;
}

function savedLabel(data) {
  return "Saved snapshot through " + formatDate(data.asOf) + ", " + data.asOf.slice(0, 4);
}

function checkedLabel(data) {
  const time = new Date(data.checkedAt);
  return "Updated from GitHub " + formatDate(pacificDate(time)) + " at " + clock.format(time) + " Pacific";
}

async function refreshActivity() {
  refresh.disabled = true;
  status.textContent = "Checking GitHub…";
  try {
    const data = await latestActivity();
    render(data);
    status.textContent = checkedLabel(data);
    try {
      localStorage.setItem(cacheKey, JSON.stringify(data));
    } catch {
      // The fresh data is available for this visit.
    }
  } catch {
    status.textContent = activity
      ? "GitHub couldn’t refresh. " + savedLabel(activity) + "."
      : "GitHub couldn’t load commit activity. Try refreshing.";
  } finally {
    refresh.disabled = false;
  }
}

async function start() {
  const cached = cachedActivity();
  if (cached) {
    render(cached);
    status.textContent = checkedLabel(cached);
    refresh.disabled = false;
    return;
  }
  try {
    const response = await fetch("snapshot.json");
    if (!response.ok) throw new Error("Snapshot unavailable");
    const snapshot = await response.json();
    render(snapshot);
    status.textContent = savedLabel(snapshot);
  } catch {
    // GitHub can still supply the first view.
  }
  await refreshActivity();
}

refresh.addEventListener("click", refreshActivity);
start();
