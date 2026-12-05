(function () {
  "use strict";

  var canvas = document.getElementById("park-canvas");
  var context = canvas.getContext("2d");
  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var TAU = Math.PI * 2;

  var scenarios = {
    everyday: {
      name: "Everyday apps",
      cargo: "UI frame + app pages",
      pressure: 31,
      color: "#caf65a",
      accent: "#59bcff",
      message: "A mixed foreground workload with reusable file-backed pages and moderate dirty state."
    },
    build: {
      name: "Parallel build",
      cargo: "Object files + compiler heaps",
      pressure: 66,
      color: "#ff7548",
      accent: "#f6bd57",
      message: "Many compiler processes create a wide CPU working set, temporary files, and dirty heap pages."
    },
    ml: {
      name: "Local GPU / ML",
      cargo: "Weights + activation tiles",
      pressure: 74,
      color: "#aa95ef",
      accent: "#59bcff",
      message: "CPU preparation and GPU execution compete inside one capacity budget; avoiding a second VRAM copy is useful, not magical."
    },
    cold: {
      name: "Cold app reopen",
      cargo: "Faulting code + data pages",
      pressure: 46,
      color: "#59bcff",
      accent: "#caf65a",
      message: "A recently inactive app faults pages back from cached files or storage while rebuilding its hot cache footprint."
    }
  };

  var stops = [
    {
      x: -360,
      y: 120,
      z: 0,
      title: "Workload gate",
      short: "Workload",
      layer: "Virtual address space",
      color: "#e9d8b8",
      deck: "An app starts with addresses, not a private pile of DRAM. Reserving virtual space creates mappings; physical pages become relevant as code and data are touched.",
      watch: "The cargo changes with the workload. First touch can turn a virtual promise into a resident page, while clean file-backed pages may be discarded and read again later. Allocation, residency, and memory footprint are related—but they are not synonyms.",
      note: "A process can reserve a large address range without every byte being resident. When diagnosing memory, ask what is dirty, resident, compressed, shared, or reloadable.",
      refs: [3, 4, 5, 15],
      mechanics: [
        ["VM map", "Each task sees its own virtual address map. Entries describe ranges and connect them to VM objects or backing."],
        ["Page fault", "If a valid mapped page is not resident, the CPU traps into the kernel so macOS can supply it."],
        ["First touch", "Writing often converts a cheap clean or untouched page into dirty memory that must be preserved."]
      ],
      meters: [
        ["Working set", {everyday: 46, build: 82, ml: 69, cold: 38}],
        ["Dirty share", {everyday: 34, build: 71, ml: 58, cold: 22}],
        ["Reloadable", {everyday: 61, build: 37, ml: 26, cold: 78}]
      ],
      check: {
        question: "What does reserving 8 GB of virtual address space prove?",
        options: [
          "That 8 GB of DRAM is immediately occupied",
          "Only that an address range exists; backing and residency depend on use",
          "That the memory can never be compressed"
        ],
        answer: 1,
        feedback: "Correct. A virtual mapping is not the same thing as 8 GB of resident physical pages. Touching, dirtiness, backing, and reclaimability determine the real cost."
      }
    },
    {
      x: -245,
      y: -5,
      z: 0,
      title: "CPU cache terraces",
      short: "CPU caches",
      layer: "Core-local fast path",
      color: "#ff7548",
      deck: "The CPU normally works from registers and small on-chip caches. A load that hits nearby is dramatically cheaper than a trip to package memory.",
      watch: "At this stop the page-sized cargo breaks into cache-line tiles. The core asks its nearest cache first; misses descend the hierarchy. Locality—not just clock speed—decides how often the cart has to travel farther.",
      note: "VM pages and cache lines solve different problems and have different sizes. Portable software should query architectural values rather than hard-code them.",
      refs: [7, 10],
      mechanics: [
        ["L1", "The smallest and nearest instruction/data caches feed a core with very low access latency."],
        ["L2", "A larger cache catches more misses before traffic reaches shared on-chip cache or DRAM."],
        ["Coherence", "Hardware tracks cached copies so cores can observe a valid view, but synchronization still matters to software."]
      ],
      meters: [
        ["Locality", {everyday: 81, build: 63, ml: 44, cold: 29}],
        ["Core demand", {everyday: 39, build: 94, ml: 57, cold: 62}],
        ["Miss traffic", {everyday: 22, build: 67, ml: 53, cold: 84}]
      ],
      check: {
        question: "For a hot CPU load, which successful lookup is usually cheapest?",
        options: [
          "An L1 cache hit",
          "A DRAM read",
          "A swap-in from the SSD"
        ],
        answer: 0,
        feedback: "Correct. The hierarchy trades tiny nearby capacity for speed; a hit in a core-local cache avoids the much longer path to DRAM or storage."
      }
    },
    {
      x: -85,
      y: -72,
      z: 0,
      title: "Shared cache crossing",
      short: "On-chip cache",
      layer: "System-level cache",
      color: "#caf65a",
      deck: "Apple SoCs place more cache capacity between individual compute clusters and DRAM. This shared on-chip checkpoint can absorb traffic from several engines.",
      watch: "Tiles that miss a core cache arrive here before the memory reservoir. Reuse at this level reduces package-memory traffic. The park leaves exact capacities and policies blank because they vary across M-series designs and are not a stable software contract.",
      note: "Treat this stop as a hierarchy concept, not a floor plan. Its distance means farther than core-local cache and nearer than DRAM—not a published die coordinate.",
      refs: [7, 10],
      mechanics: [
        ["Shared reach", "Multiple cores or engines can benefit from a larger common cache rather than duplicating every fetched line."],
        ["Bandwidth relief", "A hit here avoids consuming DRAM bandwidth, which matters when CPU and GPU are busy together."],
        ["Not storage", "Cache is managed hardware state. It is not extra user-selectable memory and cannot hold the entire working set."]
      ],
      meters: [
        ["Cross-core reuse", {everyday: 64, build: 72, ml: 48, cold: 33}],
        ["Cache utility", {everyday: 73, build: 68, ml: 57, cold: 41}],
        ["DRAM relief", {everyday: 59, build: 53, ml: 36, cold: 28}]
      ],
      check: {
        question: "Is the shared on-chip cache additional RAM that apps can allocate?",
        options: [
          "Yes, macOS reports it as free memory",
          "Only when the GPU is idle",
          "No, hardware fills and evicts it as part of the cache hierarchy"
        ],
        answer: 2,
        feedback: "Correct. Cache can save a trip to DRAM, but software does not allocate it as a separate durable pool."
      }
    },
    {
      x: 75,
      y: 25,
      z: 0,
      title: "Unified memory reservoir",
      short: "Unified memory",
      layer: "Package DRAM",
      color: "#59bcff",
      deck: "CPU, GPU, and other SoC engines draw from one physical memory pool. That removes the mandatory CPU-RAM-to-VRAM split found in a discrete-GPU design.",
      watch: "The same blue bank can back work seen by both CPU and GPU. A producer can hand off a shared resource without first maintaining a second full copy in separate VRAM. Capacity and bandwidth, however, are still finite and shared.",
      note: "Unified describes the physical pool and addressing model. It does not mean every access is equally fast, every resource is automatically coherent at every instant, or every API copy disappears.",
      refs: [7, 8, 9],
      mechanics: [
        ["One capacity budget", "Graphics, apps, kernel allocations, caches, and other users all consume the configured package memory."],
        ["Fewer copies", "Shared resources can avoid moving the same bulk data between separate system RAM and discrete VRAM pools."],
        ["Resource modes", "Metal still exposes shared, private, and memoryless choices because placement, access, and lifetime policy matter."]
      ],
      meters: [
        ["Pool demand", {everyday: 45, build: 76, ml: 91, cold: 52}],
        ["CPU share", {everyday: 69, build: 92, ml: 48, cold: 72}],
        ["GPU share", {everyday: 28, build: 18, ml: 96, cold: 21}]
      ],
      check: {
        question: "What is the safest claim about unified memory?",
        options: [
          "It can reduce redundant CPU-to-GPU copies, while resource and synchronization rules still apply",
          "It makes caches unnecessary",
          "It gives the GPU unlimited memory"
        ],
        answer: 0,
        feedback: "Correct. Shared physical memory removes a major copy boundary, but finite capacity, cache behavior, resource modes, and ordering are still real."
      }
    },
    {
      x: 235,
      y: -68,
      z: 0,
      title: "GPU workfield",
      short: "GPU",
      layer: "Parallel compute",
      color: "#aa95ef",
      deck: "The GPU consumes wide batches of graphics or compute work. On Apple silicon, its resources can live in the same physical pool the CPU used to prepare them.",
      watch: "The cargo becomes a tiled buffer. CPU work prepares commands and data; GPU lanes consume many elements in parallel. Private resources may favor GPU access, while shared resources favor direct CPU visibility. Command boundaries coordinate the handoff.",
      note: "Zero-copy is an optimization pattern, not a universal promise. Formats, staging, synchronization, and API storage modes can still require movement or transitions.",
      refs: [6, 7, 9],
      mechanics: [
        ["Parallel lanes", "GPU throughput comes from applying similar work across many data elements, not from replacing the CPU's latency-oriented role."],
        ["Same pool", "A buffer need not have a duplicate full-time home in separate VRAM just so both processors can use it."],
        ["Ordered handoff", "Sharing bytes does not remove hazards. The consumer must wait until the producer has finished the relevant writes."]
      ],
      meters: [
        ["GPU occupancy", {everyday: 31, build: 17, ml: 96, cold: 24}],
        ["Shared reuse", {everyday: 57, build: 22, ml: 88, cold: 31}],
        ["Sync demand", {everyday: 43, build: 29, ml: 79, cold: 35}]
      ],
      check: {
        question: "If CPU and GPU see the same physical buffer, can they safely write it at the same time without coordination?",
        options: [
          "Yes, unified memory resolves every race",
          "No, ownership and ordering still have to be synchronized",
          "Yes, but only above 16 GB"
        ],
        answer: 1,
        feedback: "Correct. Shared visibility is not automatic race prevention. Commands, fences, events, and API rules still establish when results are ready."
      }
    },
    {
      x: 315,
      y: 92,
      z: 0,
      title: "Compression yard",
      short: "Compression",
      layer: "Memory pressure response",
      color: "#f6bd57",
      deck: "When useful demand grows, macOS can reclaim clean data and compress inactive memory before relying more heavily on storage.",
      watch: "Inactive dirty pages are packed into denser in-RAM segments. That costs CPU work and the compressed bytes still occupy RAM, but it can preserve more logical content per physical byte and avoid an immediate SSD round trip.",
      note: "Compression is not free capacity. High compression plus rising swap and yellow or red pressure is evidence of stress; a small compressed value during responsive use can be routine.",
      refs: [1, 5, 6, 12, 14],
      mechanics: [
        ["Reclaim first", "Clean file-backed and purgeable content may be discarded because it can be recreated or read again."],
        ["Pack dirty state", "The compressor preserves inactive content that cannot simply be dropped, storing it more densely in RAM."],
        ["Thrash guard", "XNU tracks limits and compressor activity; excessive churn can make apparent capacity expensive."]
      ],
      meters: [
        ["Reclaimable", {everyday: 62, build: 36, ml: 31, cold: 79}],
        ["Compression", {everyday: 24, build: 73, ml: 78, cold: 42}],
        ["CPU overhead", {everyday: 16, build: 61, ml: 49, cold: 34}]
      ],
      check: {
        question: "Where does compressed memory live before it is swapped out?",
        options: [
          "Only on the SSD",
          "Inside the CPU caches",
          "In RAM, in a denser encoded form"
        ],
        answer: 2,
        feedback: "Correct. Compression increases effective capacity by spending CPU time and some RAM to store inactive content more densely."
      }
    },
    {
      x: 235,
      y: 238,
      z: 0,
      title: "Swap quay",
      short: "SSD swap",
      layer: "Backing store",
      color: "#ef6258",
      deck: "If reclaim and compression are not enough, inactive state can move to swap files on SSD. This extends survivable capacity, but storage is far slower than DRAM.",
      watch: "The red branch becomes brighter as the scenario's pressure rises. A later access faults the needed content back toward RAM, and active churn between RAM and storage is where responsiveness can collapse.",
      note: "A nonzero swap number is history, not a verdict. Diagnose sustained pressure, swap rate, stalls, and the workload you care about—not a single counter in isolation.",
      refs: [1, 3, 6, 11, 13],
      mechanics: [
        ["Page-out", "Inactive compressed segments or pages gain backing in swap so scarce physical memory can serve hotter work."],
        ["Fault-in", "Touching absent data forces the VM system to recover it before the instruction can continue."],
        ["Latency cliff", "SSD bandwidth is valuable, but random fault-driven access remains orders of hierarchy away from an on-chip hit."]
      ],
      meters: [
        ["Swap tendency", {everyday: 9, build: 68, ml: 81, cold: 47}],
        ["Fault-in rate", {everyday: 12, build: 49, ml: 61, cold: 91}],
        ["Stall risk", {everyday: 8, build: 63, ml: 79, cold: 58}]
      ],
      check: {
        question: "What happens when an app touches data that is currently only in swap?",
        options: [
          "The CPU uses it directly from SSD as if it were L1",
          "A fault causes macOS to recover the data before execution can continue",
          "The app permanently loses the data"
        ],
        answer: 1,
        feedback: "Correct. The access cannot complete until the VM system makes the needed content resident again, which is why active swap churn can feel slow."
      }
    },
    {
      x: 30,
      y: 258,
      z: 0,
      title: "Pressure lookout",
      short: "Diagnosis",
      layer: "Activity Monitor",
      color: "#7be28f",
      deck: "The useful question is not 'How much RAM is used?' It is whether macOS can satisfy the workload without costly, sustained reclaim and swap behavior.",
      watch: "The lookout combines the route into a pressure signal. Green can coexist with high used memory because caches make otherwise idle capacity useful. Yellow or red, rising swap activity, and visible stalls make a stronger sizing case.",
      note: "Buy memory for the workload you need to keep responsive—especially large GPU models, media, VMs, builds, or many concurrent apps. Unified capacity is fixed at purchase on current Apple silicon Macs.",
      refs: [1, 2, 11],
      mechanics: [
        ["Composite signal", "Apple says pressure reflects free memory, swap rate, wired memory, and file-cached memory—not merely one used total."],
        ["Workload evidence", "Watch the graph while doing the real task. Idle screenshots and synthetic allocations answer different questions."],
        ["Capacity decision", "Sustained yellow or red pressure plus slowdowns is more actionable than the existence of cached, compressed, or swapped bytes alone."]
      ],
      meters: [
        ["Responsiveness", {everyday: 94, build: 61, ml: 46, cold: 72}],
        ["Pressure", {everyday: 31, build: 66, ml: 74, cold: 46}],
        ["Headroom", {everyday: 69, build: 34, ml: 26, cold: 54}]
      ],
      check: {
        question: "Your Mac shows high used memory, green pressure, and no slowdown. What is the best first conclusion?",
        options: [
          "The memory system is using capacity productively; used memory alone does not prove a shortage",
          "The SSD has failed",
          "Every cached file should be manually purged"
        ],
        answer: 0,
        feedback: "Correct. macOS deliberately uses available capacity for active work and caches. Pressure and observed responsiveness provide the more useful diagnosis."
      }
    }
  ];

  var elements = {
    seen: document.getElementById("seen-count"),
    pressure: document.getElementById("pressure-value"),
    cargo: document.getElementById("cargo-label"),
    play: document.getElementById("play-toggle"),
    playLabel: document.getElementById("play-label"),
    step: document.getElementById("step-button"),
    restart: document.getElementById("restart-button"),
    scenario: document.getElementById("scenario-select"),
    follow: document.getElementById("follow-toggle"),
    signs: document.getElementById("signs-toggle"),
    guideToggle: document.getElementById("guide-toggle"),
    mobileHandle: document.getElementById("mobile-guide-handle"),
    mobileStop: document.getElementById("mobile-stop-label"),
    zoomIn: document.getElementById("zoom-in"),
    zoomOut: document.getElementById("zoom-out"),
    zoomFit: document.getElementById("zoom-fit"),
    tip: document.getElementById("canvas-tip"),
    stopNumber: document.getElementById("stop-number"),
    stopLayer: document.getElementById("stop-layer"),
    stopStatus: document.getElementById("stop-status"),
    guideTitle: document.getElementById("guide-title"),
    deck: document.getElementById("stop-deck"),
    citations: document.getElementById("citation-row"),
    watch: document.getElementById("watch-copy"),
    meters: document.getElementById("meter-group"),
    mechanics: document.getElementById("mechanic-list"),
    note: document.getElementById("note-copy"),
    checkStatus: document.getElementById("check-status"),
    question: document.getElementById("check-question"),
    options: document.getElementById("check-options"),
    feedback: document.getElementById("check-feedback"),
    pips: document.getElementById("stop-pips"),
    progressFill: document.getElementById("guide-progress-fill"),
    routeProgress: document.getElementById("route-progress"),
    previous: document.getElementById("previous-stop"),
    next: document.getElementById("next-stop"),
    about: document.getElementById("about-dialog"),
    openAbout: document.getElementById("open-about"),
    closeAbout: document.getElementById("close-about")
  };

  var state = {
    width: 0,
    height: 0,
    dpr: 1,
    baseScale: 1,
    zoom: 1,
    cameraX: 0,
    cameraY: 65,
    currentStop: 0,
    guideStop: 0,
    phase: "dwell",
    phaseTime: 0,
    dwellDuration: 8,
    travelDuration: 4.4,
    playing: !reducedMotion,
    speed: 1,
    scenario: "everyday",
    follow: true,
    signs: true,
    guideOpen: window.innerWidth > 820,
    simTime: 0,
    visited: {},
    answers: {},
    lastFrame: 0,
    pointer: null,
    hitAreas: [],
    hoveredStop: -1
  };

  state.visited[0] = true;

  function safeLoad() {
    try {
      var saved = JSON.parse(localStorage.getItem("learn-mac-memory-state-v1") || "{}");
      if (saved.visited && typeof saved.visited === "object") {
        state.visited = saved.visited;
        state.visited[0] = true;
      }
      if (saved.answers && typeof saved.answers === "object") {
        state.answers = saved.answers;
      }
      if (scenarios[saved.scenario]) {
        state.scenario = saved.scenario;
      }
      if (typeof saved.signs === "boolean") {
        state.signs = saved.signs;
      }
    } catch (error) {
      return;
    }
  }

  function safeSave() {
    try {
      localStorage.setItem("learn-mac-memory-state-v1", JSON.stringify({
        visited: state.visited,
        answers: state.answers,
        scenario: state.scenario,
        signs: state.signs
      }));
    } catch (error) {
      return;
    }
  }

  function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
  }

  function mix(a, b, amount) {
    return a + (b - a) * amount;
  }

  function padded(value) {
    return String(value + 1).padStart(2, "0");
  }

  function roundedRect(ctx, x, y, width, height, radius) {
    var r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
  }

  function polygon(points, fill, stroke, lineWidth) {
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    for (var i = 1; i < points.length; i += 1) {
      context.lineTo(points[i].x, points[i].y);
    }
    context.closePath();
    if (fill) {
      context.fillStyle = fill;
      context.fill();
    }
    if (stroke) {
      context.strokeStyle = stroke;
      context.lineWidth = lineWidth || 1;
      context.stroke();
    }
  }

  function project(x, y, z) {
    var scale = state.baseScale * state.zoom;
    var relativeX = x - state.cameraX;
    var relativeY = y - state.cameraY;
    return {
      x: state.width * 0.5 + (relativeX - relativeY) * 0.82 * scale,
      y: state.height * 0.45 + (relativeX + relativeY) * 0.41 * scale - (z || 0) * scale
    };
  }

  function drawBlock(x, y, width, depth, height, colors, stroke) {
    var halfW = width / 2;
    var halfD = depth / 2;
    var groundA = project(x - halfW, y - halfD, 0);
    var groundB = project(x + halfW, y - halfD, 0);
    var groundC = project(x + halfW, y + halfD, 0);
    var groundD = project(x - halfW, y + halfD, 0);
    var topA = project(x - halfW, y - halfD, height);
    var topB = project(x + halfW, y - halfD, height);
    var topC = project(x + halfW, y + halfD, height);
    var topD = project(x - halfW, y + halfD, height);
    var edge = stroke || "rgba(11,16,12,0.7)";

    polygon([topD, topC, groundC, groundD], colors.front, edge, 0.8);
    polygon([topB, topC, groundC, groundB], colors.side, edge, 0.8);
    polygon([topA, topB, topC, topD], colors.top, edge, 0.9);

    return {topA: topA, topB: topB, topC: topC, topD: topD, groundA: groundA, groundB: groundB, groundC: groundC, groundD: groundD};
  }

  function drawPlatform(stop, width, depth, color) {
    var point = project(stop.x, stop.y, 0);
    context.save();
    context.globalAlpha = 0.16;
    context.fillStyle = color;
    context.beginPath();
    context.ellipse(point.x, point.y + 14 * state.baseScale * state.zoom, width * state.baseScale * state.zoom * 0.66, depth * state.baseScale * state.zoom * 0.34, 0, 0, TAU);
    context.fill();
    context.restore();
    drawBlock(stop.x, stop.y, width, depth, 5, {top: "#2b372e", front: "#18221c", side: "#202c24"}, "rgba(255,250,240,0.1)");
  }

  function pathPoint() {
    var start = stops[state.currentStop];
    if (state.phase === "dwell") {
      return {x: start.x, y: start.y, progress: 0};
    }
    var nextIndex = (state.currentStop + 1) % stops.length;
    var end = stops[nextIndex];
    var amount = clamp(state.phaseTime / state.travelDuration, 0, 1);
    var eased = amount * amount * (3 - 2 * amount);
    return {
      x: mix(start.x, end.x, eased),
      y: mix(start.y, end.y, eased),
      progress: amount
    };
  }

  function routePercent() {
    if (state.currentStop === stops.length - 1 && state.phase === "dwell") {
      return 100;
    }
    var leg = state.currentStop;
    var fraction = state.phase === "travel" ? clamp(state.phaseTime / state.travelDuration, 0, 1) : 0;
    return clamp(((leg + fraction) / (stops.length - 1)) * 100, 0, 100);
  }

  function pressureNow() {
    var base = scenarios[state.scenario].pressure;
    if (state.currentStop === 5) {
      base += state.scenario === "everyday" ? 2 : 5;
    }
    if (state.currentStop === 6) {
      base += state.scenario === "everyday" ? 1 : 8;
    }
    return clamp(base, 0, 96);
  }

  function setButtonActive(button, active) {
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
  }

  function setPlaying(playing) {
    state.playing = playing;
    elements.play.classList.toggle("paused", !playing);
    elements.playLabel.textContent = playing ? "Pause" : "Play";
    elements.play.setAttribute("aria-label", playing ? "Pause tour" : "Play tour");
    elements.stopStatus.textContent = playing ? (state.phase === "dwell" ? "Now at this stop" : "Cart in transit") : "Tour paused";
  }

  function setGuideOpen(open) {
    state.guideOpen = open;
    document.body.classList.toggle("guide-closed", !open);
    elements.guideToggle.setAttribute("aria-expanded", open ? "true" : "false");
    elements.mobileHandle.setAttribute("aria-expanded", open ? "true" : "false");
    var wide = elements.guideToggle.querySelector(".button-wide");
    if (wide) {
      wide.textContent = open ? "Hide guide" : "Show guide";
    }
    window.setTimeout(resizeCanvas, 230);
  }

  function visit(index) {
    state.visited[index] = true;
    safeSave();
    renderPips();
  }

  function jumpToStop(index, pause) {
    var normalized = (index + stops.length) % stops.length;
    state.currentStop = normalized;
    state.guideStop = normalized;
    state.phase = "dwell";
    state.phaseTime = 0;
    visit(normalized);
    renderGuide(normalized);
    if (pause) {
      setPlaying(false);
    }
    if (state.follow) {
      state.cameraX = stops[normalized].x * 0.16;
      state.cameraY = 65 + stops[normalized].y * 0.1;
    }
  }

  function advanceStop() {
    setPlaying(false);
    jumpToStop(state.currentStop + 1, true);
  }

  function restartTour() {
    state.currentStop = 0;
    state.guideStop = 0;
    state.phase = "dwell";
    state.phaseTime = 0;
    state.simTime = 0;
    fitRoute();
    visit(0);
    renderGuide(0);
    setPlaying(!reducedMotion);
  }

  function renderPips() {
    elements.pips.textContent = "";
    for (var i = 0; i < stops.length; i += 1) {
      var button = document.createElement("button");
      button.type = "button";
      button.dataset.stop = String(i);
      button.classList.toggle("visited", Boolean(state.visited[i]));
      button.classList.toggle("active", i === state.guideStop);
      button.setAttribute("aria-label", "Stop " + padded(i) + ": " + stops[i].title);
      button.setAttribute("aria-current", i === state.guideStop ? "step" : "false");
      elements.pips.appendChild(button);
    }
  }

  function openDossier(sourceNumber) {
    if (typeof elements.about.showModal === "function") {
      if (!elements.about.open) {
        elements.about.showModal();
      }
    } else {
      elements.about.setAttribute("open", "");
    }

    var oldTarget = elements.about.querySelector(".target-source");
    if (oldTarget) {
      oldTarget.classList.remove("target-source");
    }

    if (sourceNumber) {
      window.setTimeout(function () {
        var target = document.getElementById("source-" + String(sourceNumber));
        if (target) {
          target.classList.add("target-source");
          target.scrollIntoView({block: "center"});
        }
      }, 60);
    }
  }

  function closeDossier() {
    if (typeof elements.about.close === "function") {
      elements.about.close();
    } else {
      elements.about.removeAttribute("open");
    }
  }

  function renderCitations(stop) {
    elements.citations.textContent = "";
    stop.refs.forEach(function (reference) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "citation-button";
      button.textContent = "[" + String(reference) + "] source";
      button.setAttribute("aria-label", "Open source " + String(reference));
      button.addEventListener("click", function () {
        openDossier(reference);
      });
      elements.citations.appendChild(button);
    });
  }

  function renderMeters(stop) {
    elements.meters.textContent = "";
    stop.meters.forEach(function (meter, index) {
      var row = document.createElement("div");
      var label = document.createElement("span");
      var track = document.createElement("div");
      var fill = document.createElement("i");
      var value = document.createElement("b");
      var amount = meter[1][state.scenario];

      row.className = "meter-row";
      row.dataset.meter = String(index);
      label.textContent = meter[0];
      track.className = "meter-track";
      fill.style.width = String(amount) + "%";
      track.appendChild(fill);
      value.textContent = String(amount);
      row.appendChild(label);
      row.appendChild(track);
      row.appendChild(value);
      elements.meters.appendChild(row);
    });
  }

  function renderMechanics(stop) {
    elements.mechanics.textContent = "";
    stop.mechanics.forEach(function (mechanic, index) {
      var item = document.createElement("article");
      var number = document.createElement("b");
      var copy = document.createElement("div");
      var title = document.createElement("h3");
      var description = document.createElement("p");

      item.className = "mechanic";
      number.textContent = String(index + 1);
      title.textContent = mechanic[0];
      description.textContent = mechanic[1];
      copy.appendChild(title);
      copy.appendChild(description);
      item.appendChild(number);
      item.appendChild(copy);
      elements.mechanics.appendChild(item);
    });
  }

  function answerQuestion(index, selected) {
    var stop = stops[index];
    var correct = selected === stop.check.answer;
    if (correct) {
      state.answers[index] = selected;
      safeSave();
    }

    var buttons = elements.options.querySelectorAll(".check-option");
    buttons.forEach(function (button, buttonIndex) {
      button.classList.toggle("correct", buttonIndex === stop.check.answer && correct);
      button.classList.toggle("wrong", buttonIndex === selected && !correct);
    });

    elements.checkStatus.textContent = correct ? "Correct" : "Try again";
    elements.checkStatus.classList.toggle("correct", correct);
    elements.feedback.hidden = false;
    elements.feedback.textContent = correct ? stop.check.feedback : "Not quite. Trace what the stop is modeling, then choose again.";
    elements.feedback.focus({preventScroll: true});
  }

  function renderCheck(index) {
    var stop = stops[index];
    var savedAnswer = state.answers[index];
    var alreadyCorrect = Number(savedAnswer) === stop.check.answer;

    elements.question.textContent = stop.check.question;
    elements.options.textContent = "";
    elements.feedback.hidden = !alreadyCorrect;
    elements.feedback.textContent = alreadyCorrect ? stop.check.feedback : "";
    elements.checkStatus.textContent = alreadyCorrect ? "Correct" : "Unanswered";
    elements.checkStatus.classList.toggle("correct", alreadyCorrect);

    stop.check.options.forEach(function (option, optionIndex) {
      var button = document.createElement("button");
      var letter = document.createElement("b");
      var textNode = document.createElement("span");
      button.type = "button";
      button.className = "check-option";
      if (alreadyCorrect && optionIndex === stop.check.answer) {
        button.classList.add("correct");
      }
      letter.textContent = String.fromCharCode(65 + optionIndex);
      textNode.textContent = option;
      button.appendChild(letter);
      button.appendChild(textNode);
      button.addEventListener("click", function () {
        answerQuestion(index, optionIndex);
      });
      elements.options.appendChild(button);
    });
  }

  function renderGuide(index) {
    var stop = stops[index];
    state.guideStop = index;
    elements.stopNumber.textContent = "Stop " + padded(index) + " / " + padded(stops.length - 1);
    elements.stopLayer.textContent = stop.layer;
    elements.guideTitle.textContent = stop.title;
    elements.deck.textContent = stop.deck;
    elements.watch.textContent = stop.watch + " The meters are comparative model indices, not hardware measurements.";
    elements.note.textContent = stop.note;
    elements.mobileStop.textContent = padded(index) + " · " + stop.title;
    elements.progressFill.style.width = String((index / (stops.length - 1)) * 100) + "%";
    elements.stopStatus.textContent = state.playing ? (index === state.currentStop ? "Now at this stop" : "Inspecting the route") : "Tour paused";
    renderCitations(stop);
    renderMeters(stop);
    renderMechanics(stop);
    renderCheck(index);
    renderPips();
  }

  function updateMetersForScenario() {
    renderMeters(stops[state.guideStop]);
  }

  function updateLiveUI() {
    var pressure = Math.round(pressureNow());
    var band = pressure < 50 ? "Green" : pressure < 75 ? "Yellow" : "Red";
    var visitedCount = Object.keys(state.visited).filter(function (key) {
      return state.visited[key];
    }).length;
    elements.seen.textContent = String(visitedCount);
    elements.pressure.textContent = band + " · " + String(pressure) + "%";
    elements.pressure.className = "pressure-" + band.toLowerCase();
    elements.cargo.textContent = scenarios[state.scenario].cargo;
    elements.routeProgress.textContent = String(Math.round(routePercent())) + "%";
  }

  function resizeCanvas() {
    var bounds = canvas.getBoundingClientRect();
    state.dpr = Math.min(window.devicePixelRatio || 1, 2);
    state.width = Math.max(1, bounds.width);
    state.height = Math.max(1, bounds.height);
    state.baseScale = Math.min(state.width / 930, state.height / 650);
    canvas.width = Math.round(state.width * state.dpr);
    canvas.height = Math.round(state.height * state.dpr);
    context.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    draw();
  }

  function fitRoute() {
    state.zoom = state.width < 600 ? 0.88 : 1;
    state.cameraX = 0;
    state.cameraY = 70;
    state.follow = true;
    setButtonActive(elements.follow, true);
  }

  function setZoom(value) {
    state.zoom = clamp(value, 0.55, 1.8);
    state.follow = false;
    setButtonActive(elements.follow, false);
  }

  function drawGround() {
    var x;
    var y;
    var start;
    var end;
    context.save();
    context.strokeStyle = "rgba(226,240,229,0.06)";
    context.lineWidth = 1;
    for (x = -520; x <= 520; x += 50) {
      start = project(x, -380, 0);
      end = project(x, 390, 0);
      context.beginPath();
      context.moveTo(start.x, start.y);
      context.lineTo(end.x, end.y);
      context.stroke();
    }
    for (y = -380; y <= 390; y += 50) {
      start = project(-520, y, 0);
      end = project(520, y, 0);
      context.beginPath();
      context.moveTo(start.x, start.y);
      context.lineTo(end.x, end.y);
      context.stroke();
    }

    var bounds = [
      project(-490, -320, 0),
      project(480, -320, 0),
      project(480, 355, 0),
      project(-490, 355, 0)
    ];
    context.globalAlpha = 0.24;
    polygon(bounds, "rgba(52,72,58,0.25)", "rgba(202,246,90,0.17)", 1);
    context.restore();

    drawTerrainPatch(-280, -150, 220, 120, "#213128");
    drawTerrainPatch(170, -135, 260, 120, "#222d28");
    drawTerrainPatch(265, 185, 200, 145, "#1a2927");
    drawTerrainPatch(-90, 275, 250, 90, "#273128");
  }

  function drawTerrainPatch(x, y, width, depth, color) {
    var points = [
      project(x - width / 2, y - depth / 2, 0.3),
      project(x + width / 2, y - depth / 2, 0.3),
      project(x + width / 2, y + depth / 2, 0.3),
      project(x - width / 2, y + depth / 2, 0.3)
    ];
    polygon(points, color, "rgba(255,250,240,0.04)", 1);
  }

  function drawRoute() {
    var path = [];
    for (var i = 0; i < stops.length; i += 1) {
      path.push(project(stops[i].x, stops[i].y, 3));
    }

    context.save();
    context.lineJoin = "round";
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(path[0].x, path[0].y);
    for (var j = 1; j < path.length; j += 1) {
      context.lineTo(path[j].x, path[j].y);
    }
    context.strokeStyle = "rgba(5,9,6,0.75)";
    context.lineWidth = 15 * state.baseScale * state.zoom;
    context.stroke();
    context.strokeStyle = "rgba(231,239,225,0.38)";
    context.lineWidth = 8 * state.baseScale * state.zoom;
    context.stroke();
    context.setLineDash([9 * state.baseScale * state.zoom, 8 * state.baseScale * state.zoom]);
    context.lineDashOffset = state.playing ? -state.simTime * 12 : -state.simTime * 12;
    context.strokeStyle = "rgba(202,246,90,0.66)";
    context.lineWidth = 2 * state.baseScale * state.zoom;
    context.stroke();
    context.setLineDash([]);

    var pressureStart = path[5];
    context.beginPath();
    context.moveTo(pressureStart.x, pressureStart.y);
    context.lineTo(path[6].x, path[6].y);
    context.strokeStyle = "rgba(239,98,88," + String(0.18 + pressureNow() / 150) + ")";
    context.lineWidth = 4 * state.baseScale * state.zoom;
    context.stroke();
    context.restore();
  }

  function drawTrees() {
    var trees = [
      [-425, -90, 16], [-375, -145, 20], [-315, -190, 13], [-180, 175, 15],
      [-120, 210, 11], [10, -185, 15], [80, -210, 20], [150, -185, 12],
      [350, -25, 16], [405, 55, 12], [380, 160, 18], [135, 330, 13],
      [-35, 340, 17], [-190, 315, 12], [-325, 270, 18], [-420, 220, 13]
    ];
    trees.sort(function (a, b) {
      return a[0] + a[1] - b[0] - b[1];
    });
    trees.forEach(function (tree) {
      var trunk = project(tree[0], tree[1], 0);
      var crown = project(tree[0], tree[1], tree[2]);
      context.strokeStyle = "rgba(13,19,14,0.85)";
      context.lineWidth = 2 * state.baseScale * state.zoom;
      context.beginPath();
      context.moveTo(trunk.x, trunk.y);
      context.lineTo(crown.x, crown.y);
      context.stroke();
      context.fillStyle = "#54725b";
      context.beginPath();
      context.arc(crown.x, crown.y, tree[2] * 0.47 * state.baseScale * state.zoom, 0, TAU);
      context.fill();
      context.strokeStyle = "rgba(9,14,10,0.6)";
      context.lineWidth = 0.8;
      context.stroke();
    });
  }

  function drawStopRing(stop, index) {
    var point = project(stop.x, stop.y, 2);
    var active = index === state.currentStop;
    var selected = index === state.guideStop;
    var pulse = 1 + Math.sin(state.simTime * 2.2) * 0.08;
    context.save();
    context.beginPath();
    context.ellipse(point.x, point.y, 58 * state.baseScale * state.zoom * (active ? pulse : 1), 29 * state.baseScale * state.zoom * (active ? pulse : 1), 0, 0, TAU);
    context.strokeStyle = active ? "rgba(202,246,90,0.78)" : selected ? "rgba(255,117,72,0.65)" : "rgba(255,250,240,0.1)";
    context.lineWidth = (active ? 2 : 1) * state.baseScale * state.zoom;
    if (!active) {
      context.setLineDash([4, 5]);
    }
    context.stroke();
    context.restore();
  }

  function drawWorkload(stop) {
    drawPlatform(stop, 115, 90, stop.color);
    drawBlock(stop.x, stop.y, 76, 58, 44, {top: "#ead9b8", front: "#b69c77", side: "#cfb991"});
    for (var i = 0; i < 4; i += 1) {
      drawBlock(stop.x - 24 + i * 16, stop.y - 8, 9, 28, 23 + i * 3, {top: "#fff4df", front: "#b6a990", side: "#d8cbb5"}, "rgba(25,31,26,0.5)");
    }
    var door = project(stop.x + 10, stop.y + 29.5, 19);
    context.fillStyle = "#172019";
    context.fillRect(door.x - 5, door.y - 11, 10, 16);
  }

  function drawCPU(stop) {
    drawPlatform(stop, 140, 116, stop.color);
    drawBlock(stop.x, stop.y, 115, 90, 14, {top: "#9b3e27", front: "#64291f", side: "#7b3124"});
    var offsets = [[-27, -20], [27, -20], [-27, 20], [27, 20]];
    offsets.forEach(function (offset, index) {
      var height = index % 2 === 0 ? 26 : 21;
      drawBlock(stop.x + offset[0], stop.y + offset[1], 35, 27, height, {top: "#ff895f", front: "#ad3f28", side: "#d75838"});
      var light = project(stop.x + offset[0], stop.y + offset[1], height + 1);
      context.fillStyle = index === Math.floor(state.simTime * 2) % 4 ? "#caf65a" : "rgba(255,250,240,0.3)";
      context.fillRect(light.x - 3, light.y - 2, 6, 3);
    });
  }

  function drawSharedCache(stop) {
    drawPlatform(stop, 150, 105, stop.color);
    drawBlock(stop.x, stop.y, 122, 72, 34, {top: "#c9f15b", front: "#6f8c32", side: "#94b944"});
    for (var i = -2; i <= 2; i += 1) {
      drawBlock(stop.x + i * 21, stop.y, 9, 55, 39, {top: "#eefdb7", front: "#879e50", side: "#afca70"}, "rgba(24,32,25,0.48)");
    }
  }

  function drawMemory(stop) {
    drawPlatform(stop, 170, 136, stop.color);
    drawBlock(stop.x, stop.y, 142, 110, 10, {top: "#285f82", front: "#183b54", side: "#204d6b"});
    var banks = [-43, 0, 43];
    banks.forEach(function (offset, index) {
      drawBlock(stop.x + offset, stop.y, 28, 86, 35 + index * 4, {top: "#75caff", front: "#27698d", side: "#3f92bd"});
      for (var row = -1; row <= 1; row += 1) {
        var light = project(stop.x + offset, stop.y + row * 20, 39 + index * 4);
        context.fillStyle = (Math.floor(state.simTime * 2 + index + row) % 4 === 0) ? "#caf65a" : "rgba(225,246,255,0.38)";
        context.fillRect(light.x - 2, light.y - 1, 5, 2);
      }
    });
    drawBlock(stop.x - 69, stop.y, 12, 92, 23, {top: "#d9f3ff", front: "#668da2", side: "#98bfd2"});
  }

  function drawGPU(stop) {
    drawPlatform(stop, 148, 126, stop.color);
    drawBlock(stop.x, stop.y, 120, 98, 13, {top: "#624e93", front: "#352850", side: "#4b3a70"});
    for (var row = -1; row <= 1; row += 1) {
      for (var column = -1; column <= 1; column += 1) {
        var active = (row * 3 + column + Math.floor(state.simTime * 4)) % 3 === 0;
        drawBlock(stop.x + column * 31, stop.y + row * 24, 22, 16, 24, {
          top: active ? "#d6c9ff" : "#aa95ef",
          front: "#594678",
          side: "#7963a3"
        });
      }
    }
  }

  function drawCompressor(stop) {
    drawPlatform(stop, 145, 115, stop.color);
    drawBlock(stop.x, stop.y, 116, 88, 12, {top: "#8a651f", front: "#513c19", side: "#6b4e1b"});
    drawBlock(stop.x - 29, stop.y - 9, 35, 52, 49, {top: "#ffd67f", front: "#b27925", side: "#d79a35"});
    drawBlock(stop.x + 28, stop.y - 9, 35, 52, 37, {top: "#f4c058", front: "#93621f", side: "#bd8129"});
    for (var i = 0; i < 3; i += 1) {
      var point = project(stop.x - 28 + i * 28, stop.y + 31, 17);
      context.fillStyle = i === Math.floor(state.simTime) % 3 ? "#ff7548" : "#ead5a8";
      context.beginPath();
      context.arc(point.x, point.y, 5 * state.baseScale * state.zoom, 0, TAU);
      context.fill();
      context.strokeStyle = "#2a2419";
      context.stroke();
    }
  }

  function drawSwap(stop) {
    drawPlatform(stop, 150, 118, stop.color);
    drawBlock(stop.x, stop.y, 122, 90, 12, {top: "#4d2825", front: "#291817", side: "#3a201e"});
    for (var i = -1; i <= 1; i += 1) {
      drawBlock(stop.x + i * 36, stop.y - 5, 27, 62, 31, {top: "#fb8a7d", front: "#923e37", side: "#bd5148"});
      var slot = project(stop.x + i * 36, stop.y + 26.5, 22);
      context.strokeStyle = "#2a1715";
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(slot.x - 6, slot.y);
      context.lineTo(slot.x + 6, slot.y);
      context.stroke();
    }
  }

  function drawLookout(stop) {
    drawPlatform(stop, 132, 105, stop.color);
    drawBlock(stop.x, stop.y, 38, 36, 82, {top: "#a3eab0", front: "#39734a", side: "#579864"});
    drawBlock(stop.x, stop.y, 79, 61, 15, {top: "#d6f8dc", front: "#63a46f", side: "#8bc897"});
    var gauge = project(stop.x, stop.y, 104);
    var pressure = pressureNow();
    context.fillStyle = "#f3efe5";
    context.beginPath();
    context.arc(gauge.x, gauge.y, 18 * state.baseScale * state.zoom, 0, TAU);
    context.fill();
    context.strokeStyle = "#172019";
    context.lineWidth = 2 * state.baseScale * state.zoom;
    context.stroke();
    context.save();
    context.translate(gauge.x, gauge.y);
    context.rotate(-Math.PI * 0.75 + pressure / 100 * Math.PI * 1.5);
    context.strokeStyle = pressure < 50 ? "#419e58" : pressure < 75 ? "#d7942f" : "#d64e45";
    context.beginPath();
    context.moveTo(0, 0);
    context.lineTo(13 * state.baseScale * state.zoom, 0);
    context.stroke();
    context.restore();
  }

  function drawStop(stop, index) {
    drawStopRing(stop, index);
    if (index === 0) { drawWorkload(stop); }
    if (index === 1) { drawCPU(stop); }
    if (index === 2) { drawSharedCache(stop); }
    if (index === 3) { drawMemory(stop); }
    if (index === 4) { drawGPU(stop); }
    if (index === 5) { drawCompressor(stop); }
    if (index === 6) { drawSwap(stop); }
    if (index === 7) { drawLookout(stop); }
  }

  function drawSign(stop, index) {
    if (!state.signs) {
      return;
    }
    var anchor = project(stop.x, stop.y, index === 7 ? 128 : 82);
    var label = padded(index) + "  " + stop.short.toUpperCase();
    context.save();
    context.font = "700 " + String(clamp(8 * state.baseScale * state.zoom, 7, 10)) + "px ui-monospace, SFMono-Regular, Menlo, monospace";
    var width = context.measureText(label).width + 16;
    roundedRect(context, anchor.x - width / 2, anchor.y - 10, width, 20, 2);
    context.fillStyle = index === state.guideStop ? "#ff7548" : "rgba(11,16,12,0.88)";
    context.fill();
    context.strokeStyle = index === state.guideStop ? "#ffd1bf" : "rgba(255,250,240,0.25)";
    context.lineWidth = 1;
    context.stroke();
    context.fillStyle = index === state.guideStop ? "#152018" : "#fffaf0";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(label, anchor.x, anchor.y);
    context.restore();
    state.hitAreas.push({index: index, x: anchor.x - width / 2, y: anchor.y - 10, width: width, height: 20});
  }

  function drawCart() {
    var cart = pathPoint();
    var scenario = scenarios[state.scenario];
    var point = project(cart.x, cart.y, 15);
    var scale = state.baseScale * state.zoom;

    context.save();
    context.fillStyle = "rgba(0,0,0,0.26)";
    context.beginPath();
    context.ellipse(point.x, point.y + 16 * scale, 21 * scale, 8 * scale, 0, 0, TAU);
    context.fill();
    context.restore();

    drawBlock(cart.x, cart.y, 34, 23, 15, {top: scenario.color, front: "#536229", side: "#809938"}, "#101610");
    drawBlock(cart.x, cart.y - 1, 18, 14, 28, {top: "#fff8e9", front: scenario.accent, side: scenario.color}, "#101610");

    var wheelA = project(cart.x - 11, cart.y + 12, 2);
    var wheelB = project(cart.x + 11, cart.y + 12, 2);
    context.fillStyle = "#0b100d";
    [wheelA, wheelB].forEach(function (wheel) {
      context.beginPath();
      context.arc(wheel.x, wheel.y, 4 * scale, 0, TAU);
      context.fill();
      context.strokeStyle = "#bec9bf";
      context.lineWidth = 1;
      context.stroke();
    });

    var tag = project(cart.x, cart.y, 49);
    context.save();
    context.font = "700 " + String(clamp(7 * scale, 7, 9)) + "px ui-monospace, SFMono-Regular, Menlo, monospace";
    context.textAlign = "center";
    context.textBaseline = "middle";
    roundedRect(context, tag.x - 25, tag.y - 8, 50, 16, 2);
    context.fillStyle = "#caf65a";
    context.fill();
    context.fillStyle = "#142018";
    context.fillText("DATA CART", tag.x, tag.y);
    context.restore();
  }

  function drawCompass() {
    var x = state.width - 46;
    var y = state.height - 108;
    if (state.width < 650) {
      return;
    }
    context.save();
    context.globalAlpha = 0.55;
    context.strokeStyle = "#fffaf0";
    context.lineWidth = 1;
    context.beginPath();
    context.arc(x, y, 18, 0, TAU);
    context.stroke();
    context.beginPath();
    context.moveTo(x, y - 13);
    context.lineTo(x + 4, y + 3);
    context.lineTo(x, y);
    context.lineTo(x - 4, y + 3);
    context.closePath();
    context.fillStyle = "#caf65a";
    context.fill();
    context.font = "700 7px ui-monospace, SFMono-Regular, Menlo, monospace";
    context.fillStyle = "#fffaf0";
    context.textAlign = "center";
    context.fillText("N", x, y - 24);
    context.restore();
  }

  function draw() {
    if (!state.width || !state.height) {
      return;
    }

    context.clearRect(0, 0, state.width, state.height);
    state.hitAreas = [];
    drawGround();
    drawRoute();
    drawTrees();

    var order = stops.map(function (stop, index) {
      return {stop: stop, index: index};
    });
    order.sort(function (a, b) {
      return a.stop.x + a.stop.y - b.stop.x - b.stop.y;
    });
    order.forEach(function (entry) {
      drawStop(entry.stop, entry.index);
    });
    drawCart();
    stops.forEach(function (stop, index) {
      drawSign(stop, index);
    });
    drawCompass();
  }

  function update(delta) {
    if (!state.playing) {
      return;
    }

    var scaled = Math.min(delta, 0.05) * state.speed;
    state.simTime += scaled;
    state.phaseTime += scaled;

    if (state.phase === "dwell" && state.currentStop === stops.length - 1 && state.phaseTime >= state.dwellDuration) {
      state.phaseTime = state.dwellDuration;
      setPlaying(false);
      elements.stopStatus.textContent = "Tour complete";
      return;
    }

    if (state.phase === "dwell" && state.phaseTime >= state.dwellDuration) {
      state.phaseTime -= state.dwellDuration;
      state.phase = "travel";
      elements.stopStatus.textContent = "Cart in transit";
    }

    if (state.phase === "travel" && state.phaseTime >= state.travelDuration) {
      state.phaseTime -= state.travelDuration;
      state.currentStop = (state.currentStop + 1) % stops.length;
      state.guideStop = state.currentStop;
      state.phase = "dwell";
      visit(state.currentStop);
      renderGuide(state.currentStop);
    }

    if (state.follow) {
      var cart = pathPoint();
      state.cameraX = mix(state.cameraX, cart.x * 0.16, 0.025);
      state.cameraY = mix(state.cameraY, 65 + cart.y * 0.1, 0.025);
    }
  }

  function frame(timestamp) {
    if (!state.lastFrame) {
      state.lastFrame = timestamp;
    }
    var delta = (timestamp - state.lastFrame) / 1000;
    state.lastFrame = timestamp;
    update(delta);
    updateLiveUI();
    draw();
    window.requestAnimationFrame(frame);
  }

  function pointInArea(x, y, area) {
    return x >= area.x && x <= area.x + area.width && y >= area.y && y <= area.y + area.height;
  }

  function nearestStop(x, y) {
    var nearest = -1;
    var distance = Infinity;
    stops.forEach(function (stop, index) {
      var point = project(stop.x, stop.y, 35);
      var dx = x - point.x;
      var dy = y - point.y;
      var nextDistance = Math.sqrt(dx * dx + dy * dy);
      if (nextDistance < distance) {
        distance = nextDistance;
        nearest = index;
      }
    });
    return distance < 62 * state.baseScale * state.zoom + 16 ? nearest : -1;
  }

  function pointerPosition(event) {
    var bounds = canvas.getBoundingClientRect();
    return {x: event.clientX - bounds.left, y: event.clientY - bounds.top};
  }

  function stopAtPosition(x, y) {
    for (var i = state.hitAreas.length - 1; i >= 0; i -= 1) {
      if (pointInArea(x, y, state.hitAreas[i])) {
        return state.hitAreas[i].index;
      }
    }
    return nearestStop(x, y);
  }

  function showTip(index, x, y) {
    if (index < 0) {
      elements.tip.hidden = true;
      state.hoveredStop = -1;
      return;
    }
    state.hoveredStop = index;
    elements.tip.textContent = padded(index) + " · " + stops[index].title + " — click to inspect";
    elements.tip.style.left = String(clamp(x + 14, 8, state.width - 235)) + "px";
    elements.tip.style.top = String(clamp(y + 14, 8, state.height - 60)) + "px";
    elements.tip.hidden = false;
  }

  function handlePointerDown(event) {
    var point = pointerPosition(event);
    state.pointer = {
      id: event.pointerId,
      x: point.x,
      y: point.y,
      lastX: point.x,
      lastY: point.y,
      moved: false
    };
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add("dragging");
    elements.tip.hidden = true;
  }

  function handlePointerMove(event) {
    var point = pointerPosition(event);
    if (!state.pointer) {
      showTip(stopAtPosition(point.x, point.y), point.x, point.y);
      return;
    }

    var dx = point.x - state.pointer.lastX;
    var dy = point.y - state.pointer.lastY;
    if (Math.abs(point.x - state.pointer.x) + Math.abs(point.y - state.pointer.y) > 5) {
      state.pointer.moved = true;
    }

    if (state.pointer.moved) {
      var scale = state.baseScale * state.zoom;
      state.cameraX -= (dx / (1.64 * scale)) + (dy / (0.82 * scale));
      state.cameraY += (dx / (1.64 * scale)) - (dy / (0.82 * scale));
      state.follow = false;
      setButtonActive(elements.follow, false);
    }
    state.pointer.lastX = point.x;
    state.pointer.lastY = point.y;
  }

  function handlePointerUp(event) {
    if (!state.pointer) {
      return;
    }
    var point = pointerPosition(event);
    var moved = state.pointer.moved;
    state.pointer = null;
    canvas.classList.remove("dragging");
    if (!moved) {
      var index = stopAtPosition(point.x, point.y);
      if (index >= 0) {
        jumpToStop(index, true);
        if (window.innerWidth <= 820) {
          setGuideOpen(true);
        }
      }
    }
  }

  function handleWheel(event) {
    event.preventDefault();
    var factor = event.deltaY > 0 ? 0.92 : 1.08;
    setZoom(state.zoom * factor);
  }

  function handleCanvasKey(event) {
    var handled = true;
    var pan = 30 / (state.baseScale * state.zoom);
    if (event.key === "ArrowLeft") {
      state.cameraX -= pan;
      state.cameraY += pan;
    } else if (event.key === "ArrowRight") {
      state.cameraX += pan;
      state.cameraY -= pan;
    } else if (event.key === "ArrowUp") {
      state.cameraX -= pan;
      state.cameraY -= pan;
    } else if (event.key === "ArrowDown") {
      state.cameraX += pan;
      state.cameraY += pan;
    } else if (event.key === "+" || event.key === "=") {
      setZoom(state.zoom * 1.1);
    } else if (event.key === "-" || event.key === "_") {
      setZoom(state.zoom / 1.1);
    } else if (event.key.toLowerCase() === "f") {
      fitRoute();
    } else if (event.key === "Enter") {
      jumpToStop(state.currentStop, true);
    } else {
      handled = false;
    }

    if (handled) {
      event.preventDefault();
      if (event.key.indexOf("Arrow") === 0) {
        state.follow = false;
        setButtonActive(elements.follow, false);
      }
    }
  }

  function bindEvents() {
    elements.play.addEventListener("click", function () {
      setPlaying(!state.playing);
    });
    elements.step.addEventListener("click", advanceStop);
    elements.restart.addEventListener("click", restartTour);
    elements.scenario.addEventListener("change", function () {
      state.scenario = elements.scenario.value;
      safeSave();
      updateMetersForScenario();
      updateLiveUI();
    });
    document.querySelectorAll("[data-speed]").forEach(function (button) {
      button.addEventListener("click", function () {
        state.speed = Number(button.dataset.speed);
        document.querySelectorAll("[data-speed]").forEach(function (candidate) {
          candidate.classList.toggle("active", candidate === button);
        });
      });
    });
    elements.follow.addEventListener("click", function () {
      state.follow = !state.follow;
      setButtonActive(elements.follow, state.follow);
    });
    elements.signs.addEventListener("click", function () {
      state.signs = !state.signs;
      setButtonActive(elements.signs, state.signs);
      safeSave();
    });
    elements.guideToggle.addEventListener("click", function () {
      setGuideOpen(!state.guideOpen);
    });
    elements.mobileHandle.addEventListener("click", function () {
      setGuideOpen(!state.guideOpen);
    });
    elements.zoomIn.addEventListener("click", function () {
      setZoom(state.zoom * 1.12);
    });
    elements.zoomOut.addEventListener("click", function () {
      setZoom(state.zoom / 1.12);
    });
    elements.zoomFit.addEventListener("click", fitRoute);
    elements.previous.addEventListener("click", function () {
      jumpToStop(state.guideStop - 1, true);
    });
    elements.next.addEventListener("click", function () {
      jumpToStop(state.guideStop + 1, true);
    });
    elements.pips.addEventListener("click", function (event) {
      var button = event.target.closest("button[data-stop]");
      if (button) {
        jumpToStop(Number(button.dataset.stop), true);
      }
    });
    elements.openAbout.addEventListener("click", function () {
      openDossier();
    });
    elements.closeAbout.addEventListener("click", closeDossier);
    elements.about.addEventListener("click", function (event) {
      if (event.target === elements.about) {
        closeDossier();
      }
    });

    canvas.addEventListener("pointerdown", handlePointerDown);
    canvas.addEventListener("pointermove", handlePointerMove);
    canvas.addEventListener("pointerup", handlePointerUp);
    canvas.addEventListener("pointercancel", handlePointerUp);
    canvas.addEventListener("pointerleave", function () {
      if (!state.pointer) {
        showTip(-1, 0, 0);
      }
    });
    canvas.addEventListener("wheel", handleWheel, {passive: false});
    canvas.addEventListener("dblclick", fitRoute);
    canvas.addEventListener("keydown", handleCanvasKey);

    document.addEventListener("keydown", function (event) {
      var tag = event.target.tagName;
      if (event.code === "Space" && tag !== "BUTTON" && tag !== "SELECT" && tag !== "A") {
        event.preventDefault();
        setPlaying(!state.playing);
      }
    });

    window.addEventListener("resize", resizeCanvas);
  }

  function initialize() {
    safeLoad();
    elements.scenario.value = state.scenario;
    setButtonActive(elements.follow, state.follow);
    setButtonActive(elements.signs, state.signs);
    setGuideOpen(state.guideOpen);
    setPlaying(state.playing);
    renderGuide(0);
    updateLiveUI();
    bindEvents();
    resizeCanvas();
    window.requestAnimationFrame(frame);
  }

  initialize();
})();
