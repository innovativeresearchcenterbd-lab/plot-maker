// Runs Python (Pyodide) off the main thread so the page stays responsive.
importScripts("https://cdn.jsdelivr.net/pyodide/v0.28.3/full/pyodide.js");
let py = null;
const say = (type, data) => postMessage({ type, ...data });

async function boot(base) {
  say("status", { text: "Loading Python engine (first time takes ~30 s)…", pct: 5 });
  py = await loadPyodide();
  say("status", { text: "Loading numpy, pandas, matplotlib…", pct: 20 });
  await py.loadPackage(["numpy", "pandas", "matplotlib", "pillow", "xlrd"]);
  say("status", { text: "Loading Excel reader and plot code…", pct: 70 });
  const lib = await (await fetch(new URL("pylib.json", base))).json();
  for (const [path, src] of Object.entries(lib)) {
    const full = "/home/pyodide/lib/" + path;
    py.FS.mkdirTree(full.slice(0, full.lastIndexOf("/")));
    py.FS.writeFile(full, src);
  }
  py.runPython("import sys; sys.path.insert(0,'/home/pyodide/lib'); import plots");
  say("ready", { pct: 100 });
}

async function run(files, formats) {
  py.runPython("import shutil,os; shutil.rmtree('/work', ignore_errors=True); os.makedirs('/work/up')");
  for (const f of files) py.FS.writeFile("/work/up/" + f.name.replace(/[\/\\]/g, "_"), new Uint8Array(f.data));
  py.globals.set("_log", (m) => say("log", { text: String(m) }));
  py.globals.set("_fmts", py.toPy(formats));
  const res = py.runPython("plots.run_pipeline('/work/up', '/work', list(_fmts), log=_log)").toJs();
  const zip = py.FS.readFile(res[0]);
  const previews = res[1].map((p) => ({ name: p, data: py.FS.readFile("/work/Final_Plots_Output/" + p) }));
  say("done", { zip, previews });
}

onmessage = async (e) => {
  try {
    if (e.data.cmd === "boot") await boot(e.data.base);
    else if (e.data.cmd === "run") await run(e.data.files, e.data.formats);
  } catch (err) {
    say("error", { text: String(err && err.message || err).split("\n").filter(Boolean).slice(-3).join("\n") });
  }
};
