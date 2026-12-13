const memo = new Map();
async function file(name, T) {
  if (!memo.has(name))
    memo.set(
      name,
      fetch("data/" + name).then(async (r) => {
        if (!r.ok) throw Error(name + " " + r.status);
        return T ? new T(await r.arrayBuffer()) : r.json();
      }),
    );
  return memo.get(name);
}
const [data, vocab, spec] = await Promise.all(
  ["manifest.json", "vocab.json", "spectrum.json"].map((n) => file(n)),
);
const seq = (n, fn = (i) => i) => Array.from({ length: n }, (_, i) => fn(i)),
  layers = seq(12, (i) => i + 1),
  dims = seq(768, (i) => i + 1);
const abs = Math.abs,
  sum = (a) => a.reduce((x, y) => x + y, 0),
  avg = (a) => sum(a) / a.length,
  fix = (x, k = 4) => Number(x).toFixed(k);
function el(p, tag, cls, txt) {
  let v = document.createElement(tag);
  if (cls) v.className = cls;
  if (txt != null) v.textContent = txt;
  p.append(v);
  return v;
}
function label(p, text) {
  return el(p, "label", "", text);
}
function options(s, a) {
  s.replaceChildren(...a.map((x) => new Option(x, x)));
}
function select(p, text, a, cb) {
  let s = el(label(p, text), "select");
  options(s, a);
  s.onchange = cb;
  return s;
}
function slider(p, text, max, start, cb) {
  let box = el(label(p, text), "span"),
    r = el(box, "input");
  r.type = "range";
  let n = el(box, "input");
  n.type = "number";
  for (let a of [r, n]) {
    a.min = 1;
    a.max = max;
    a.value = start;
    a.setAttribute("aria-label", text);
  }
  function set(x) {
    let v = Math.max(1, Math.min(max, Math.round(x) || 1));
    r.value = n.value = v;
    cb();
  }
  r.oninput = () => set(+r.value);
  n.onchange = () => set(+n.value);
  for (let [t, d] of [
    ["−", -1],
    ["+", 1],
  ]) {
    let b = el(box, "button", "", t);
    b.onclick = () => set(+r.value + d);
    b.setAttribute("aria-label", (d < 0 ? "Decrease " : "Increase ") + text);
  }
  return r;
}
function check(p, t, cb) {
  let c = el(label(p, t), "input");
  c.type = "checkbox";
  c.onchange = cb;
  return c;
}
function table(p, head, rows) {
  let w = el(p, "div", "scroll"),
    t = el(w, "table"),
    tr = el(el(t, "thead"), "tr");
  head.forEach((v) => el(tr, "th", "", v));
  let b = el(t, "tbody");
  for (let row of rows) {
    let tr = el(b, "tr");
    row.forEach((v) => el(tr, "td", "", v));
  }
}
function chart(p, title, traces, layout = {}) {
  let div = el(p, "div", "plot");
  for (const axis of [layout.xaxis, layout.yaxis]) if (typeof axis?.title === "string") axis.title = {text:axis.title};
  Plotly.newPlot(
    div,
    traces,
    {
      title: { text: title, font: { size: 15 } },
      height: 340,
      margin: { l: 52, r: 16, t: 55, b: 55 },
      paper_bgcolor: "#fffefa",
      plot_bgcolor: "#fffefa",
      font: { family: "system-ui", size: 11, color: "#263934" },
      colorway: ["#267768", "#aa533c", "#75649b"],
      ...layout,
    },
    { responsive: true, displaylogo: false },
  );
  return div;
}
function wipe(p) {
  p.querySelectorAll(".js-plotly-plot").forEach((x) => Plotly.purge(x));
  p.replaceChildren();
}
const line = (x, y, name, more = {}) => ({
  x,
  y,
  name,
  type: "scatter",
  mode: "lines+markers",
  ...more,
});
function tokenTicks(labels){
  return {tickmode:"array",tickvals:labels,ticktext:labels,tickfont:{size:10}};
}
function heat(p, title, z, x, y, extra = {}, square = false) {
  const heads=p.classList.contains("grid"), embed=title.startsWith("Figure 3"), align=title.startsWith("Absolute cosine");
  chart(
    p,
    title,
    [
      {
        type: "heatmap",
        x,
        y,
        z,
        colorscale: "Viridis",
        hovertemplate: "%{x} · %{y}<br>%{z:.6g}<extra></extra>",
        ...extra,
        ...(heads ? {hovertemplate:"Query %{x}<br>Key %{y}<br>Attention %{z:.6f}<extra></extra>"} : {}),
      },
    ],
    {
      height: square
        ? (heads ? Math.max(220,(p.clientWidth || 900) / getComputedStyle(p).gridTemplateColumns.split(" ").length + 18) : Math.min(660,p.clientWidth+80))
        : Math.min(680, 210 + 23 * y.length),
      margin: { l: heads?Math.max(55,Math.max(...y.map(t=>String(t).length))*6+8):80, r: 12, t: heads?30:50, b: heads?Math.max(60,Math.max(...x.map(t=>String(t).length))*6+8):78 },
      xaxis: { title:{text:heads?"":embed?"Embedding feature index":align?"SVD direction":"Query word"}, ...(heads ? tokenTicks(x) : {}), type: "category", tickangle: heads?-65:-60, constrain: "domain" },
      yaxis: {
        title:{text:heads?"":embed?"WordPiece":align?"PCA direction":"Encoder layer"},
        type: "category",
        ...(heads ? tokenTicks(y) : {}),
        autorange: "reversed",
        ...(square
          ? { scaleanchor: "x", scaleratio: 1, constrain: "domain" }
          : {}),
      },
    },
  );
}
const section = (i) => document.getElementById("x" + i);
function panel(i) {
  let p = section(i);
  return [el(p, "div", "controls"), el(p, "div")];
}
const pending = new Map();
function lazy(i, fn) {
  let p = section(i);
  p.style.minHeight = "60px";
  pending.set(p, fn);
  observer.observe(p);
}
const observer = new IntersectionObserver(
  (entries) => {
    for (let e of entries)
      if (e.isIntersecting) {
        observer.unobserve(e.target);
        Promise.resolve()
          .then(pending.get(e.target))
          .catch((err) => el(e.target, "p", "note", err.message));
      }
  },
  { rootMargin: "400px" },
);
const lookup = new Map(vocab.map((v, i) => [v, i])),
  special = new Set(["[CLS]", "[SEP]", "[UNK]", "[PAD]", "[MASK]"]);
