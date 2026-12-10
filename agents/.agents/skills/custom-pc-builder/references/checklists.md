# Custom PC Builder Checklists

Use these domain checklists alongside the **`cad`** and **`agent-browser`** skills during design, CAD verification, and PCPartPicker publishing.

---

## 1. SFF & Custom Hardline Loop Engineering Checklist

- **Chassis & Slot Geometry**:
  - Verify exact internal envelope and adjustable spine/slot-mode offsets (GPU chamber width, GPU max length, CPU block/pump clearance from IHS to side mesh, top radiator + fan stack thickness).
  - Verify PSU orientation, standoff spacing behind the spine, modular connector exits (`12V-2x6`, 24-pin, EPS), and under-PSU cable/tube routing corridors.
- **GPU Waterblock Compatibility**:
  - Confirm exact AIB PCB revision compatibility (e.g., standard Reference `V531-092R` vs. back-connect `PZ` variants), single-slot I/O bracket height, and alternative terminal swaps (e.g., flat straight vs. side-exit terminal) against chamber height limits.
- **Wet Loop Material & Hardware Safety**:
  - Maintain 100% copper, brass, acetal, PMMA, or nickel-plated copper throughout the loop — never mix aluminum radiators with copper blocks.
  - Specify **PMMA acrylic** (higher softening point ~100 °C) over PETG (~60 °C) in compact SFF loops.
  - Confirm motherboard `T_SENSOR` 2-pin thermistor support for inline coolant temperature curves (`CPU_FAN` / `CHA_FAN`) and include an accessible G1/4 or G1/8 fill/bleed port + stop plug.
  - Size pump & radiator to the load (for example, standalone DDC 4.2 + dual rads for higher heat/restriction vs. compact integrated pump-block + high-static-pressure 240 mm radiator for ~$3,500 value builds).
- **Pre-Fill Leak Test & Bleeding**:
  - Document dry air pressure leak-test (0.3–0.4 bar hold for 15–30 min before liquid fill), reservoir-less fill/tilt bleeding using the ATX 24-pin jumper on the PSU alone, and coolant-temp PWM curves.

---

## 2. 3D CAD & Hardline Routing Checklist (Follow with the `cad` Skill)

- **Parametric Sanity**:
  - Keep `src/spec.py` limited to pure Python scalars/tuples (no `build123d` imports at module scope).
  - Ensure distinct builds get separate project folders (`src/`, `checks/`, `snapshots/`, `BUILD_PLAN.md`) so prior designs remain intact.
- **Tube Sweeps Before Building**:
  - Keep all consecutive segments orthogonal (`90°` bends) or handle explicit bend angles consistently.
  - Verify every centerline leg adjacent to a `90°` bend of radius $R$ satisfies $L_{\text{leg}} \ge k \cdot R + 4\text{ mm}$ ($k = 1$ at fitting ends, $k = 2$ between two consecutive bends) so non-overlapping tangent straights exist.
  - Account for straight compression fitting height (~14 mm) and rotary L-connector drop/exit offsets in port datums (`*_TUBE_START`, `*_TUBE_END`).
- **Automated Checks (`checks/verify_build.py`)**:
  - Assert full assembly bounding box matches case dimensions (`<= 1e-4 mm` tolerance).
  - Assert stack limits (top rad + fans, GPU chamber thickness, CPU block/pump height).
  - Assert exact volumetric interference (`cad model interference`) reports **zero overlapping pairs**.
  - Assert `closest_points` pairwise tube-to-tube clearance (`>= 5.0 mm`) and tube-to-hardware clearance (`>= 4.0 mm`) against RAM, PSU housing/ports, GPU block/acrylic, radiator/fans, CPU pump-block, and side/bottom panels.
  - Print a complete **Tube Bending Schedule** (bend count per tube, bend radius, centerline legs, straight spans after tangent trim, exposed centerline length, and cut length with `+12 mm` dual compression insert depth).

---

## 3. PCPartPicker Publishing Checklist (Follow with `agent-browser` or `cmux`)

- **Wait for Auth / Never Bypass Gates**: Let the user sign in manually and handle any Cloudflare/CAPTCHA prompt before automating list edits.
- **Preserve Existing Saved Lists**: Verify whether you are saving a brand-new list (**Save as New**) or updating an existing list before submitting `Save`.
- **Line-Item Pricing Hygiene**:
  - Do not double-count shared multi-packs (for example, allocate a 6-pack of compression collars once across all straight ports + L-connector collars, and list any separate L-connectors or single extenders without duplicating collars).
  - Resolve canonical product URLs cleanly (never leave grounding redirect URLs).
- **Post-Save Verification**:
  - Confirm expected populated row count on the saved list view.
  - Confirm **zero** rows have blank prices or `No Prices Available`.
  - Expand/inspect saved custom parts (`#view_custom_part`) to confirm each custom URL and line-item price persisted cleanly, then reload the clean saved list URL.
