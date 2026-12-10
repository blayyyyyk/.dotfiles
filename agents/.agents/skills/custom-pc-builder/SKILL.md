---
name: custom-pc-builder
description: >-
  Designs end-to-end custom PCs (especially SFF and custom hardline watercooled builds)
  with verified compatibility, live pricing, to-scale 3D CAD assemblies, and optional
  PCPartPicker list creation. Use when a user asks to plan, budget, watercool, model
  to scale, or build a custom PC parts list from scratch.
---

# Custom PC Builder

Runs an end-to-end engineering workflow from initial constraints to a verified bill of materials, a collision-free to-scale 3D CAD assembly, build documentation, and an optional saved PCPartPicker parts list.

## Referenced Skills (Load Before Executing — Do Not Duplicate)

Read and follow the relevant companion skill `SKILL.md` files when each phase is active rather than guessing their tool interfaces:

- **`cad`** — Required for all parametric 3D modeling, vendor geometry import, `cad model interference`, programmatic clearance verification, snapshots, and viewer handoff.
- **`agent-browser`** — Required when creating or updating a PCPartPicker list via browser automation (unless the user explicitly asks to use a `cmux` browser split tab instead).
- Optional companion skills (activate only if requested): **`render`** (photoreal renders), **`engineering-drawing`** (2D dimensioned shop drawings), **`print3d`** (custom 3D-printed brackets/ducts), **`sendcutsend`** (custom laser-cut/bent metal brackets).

Detailed engineering, CAD verification, and PCPartPicker pricing rules live in [checklists.md](./references/checklists.md).

---

## Workflow

### 1. Intake & Optional Constraints

Before selecting parts, ask the user concisely (skipping anything already specified in their prompt):

1. **PCPartPicker List (Optional)**: Ask whether they want a **PCPartPicker parts list** created and saved (and if yes, the desired **list name** and whether to use `agent-browser` or an interactive `cmux` browser split tab).
2. **Optional Constraints**:
   - **Maximum budget** (total target price in USD, or price delta vs. an existing build).
   - **Required or preferred parts** (GPU, CPU, case/form factor, RAM capacity, SSD capacity, PSU).
   - **Cooling & loop preferences** (air, AIO, or custom soft/hardline watercooling; single vs. dual radiator; minimal L-connectors / mandrel tube bending priority; preferred tubing/coolant).

If a nice-to-have preference (for example, 64 GB DDR5) makes a hard constraint (budget + required GPU/case) mathematically impossible under live market prices, verify the live prices first, show the exact cost gap, and confirm or fall back cleanly as instructed.

### 2. Compatibility, Thermal & Live Price Research

1. **Research Live In-Stock Pricing & Direct Links**:
   - Verify live USD prices and canonical direct product URLs across reputable sites (PCPartPicker merchants, Amazon, Newegg, eBay, ModMyMods, Performance-PCs, Titan Rig, official vendor stores).
   - Resolve any search-redirect URLs to canonical product pages, never fabricate prices, and never bypass CAPTCHAs or anti-bot gates.
2. **Verify Physical & Electrical Compatibility Against Datasheets**:
   - Case slot mode / chassis envelope limits (GPU bay width/length, CPU cooler clearance, top/side radiator + fan stack thickness).
   - **GPU waterblock exact PCB revision** (e.g., reference vs. custom/back-connect PCB variants), terminal height/orientation, and low-profile RAM height clearance.
   - Zero mixed-metal corrosion in wet loops (all copper/brass/acetal/nickel-plated — no aluminum rads with copper blocks).
   - Motherboard sensor/PWM headers (e.g., 2-pin `T_SENSOR` header for coolant-temp fan curves) and ATX 3.1 PSU wattage + native `12V-2x6` cable clearance.
3. **Thermal & Flow Sanity Check**: Match combined CPU + GPU heat load against radiator surface area, fan static pressure, and pump head (e.g., DDC for dense multi-rad loops vs. integrated compact pump-block for single-rad value loops).

### 3. To-Scale 3D CAD Build (via the `cad` skill)

Load and follow the **`cad`** skill instructions to build a clean, self-contained project directory (`src/spec.py`, `src/chassis.py`, `src/pc_hardware.py`, `src/cooling.py`, `src/fittings_and_tubes.py`, `src/assembly.py`, `checks/verify_build.py`, `BUILD_PLAN.md`) in its own folder (never overwrite prior distinct builds).

1. **Plain Datum Spec (`src/spec.py`)**: Keep dimensional constants, port coordinates, port normals, and tube waypoints as plain Python numbers/tuples so worker caching stays clean.
2. **True-Scale Parts & Custom Loop Routing**:
   - Model components to exact manufacturer datasheet dimensions (or load verified vendor STEP/XBF geometry via the `cad` skill).
   - For hardline tubing, prioritize mandrel-bent orthogonal runs (`R = 25 mm` typical for 12 mm OD PMMA) with sufficient straight tangent margins and keep rotary 90° L-connectors strictly to tight-clearance turns.
   - Mathematically check segment legs, bend tangent margins, and inter-tube/hardware separation before running 3D sweeps.
3. **Verify Before Handoff**:
   - Run exact B-rep interference via the **`cad`** skill and resolve every overlap until zero parts share volume.
   - Run `checks/verify_build.py` to assert assembly bounds, slot/stack limits, pairwise tube clearances (`>= 5.0 mm`), tube-to-hardware clearances (`>= 4.0 mm`), and print the **Tube Bending Schedule**.
   - Capture multi-angle `cad` snapshots (`front`, `back`, `iso`, `top`) and inspect the rendered images directly.

### 4. Optional PCPartPicker List (via `agent-browser` or `cmux` browser)

Run this phase only if the user asked for a PCPartPicker list:

1. **Session Setup**: Load and follow the **`agent-browser`** skill (or open a `cmux` vertical split browser tab if requested). Pause for the user to complete login manually whenever authentication or an anti-bot gate appears; never bypass challenges.
2. **Add Catalog vs. Custom Parts**:
   - Add standard PC components (CPU, motherboard, RAM, SSD, GPU, PSU, fans) using native PCPartPicker catalog pages so automated compatibility checking stays active. If a catalog item shows `No Prices Available`, configure a verified manual USD price and include its retailer link in the final report.
   - Add specialty cases, waterblocks, terminals, radiators, fittings, tubing, and coolant as Custom Parts populated with exact line-item USD prices and verified direct product URLs (accounting for multi-packs/bundles without double-counting).
3. **Save Without Clobbering & Verify**:
   - Save cleanly under the requested list name (explicitly choosing **Save as new** for new builds rather than overwriting existing saved builds).
   - Inspect the final saved view programmatically to confirm exact row count, zero blank or `No Prices Available` prices, all custom URLs stored and resolving cleanly, and total build cost within target.

### 5. Documentation & Handoff

Write `BUILD_PLAN.md` inside the CAD project folder summarizing the complete BOM, budget comparison (if applicable), Tube Bending Schedule, thermal/power budget, verified CAD clearances, and assembly/leak-test/bleeding guide. Share clickable links to the live `cad` viewer, project files, snapshots, and (if created) the saved PCPartPicker list URL and permalink.