function tokenize(text) {
  let out = [];
  for (let raw of text.split(/(\[(?:CLS|SEP|MASK|PAD|UNK)\])/g)) {
    if (special.has(raw)) {
      out.push([raw, raw]);
      continue;
    }
    raw = raw
      .replace(/[\u0000\uFFFD]|\p{Cf}/gu, "")
      .replace(/[\t\n\r\p{Zs}]/gu, " ")
      .replace(/\p{Cc}/gu, "");
    for (let part of raw.match(
      /[\p{Script=Han}]|[!-/:-@[-\x60{-~\p{P}]|[^\s!-/:-@[-\x60{-~\p{P}\p{Script=Han}]+/gu,
    ) || []) {
      let chars = Array.from(
          part
            .toLowerCase()
            .normalize("NFD")
            .replace(/\p{Mn}/gu, ""),
        ),
        pieces = [],
        i = 0;
      while (i < chars.length && chars.length <= 100) {
        let end = chars.length,
          w;
        while (end > i) {
          w = (i ? "##" : "") + chars.slice(i, end).join("");
          if (lookup.has(w)) break;
          end--;
        }
        if (end === i) break;
        pieces.push(w);
        i = end;
      }
      for (let w of i === chars.length ? pieces : ["[UNK]"])
        out.push([part, w]);
    }
  }
  return out;
}
const tokenVec = async (id) => {
  let a = await file("words-" + Math.floor(id / 256) + ".bin", Float32Array),
    i = (id % 256) * 768;
  return a.subarray(i, i + 768);
};
let activeId,
  tokenOptions = [],
  coordinateUpdate = () => {};
const sample =
  "[CLS] The dog and the cat grew up together. [SEP] Their friendship was unbreakable. [SEP]";
function embeddings() {
  let p = section(7),
    c = el(p, "div", "controls"),
    input = el(label(c, "Sentence"), "input");
  input.type = "text";
  input.value = sample;
  el(c,"button","","Reset sentence").onclick = () => {input.value = sample; update();};
  let tbl = el(p, "div"),
    cc = el(p, "div", "controls"),
    contrast = select(cc, "Contrast", ["High", "Medium", "Full range"], draw),
    plot = el(p, "div"),
    ic = el(p, "div", "controls"),
    inspect = select(ic, "Inspect", [], choose),
    all = check(ic, "Show all embedding entries", details),
    info = el(p, "div");
  let pairs = [],
    vectors = [],
    rev = 0;
  async function update() {
    let version = ++rev;
    let tok = tokenize(input.value),
      vs = await Promise.all(tok.map((v) => tokenVec(lookup.get(v[1]))));
    if (version !== rev) return;
    pairs = tok;
    vectors = vs;
    tokenOptions = [...new Set(tok.map((v) => v[1]))];
    let was = inspect.value;
    options(inspect, tokenOptions);
    if (tokenOptions.includes(was)) inspect.value = was;
    wipe(tbl);
    table(
      tbl,
      ["Input", "WordPiece", "ID", "Kind"],
      tok.map(([raw, w]) => [
        raw,
        w,
        lookup.get(w),
        special.has(w)
          ? "special"
          : w.startsWith("##")
            ? "continuation"
            : "standalone",
      ]),
    );
    draw();
    choose();
  }
  function choose() {
    activeId = lookup.get(inspect.value);
    details();
    coordinateUpdate();
  }
  function details() {
    wipe(info);
    let i = pairs.findIndex((v) => v[1] === inspect.value);
    if (i < 0) return;
    el(
      info,
      "p",
      "note",
      "One-hot index " +
        activeId +
        " of 30,522 · First 10 entries: " +
        Array.from(vectors[i].slice(0, 10), (x) => fix(x)).join(", ") +
        " …",
    );
    if (all.checked)
      table(
        info,
        ["Coordinate", inspect.value],
        dims.map((j) => [j, fix(vectors[i][j - 1])]),
      );
  }
  function draw() {
    wipe(plot);
    if (!vectors.length) return;
    let a = vectors.flatMap((v) => Array.from(v, abs)).sort((a, b) => a - b),
      q = [0.9, 0.97, 1][contrast.selectedIndex],
      pos = (a.length - 1) * q,
      lo = Math.floor(pos),
      hi = Math.ceil(pos),
      lim = a[lo] + (a[hi] - a[lo]) * (pos - lo);
    heat(
      plot,
      "Figure 3. Embedding entries by feature index",
      vectors.map((v) => Array.from(v)),
      seq(768),
      pairs.map((v, i) => i + 1 + ". " + v[1]),
      { colorscale: [[0,"#78A9D0"],[0.25,"#BED9EC"],[0.5,"#FFFFFF"],[0.75,"#F3CDC3"],[1,"#D88D81"]], zmin: -lim, zmax: lim },
    );
  }
  input.onchange = update;
  input.onkeydown = (e) => {
    if (e.key === "Enter") input.blur();
  };
  return update();
}
await embeddings();
lazy(9, () => {
  let p = section(9),
    g = el(p, "div", "split"),
    es = spec.eigen,
    ss = spec.sigma,
    energy = ss.map((v) => v * v);
  function cumulative(a) {
    let s = 0;
    return a.map((v) => (s += (100 * v) / sum(a)));
  }
  let ec = cumulative(es),
    sc = cumulative(energy);
  for (let [t, y] of [
    ["PCA eigenvalues", es],
    ["Cumulative variance (%)", ec],
    ["Singular values", ss],
    ["Cumulative energy (%)", sc],
  ])
    chart(g, t, [line(dims, y, t, { mode: "lines", line:{color:y===es || y===ec ? "#75649b" : "#287b79"} })],{xaxis:{title:y===es?"Direction rank":""},yaxis:{title:t.includes("%")?"Percent":""}});
  table(
    p,
    [
      "Rank",
      "PCA eigenvalue",
      "Variance %",
      "Cumulative %",
      "Singular value",
      "Energy %",
      "Cumulative %",
    ],
    seq(20, (i) => [
      i + 1,
      fix(es[i]),
      fix((100 * es[i]) / sum(es), 2),
      fix(ec[i], 2),
      fix(ss[i]),
      fix((100 * energy[i]) / sum(energy), 2),
      fix(sc[i], 2),
    ]),
  );
});
lazy(11, async () => {
  let [c, p] = panel(11),
    sel = select(c, "Inspect", tokenOptions, () => {
      let original = section(7).querySelectorAll("select")[1];
      original.value = sel.value;
      original.dispatchEvent(new Event("change"));
    }),
    count = slider(c, "Directions", 50, 10, draw),
    [P, U] = await Promise.all(
      ["P", "U"].map((n) => file(n + ".bin", Float64Array)),
    );
  let version = 0;
  coordinateUpdate = () => {
    options(sel, tokenOptions);
    if (activeId !== undefined) sel.value = vocab[activeId];
    draw();
  };
  coordinateUpdate();
  async function draw() {
    let rev = ++version;
    if (!sel.value) {
      wipe(p);
      return;
    }
    let v = await tokenVec(lookup.get(sel.value));
    if (rev !== version) return;
    let pc = new Float64Array(768),
      rng = new Float64Array(768);
    v.forEach((x, k) => {
      for (let j = 0; j < 768; j++) {
        pc[j] += (x - spec.mu[k]) * P[k * 768 + j];
        rng[j] += x * U[k * 768 + j];
      }
    });
    let dom = rng.map((v, i) => v / spec.sigma[i]);
    wipe(p);
    let n = +count.value;
    el(
      p,
      "h4",
      "",
      "Table 4. First " +
        n +
        " directions of " +
        sel.value +
        ", in global spectral order",
    );
    let g = el(p, "div", "split");
    table(
      g,
      ["Rank", "PCA score"],
      seq(n, (i) => [i + 1, fix(pc[i])]),
    );
    table(
      g,
      ["Rank", "Singular value", "Domain", "Range"],
      seq(n, (i) => [i + 1, fix(spec.sigma[i]), fix(dom[i]), fix(rng[i])]),
    );
    let vec = [dom, rng, pc],
      orders = vec.map((v) => seq(768).sort((a, b) => abs(v[b]) - abs(v[a])));
    el(p, "h4", "", "Table 5. Strongest directions of " + sel.value);
    g = el(p, "div", "split");
    table(
      g,
      ["PCA rank", "Score"],
      orders[2].slice(0, n).map((i) => [i + 1, fix(pc[i])]),
    );
    table(
      g,
      ["Domain rank", "Score", "Range rank", "Score"],
      seq(n, (i) => [
        orders[0][i] + 1,
        fix(dom[orders[0][i]]),
        orders[1][i] + 1,
        fix(rng[orders[1][i]]),
      ]),
    );
    el(p, "h4", "", "Figure 5. Three strongest coordinates");
    const graphs = [];
    el(p,"button","","Reset graph").onclick = () => graphs.forEach(g => Plotly.relayout(g, {"scene.camera":{eye:{x:1.25,y:1.25,z:1.25},up:{x:0,y:0,z:1},center:{x:0,y:0,z:0}}}));
    let grid = el(p, "div", "split");
    vec.forEach((v, k) => {
      let idx = orders[k].slice(0, 3),
        a = idx.map((i) => v[i]),
        span = Math.max(...a.map(abs)),
        color = ["#2879a1", "#b66538", "#7551a0"][k],
        axes = idx.map(i => ["v","u","p"][k] + String(i+1).replace(/\d/g, d => String.fromCharCode(8320+Number(d))));
      let scene = { aspectmode: "cube" };
      let traces = seq(3, (j) => ({
        type: "scatter3d",
        mode: "lines",
        showlegend: false,
        x: [0, j === 0 ? span : 0],
        y: [0, j === 1 ? span : 0],
        z: [0, j === 2 ? span : 0],
        hovertemplate: axes[j]+" axis<extra></extra>",
        line: { width: 3, color: "#777" },
      }));
      ["x", "y", "z"].forEach(
        (q, j) =>
          (scene[q + "axis"] = {
            title: {text:axes[j]},
            range: [-1.3 * span, 1.3 * span],
          }),
      );
      const tip = axes.map((label,j)=>label+" = "+a[j].toPrecision(4)).join("<br>")+"<extra></extra>";
      traces.push(
        {
          type: "scatter3d",
          mode: "lines",
          x: [0, a[0]],
          y: [0, a[1]],
          z: [0, a[2]],
          hovertemplate:tip, line: { width: 8, color },
          showlegend: false,
        },
        {
          type: "cone",
          x: [a[0]],
          y: [a[1]],
          z: [a[2]],
          u: [a[0]],
          v: [a[1]],
          w: [a[2]],
          hovertemplate:tip, anchor: "tip",
          sizemode: "absolute",
          sizeref: span * 0.3,
          showscale: false,
          colorscale: [
            [0, color],
            [1, color],
          ],
        },
      );
      graphs.push(chart(
        k === 2 ? p : grid,
        ["SVD domain", "SVD range", "Centered PCA"][k],
        traces,
        { scene, height: 370, margin:{l:5,r:5,t:48,b:10} },
      ));
    });
  }
});
const pools = [
  "All tokens",
  "Exclude special and unused",
  "Standalone letters",
];
const alignment = () => file("alignment.bin", Float32Array),
  ranks = () => file("ranks.bin", Uint16Array);
lazy(14, async () => {
  let a = await alignment();
  heat(
    section(14),
    "Absolute cosine between embedding directions",
    seq(24, (i) => seq(24, (j) => abs(a[i * 768 + j]))),
    seq(24, (i) => "SVD " + (i + 1)),
    seq(24, (i) => "PCA " + (i + 1)),
    { zmin: 0, zmax: 1 },
    true,
  );
});
lazy(16, async () => {
  let [r, s] = await Promise.all([ranks(), file("scores.bin", Float32Array)]),
    [c, p] = panel(16),
    m = select(c, "Method", ["PCA", "SVD"], draw),
    dir = slider(c, "Direction", 768, 1, draw),
    scope = select(c, "Rank among", pools, draw),
    n = slider(c, "Entries per side", 100, 20, draw);
  function draw() {
    wipe(p);
    let j = dir.value - 1,
      k = ((m.selectedIndex * 3 + scope.selectedIndex) * 768 + j) * 200;
    el(
      p,
      "p",
      "note",
      m.selectedIndex
        ? "Singular value " + fix(spec.sigma[j])
        : "Covariance eigenvalue " + fix(spec.eigen[j], 7),
    );
    table(
      p,
      ["Rank", "Lowest", "Low score", "Highest", "High score"],
      seq(+n.value, (i) => [
        i + 1,
        vocab[r[k + i]],
        fix(s[k + i]),
        vocab[r[k + 100 + i]],
        fix(s[k + 100 + i]),
      ]),
    );
  }
  draw();
});
lazy(18, async () => {
  let [r, a] = await Promise.all([ranks(), alignment()]),
    [c, p] = panel(18),
    sc = select(c, "Vocabulary", pools, draw),
    n = slider(c, "Rows per table", 768, 20, draw);
  function draw() {
    wipe(p);
    let g = el(p, "div", "split");
    for (let m = 0; m < 2; m++) {
      let b = el(g, "div");
      el(b, "h4", "", m ? "SVD" : "PCA");
      table(
        b,
        ["Axis", "Closest", "Signed cosine", "Lowest", "Highest"],
        seq(+n.value, (j) => {
          let k = ((m * 3 + sc.selectedIndex) * 768 + j) * 200,
            idx = 0,
            cos = (i) => a[m ? i * 768 + j : j * 768 + i];
          for (let i = 1; i < +n.value; i++)
            if (abs(cos(i)) > abs(cos(idx))) idx = i;
          let words = (o) => seq(8, (i) => vocab[r[k + o + i]]).join(" ");
          return [
            (m ? "SVD " : "PCA ") + (j + 1),
            (m ? "PCA " : "SVD ") + (idx + 1),
            fix(cos(idx), 3),
            words(0),
            words(100),
          ];
        }),
      );
    }
  }
  draw();
});

const masked = data.masked,
  names = masked.map((x) => x.name),
  scenarios = [...new Set(data.nsp.map((x) => x.name))],
  conditions = ["Related", "Unrelated"];
const getNSP = (pair, condition) =>
  data.nsp.find((r) => r.name === pair && r.condition === condition);
async function att(r) {
  return file(
    (r.attention_file || r.data_file).split(".")[0] + ".bin",
    Float32Array,
  );
}
const weight = (a, r, l, h, q, k) =>
  a[((l * 12 + h) * r.tokens.length + q) * r.tokens.length + k];
function headGrid(id, paired) {
  lazy(id, () => {
    let [c, p] = panel(id),
      s = select(
        c,
        paired ? "Pair" : "Sentence",
        paired ? scenarios : names,
        draw,
      ),
      cond = paired ? select(c, "Condition", conditions, draw) : null,
      l = slider(c, "Layer", 12, 1, draw),
      version = 0;
    async function draw() {
      let rev = ++version,
        r = paired ? getNSP(s.value, cond.value) : masked[s.selectedIndex],
        a = await att(r);
      if (rev !== version) return;
      wipe(p);
      el(
        p,
        "p",
        "note",
        paired ? r.sentence_a + " / " + r.sentence_b : r.sentence,
      );
      const labels = r.labels.map((v,i) => paired && !special.has(r.tokens[i]) ? "AB"[r.segments[i]]+" "+v : v);
      el(p,"p","note","Columns show query tokens. Rows show key tokens.");
      el(p,"div","attention-scale","Attention weight   0");
      const frame = el(p,"div","heads-frame");
      const plot = el(frame,"div","heads-figure");
      const longLabel = Math.max(...labels.map(t => t.length));
      const left = Math.max(62, longLabel * 6 + 14);
      const bottom = Math.max(68, longLabel * 6 + 18);
      const cell = Math.max(140, Math.min(210, (frame.clientWidth-left-62)/4, (window.innerHeight-bottom-108)/3));
      const gapX = 12, gapY = 28;
      const width = 4*cell + 3*gapX, height = 3*cell + 2*gapY;
      const layout = {width:Math.ceil(left+width+20),height:Math.ceil(height+bottom+28),
        margin:{l:left,r:20,t:28,b:bottom,pad:0},paper_bgcolor:"#fffefa",plot_bgcolor:"#fffefa",
        annotations:[],showlegend:false,font:{family:"system-ui",size:10}};
      const traces=[];
      const stride = Math.max(1,Math.ceil(labels.length*13/cell));
      const ticks=labels.filter((_,i)=>i%stride===0);
      for(let h=0;h<12;h++){
        const row=Math.floor(h/4), col=h%4, suffix=h?String(h+1):"";
        const x0=col*(cell+gapX)/width, y0=(2-row)*(cell+gapY)/height;
        const axis={type:"category",categoryorder:"array",categoryarray:labels,tickmode:"array",tickvals:ticks,tickfont:{size:10},ticks:"",fixedrange:false};
        layout["xaxis"+suffix]={...axis,anchor:"y"+suffix,domain:[x0,Math.min(1,x0+cell/width)],showticklabels:row===2,tickangle:-65};
        layout["yaxis"+suffix]={...axis,anchor:"x"+suffix,domain:[y0,Math.min(1,y0+cell/height)],showticklabels:col===0,autorange:"reversed"};
        layout.annotations.push({text:"Head "+(h+1),showarrow:false,xref:"paper",yref:"paper",x:x0+cell/(2*width),y:y0+cell/height,xanchor:"center",yanchor:"bottom",font:{size:12}});
        traces.push({type:"heatmap",x:labels,y:labels,xaxis:"x"+suffix,yaxis:"y"+suffix,
          z:seq(labels.length,k=>seq(labels.length,q=>weight(a,r,l.value-1,h,q,k))),
          zmin:0,zmax:1,colorscale:"Viridis",showscale:false,
          hovertemplate:"Head "+(h+1)+"<br>Query %{x}<br>Key %{y}<br>Attention %{z:.6f}<extra></extra>"});
      }
      Plotly.newPlot(plot,traces,layout,{displaylogo:false,responsive:false});

    }
    return draw();
  });
}
headGrid(26, false);
headGrid(45, true);
function wordmap(tokens) {
  let words = [],
    seen = new Map();
  tokens.forEach((t, i) => {
    if (
      t.startsWith("##") &&
      words.length &&
      words.at(-1).ids.at(-1) === i - 1
    ) {
      words.at(-1).text += t.slice(2);
      words.at(-1).ids.push(i);
    } else if (
      t === "[MASK]" ||
      (!t.startsWith("[") && /[\p{L}\p{N}]/u.test(t))
    )
      words.push({ text: t, ids: [i] });
  });
  for (let w of words) {
    let count = (seen.get(w.text) || 0) + 1;
    seen.set(w.text, count);
    w.key = w.text + (count > 1 ? "@" + count : "");
  }
  return words;
}
lazy(28, () => {
  let [c, p] = panel(28),
    s = select(c, "Sentence", names, init),
    pick = select(c, "Clues (choose 1–3)", [], draw);
  pick.multiple = true;
  pick.size = 4;
  let h = select(c, "Head", ["Mean of all heads", ...layers], draw),
    self = check(c, "Show self", draw),
    reset = el(c, "button", "", "Restore clues"),
    words,
    version = 0;
  reset.onclick = init;
  function init() {
    let r = masked[s.selectedIndex];
    words = wordmap(r.tokens);
    pick.replaceChildren(
      ...words
        .filter((w) => w.key !== "[MASK]")
        .map(
          (w) =>
            new Option(
              w.key + " [" + w.ids + "]",
              w.key,
              false,
              r.clues.includes(w.key),
            ),
        ),
    );
    return draw();
  }
  async function draw() {
    let rev = ++version,
      r = masked[s.selectedIndex],
      keys = Array.from(pick.selectedOptions, (o) => o.value),
      a = await att(r);
    if (rev !== version) return;
    wipe(p);
    el(p, "p", "note", r.sentence);
    if (!keys.length || keys.length > 3) {
      el(p, "p", "", "Choose one to three clues.");
      return;
    }
    let grid = el(p, "div", keys.length > 1 ? "split" : ""),
      heads = h.selectedIndex ? [h.selectedIndex - 1] : seq(12);
    let matrices = keys.map((key) => {
      let dest = words.find((w) => w.key === key);
      return seq(12, (l) =>
        words.map((q) =>
          !self.checked && key === q.key
            ? null
            : avg(
                heads.map((head) =>
                  avg(
                    q.ids.map((i) =>
                      sum(dest.ids.map((k) => weight(a, r, l, head, i, k))),
                    ),
                  ),
                ),
              ),
        ),
      );
    });
    let max = Math.max(...matrices.flat(2).filter((x) => x !== null));
    keys.forEach((key, i) =>
      heat(
        grid,
        "To " + key,
        matrices[i],
        words.map((w) => w.key),
        layers,
        { zmin: 0, zmax: max, hoverongaps: false },
      ),
    );
  }
  return init();
});
lazy(34, () => {
  let [c, p] = panel(34),
    s = select(c, "Sentence", names, draw);
  function draw() {
    let r = masked[s.selectedIndex],
      rows = r.readout,
      cols = ["Depth", "logit A", "logit B", "P(A)", "P(B)", "log P gap"];
    wipe(p);
    el(
      p,
      "p",
      "note",
      r.sentence +
        "   ·   A = " +
        r.candidates[0] +
        "   ·   B = " +
        r.candidates[1],
    );
    table(
      p,
      cols,
      rows.map((o) =>
        cols.map((k) => (k === "Depth" ? o[k] : o[k].toPrecision(5))),
      ),
    );
    let mid = layers.map(
        (i) => rows[i - 1]["logit gap"] + rows[i]["attention change"],
      ),
      x = [],
      y = [];
    rows.forEach((r, i) => {
      x.push(i);
      y.push(r["logit gap"]);
      if (i < 12) {
        x.push(i + 0.5);
        y.push(mid[i]);
      }
    });
    chart(
      p,
      "Figure 11. Candidate log odds",
      [
        line(x, y, "", {
          mode: "lines",
          line: { color: "#9ca7ac" },
          showlegend: false,
        }),
        line([0], [y[0]], "Embedding", {
          mode: "markers",
          marker: { symbol: "square", color: "#39434a" },
        }),
        line(
          layers.map((t) => t - 0.5),
          mid,
          "After attention",
          { mode: "markers", marker: { color: "#cd4335", size: 9 } },
        ),
        line(
          layers,
          rows.slice(1).map((o) => o["logit gap"]),
          "After MLP",
          { mode: "markers", marker: { color: "#2468a2", size: 9 } },
        ),
      ],
      {
        xaxis: { title: "Depth", dtick: 1 },
        yaxis: { title: "log P(A) − log P(B)" },
        legend: { orientation: "h" },
      },
    );
    let delta = rows.slice(1).map((o) => o.change);
    chart(
      p,
      "Figure 12. Whole-layer change",
      [
        {
          type: "bar",
          x: layers,
          y: delta,
          marker: { color: delta.map((v) => (v >= 0 ? "#237966" : "#d07c39")) },
        },
      ],
      {
        xaxis: { title: "Layer", dtick: 1 },
        yaxis: { title: "Change in log odds" },
      },
    );
    for (let sign of [1, -1])
      el(
        p,
        "p",
        "note",
        (sign === 1 ? "Largest increases" : "Largest decreases") +
          " · " +
          (seq(12)
            .filter((i) => sign * delta[i] > 0)
            .sort((a, b) => sign * (delta[b] - delta[a]))
            .slice(0, 2)
            .map((i) => "layer " + (i + 1) + " (" + fix(delta[i], 5) + ")")
            .join(", ") || "none"),
      );
  }
  draw();
});
const changes = masked.flatMap((r) =>
  r.readout
    .slice(1)
    .map((o) => ({
      name: r.name,
      l: o.Depth,
      a: o["attention change"],
      m: o["MLP change"],
    })),
);
lazy(38, () => {
  let [c, p] = panel(38),
    s = select(c, "Sentence", names, draw),
    scope = select(c, "Scope", ["Sentence", "Category"], draw);
  function draw() {
    wipe(p);
    const cat = (n) => n.replace(/ \d+$/, ""),
      rows = changes.filter((r) =>
        scope.selectedIndex ? cat(r.name) === cat(s.value) : r.name === s.value,
      ),
      classify = (r) =>
        r.a === 0
          ? "Undefined"
          : r.m === 0
            ? "Zero"
            : r.m / r.a < 0
              ? "Opposition"
              : "Reinforcement";
    let bound =
      1.08 * Math.max(...rows.map((r) => Math.max(abs(r.a), abs(r.m))), 1e-6);
    let traces = ["Opposition", "Reinforcement", "Zero", "Undefined"]
      .map((c, i) => {
        let a = rows.filter((r) => classify(r) === c);
        return line(
          a.map((r) => r.a),
          a.map((r) => r.m),
          c,
          {
            mode: "markers",
            marker: {
              size: 9,
              color: ["#008379", "#c15626", "#677484", "#acb4be"][i],
            },
            text: a.map(
              (r) =>
                r.name +
                " · Layer " +
                r.l +
                " · Ratio " +
                (r.a ? fix(r.m / r.a) : "undefined"),
            ),
          },
        );
      })
      .filter((t) => t.x.length);
    chart(
      p,
      s.value.replace(
        / \d+$/,
        scope.selectedIndex ? "" : s.value.match(/ \d+$/)[0],
      ),
      traces,
      {
        height: 460,
        xaxis: { title: "Attention change", range: [-bound, bound] },
        yaxis: {
          title: "MLP change",
          scaleanchor: "x",
          range: [-bound, bound],
        },
        shapes: [
          {
            type: "line",
            x0: -bound,
            y0: bound,
            x1: bound,
            y1: -bound,
            line: { dash: "dash", color: "#777" },
          },
        ],
      },
    );
  }
  draw();
});
lazy(39, () => {
  let stats = (rows) => {
    let valid = rows.filter((r) => r.a && r.m),
      a = avg(rows.map((r) => r.a)),
      m = avg(rows.map((r) => r.m)),
      cov = sum(rows.map((r) => (r.a - a) * (r.m - m)));
    return [
      fix((100 * valid.filter((r) => r.a * r.m < 0).length) / valid.length, 1) +
        "%",
      fix(sum(rows.map((r) => r.a * r.m)) / sum(rows.map((r) => r.a * r.a)), 3),
      fix(
        cov /
          Math.sqrt(
            sum(rows.map((r) => (r.a - a) ** 2)) *
              sum(rows.map((r) => (r.m - m) ** 2)),
          ),
        3,
      ),
    ];
  };
  table(
    section(39),
    ["Layer", "Opposition rate", "Least-squares slope", "Sample correlation"],
    [
      ...layers.map((l) => [l, ...stats(changes.filter((r) => r.l === l))]),
      ["Overall", ...stats(changes)],
    ],
  );
});
lazy(47, () => {
  let [c, p] = panel(47),
    s = select(c, "Pair", scenarios, draw);
  function draw() {
    wipe(p);
    let [r, u] = conditions.map((k) => getNSP(s.value, k));
    el(
      p,
      "p",
      "note",
      "A: " +
        r.sentence_a +
        " · Related: " +
        r.sentence_b +
        " · Unrelated: " +
        u.sentence_b,
    );
    chart(
      p,
      "Figure 16. NSP logit gap by depth",
      [r, u].map((v) => line(seq(v.gap.length), v.gap, v.condition)),
      {
        xaxis: { title: "Depth", dtick: 1 },
        yaxis: { title: "IsNext − NotNext logit" },
      },
    );
  }
  draw();
});
async function shared(pair) {
  let [r, u] = conditions.map((k) => getNSP(pair, k)),
    [a, b] = await Promise.all([att(r), att(u)]),
    sep = r.tokens.indexOf("[SEP]"),
    labels = r.labels.slice(1, sep + 1);
  let weights = (r, a) =>
    seq(12, (l) =>
      seq(12, (h) => seq(sep, (k) => weight(a, r, l, h, 0, k + 1))),
    );
  let rel = weights(r, a),
    un = weights(u, b),
    diff = rel.map((v, l) =>
      v.map((ks, h) => ks.map((x, k) => x - un[l][h][k])),
    );
  return { labels, rel, un, diff };
}
lazy(49, () => {
  let [c, p] = panel(49),
    s = select(c, "Pair", scenarios, draw),
    rev = 0;
  async function draw() {
    let v = ++rev,
      { diff } = await shared(s.value);
    if (v !== rev) return;
    wipe(p);
    let gap = diff.map((v) => avg(v.map((h) => sum(h.map(abs)))));
    chart(
      p,
      "Figure 17. Absolute attention difference",
      [line(layers, gap, "Difference")],
      {
        xaxis: { title: "Layer", dtick: 1 },
        yaxis: { rangemode: "tozero", title: "Absolute attention difference" },
      },
    );
    let max = Math.max(...gap);
    el(
      p,
      "p",
      "note",
      "Largest gap: layer " + (gap.indexOf(max) + 1) + " (" + fix(max, 5) + ")",
    );
  }
  return draw();
});
lazy(52, () => {
  let [c, p] = panel(52),
    s = select(c, "Pair", scenarios, draw),
    layer = slider(c, "Layer", 12, 1, draw),
    view = select(c, "View", [...conditions, "Difference"], draw),
    rev = 0;
  view.value = "Difference";
  async function draw() {
    let v = ++rev,
      { labels, rel, un, diff } = await shared(s.value);
    if (v !== rev) return;
    wipe(p);
    let mode = view.selectedIndex,
      a = [rel, un, diff][mode][layer.value - 1],
      bound =
        1.05 *
        Math.max(
          ...(mode === 2
            ? diff.flat(2).map(abs)
            : [...rel.flat(2), ...un.flat(2)]),
          1e-8,
        );
    let g = el(p, "div", "grid");
    g.before(el(p,"p","note","Horizontal axis: "+(mode===2?"attention difference":"attention weight")+". Vertical axis: sentence A key."));
    a.forEach((weights, h) =>
      chart(
        g,
        "Head " + (h + 1),
        [
          {
            type: "bar",
            orientation: "h",
            x: weights,
            y: labels,
            marker: {
              color: weights.map((x) => (x < 0 ? "#b26047" : "#28776b")),
            },
          },
        ],
        {
          margin: { l: 68, r: 10, t: 44, b: 46 },
          height: Math.max(220, labels.length * 22 + 70),
          xaxis: { range: [mode === 2 ? -bound : 0, bound] },
          yaxis: { autorange: "reversed" },
        },
      ),
    );
    table(
      p,
      ["Token", ...layers.map((h) => "Head " + h)],
      labels.map((l, i) => [l, ...a.map((h) => fix(h[i], 6))]),
    );
  }
  return draw();
});

