const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

class Element {
  constructor() {
    this.value = "";
    this.textContent = "";
    this.hidden = false;
    this.disabled = false;
    this.dataset = {};
    this.style = {};
    this.options = [];
    const classes = new Set();
    this.classList = {
      add: (name) => classes.add(name),
      remove: (name) => classes.delete(name),
      contains: (name) => classes.has(name),
      toggle: (name, on) => on ? classes.add(name) : classes.delete(name),
    };
  }
  add(option) { this.options.push(option); if (!this.value) this.value = option.value; }
  appendChild() {}
  append() {}
  setAttribute() {}
  addEventListener() {}
  focus() {}
  click() { if (this.onclick) return this.onclick(); }
}

async function setup(storyResponse) {
  const elements = new Map(), calls = [], warnings = [];
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  const tabs = ["ideas", "quick", "dictate"].map((name) => {
    const tab = new Element(); tab.dataset.tab = name; return tab;
  });
  const config = {
    languages: { "hi-IN": "Hindi", "en-IN": "English" }, native: {},
    writers: { sarvam: "Sarvam" }, voices: [{ lang: "hi", style: "Narration", name: "Voice", id: "voice" }],
    agentSet: false, keySet: true, ttsSet: true,
  };
  const context = {
    document: {
      getElementById: get, createElement: () => new Element(),
      documentElement: { dataset: { theme: "dark" } },
      querySelectorAll: (selector) => selector === ".helper-tabs button" ? tabs : [],
    },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: {}, console: { warn: (message) => warnings.push(message) },
    api: async (route, body) => {
      calls.push({ route, body });
      if (route === "/api/config") return config;
      if (route === "/api/story") return storyResponse();
      throw new Error("Unexpected route");
    },
    $: get, toast() {}, Player: class {}, lib: { all: () => [] }, storyCard() {},
    Option: function (text, value) { this.value = value; },
    addEventListener() {}, setTimeout() {}, location: {},
  };
  const source = fs.readFileSync(path.join(__dirname, "..", "static", "js", "main.js"), "utf8")
    .replace(/^import .*;\s*$/gm, "");
  vm.runInNewContext(source, context);
  await new Promise((resolve) => setImmediate(resolve));
  return { get, tabs, calls, warnings };
}

function assertLocalIdeas(result, topic) {
  assert.match(result.textContent, /^Here are five built-in ideas/);
  const lines = result.textContent.split("\n").filter((line) => /^\d\. /.test(line));
  assert.equal(lines.length, 5);
  assert.equal(new Set(lines).size, 5);
  for (const line of lines) assert.ok(line.includes(topic));
  assert.equal(result.classList.contains("err"), false);
}

test("Ideas keeps five distinct ideas returned by the API", async () => {
  const text = "1. One\n2. Two\n3. Three\n4. Four\n5. Five";
  const app = await setup(() => ({ text }));
  app.get("helper-input").value = "clouds";
  await app.get("helper-go").onclick();
  assert.equal(app.get("helper-result").textContent, text);
  assert.equal(app.get("helper-result").classList.contains("err"), false);
});

test("Ideas uses topic-based suggestions for malformed or duplicate results", async () => {
  for (const text of ["A story instead of a list.", "1. Same\n2. Same\n3. Same\n4. Same\n5. Same"]) {
    const app = await setup(() => ({ text }));
    app.get("helper-input").value = "  mountain\ntrains  ";
    await app.get("helper-go").onclick();
    assertLocalIdeas(app.get("helper-result"), "mountain trains");
  }
});

test("Ideas uses local suggestions when the request fails", async () => {
  const app = await setup(() => { throw new Error("Network failure"); });
  app.get("helper-input").value = "a moonlit forest";
  await app.get("helper-go").onclick();
  assertLocalIdeas(app.get("helper-result"), "a moonlit forest");
  assert.equal(app.warnings.length, 1);
  assert.equal(app.get("helper-go").disabled, false);
});

test("An empty Ideas topic prompts without an error or story request", async () => {
  const app = await setup(() => ({ text: "" }));
  app.get("helper-input").value = "  ";
  await app.get("helper-go").onclick();
  assert.equal(app.get("helper-result").textContent, "Enter a topic to get started.");
  assert.equal(app.get("helper-result").classList.contains("err"), false);
  assert.equal(app.calls.filter((call) => call.route === "/api/story").length, 0);
});

test("Quick story still reports request failures", async () => {
  const app = await setup(() => { throw new Error("Network failure"); });
  app.tabs[1].onclick();
  app.get("helper-input").value = "a forest";
  await app.get("helper-go").onclick();
  assert.equal(app.get("helper-result").classList.contains("err"), true);
});
