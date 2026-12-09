![](../../workflows/gds/badge.svg) ![](../../workflows/docs/badge.svg) ![](../../workflows/test/badge.svg) ![](../../workflows/check/badge.svg)

# Charge-pump PLL for Tiny Tapeout (GF180)

The ECE 298A term project: a charge-pump phase-locked loop on one Tiny Tapeout
GF180 tile. A current-starved ring VCO is locked to the reference on `clk`, at
8 × N times the reference (N = 1 to 5), with a lock detector.

- **To review it** (where it stands, pictures, the decisions waiting for
  you): [docs/review/README.md](docs/review/README.md). Every stage's recorded
  result, and the command to see it work yourself:
  [docs/review/stages.md](docs/review/stages.md)
- The paper (design and results, with figures): [docs/paper/paper.pdf](docs/paper/paper.pdf)
- The datasheet: [docs/info.md](docs/info.md)
- Goals and their status: [GOALS.md](GOALS.md)

## Where it stands

Commit `18f129f` is the design submitted to Tiny Tapeout on 2026-12-06. On it
the tile hardens (setup worst slack +2.15 ns, hold +0.19 ns), passes full-tile
DRC, LVS and Tiny Tapeout's precheck, and the gds, docs, test and check
workflows pass. The extracted analog macro passes its post-layout bounds at all
31 corners, and the loop locks at 100 MHz at all six bounding corners with the
extracted macro and the gate-level digital (all 2026-12-01; the records are
listed in [docs/review/stages.md](docs/review/stages.md): 31 of its 32 gates
pass, and the one that fails is the analog `em_ir`, below).

Still open on that commit:

- `em_ir` on the analog macro is recorded as FAIL and nothing is waived, so
  the analog release gate fails on that one record. What is still flagged,
  and why the checker charges current to cuts that carry none, is in
  [blocks/pll/analog/reports/em_ir-notes.md](blocks/pll/analog/reports/em_ir-notes.md)
  (chip-flow issue #621; issue #68 was closed by #72 on 2026-12-01, and
  em_ir is still recorded FAIL after it).
- Sign-off H2-a9fad5 was presented on 2026-10-28 on the October layout and
  waits for the owner; no sign-off has been presented for the submitted
  layout.
- Issue #62 (the charge pump's own share of the static phase offset: the net
  charge it leaves per cycle with UP and DN on together): re-measured on the
  submitted layout (PR #78, `blocks/pll/analog/reports/recorded/spo_pex.json`),
  75 to 97 ps at the lock point and 66 to 129 ps at mid-range vctrl at tt and
  ff, above the ±30 ps target, so it stays open. The gate-level co-sim's
  offset (0.9 to 3.3 ns) is a different measure: it is read at the clk pin
  and uo_out[1], so 73 to 98 % of it is clock-buffer delay
  (`blocks/pll/tb/clock_tree_offset.py`, `blocks/pll/tb/README.md`).
  Issue #66 (13 standby holds not yet declared in `spec.yaml`) is open.

## Where things are

The design is one block, `blocks/pll`, split into an analog half and a digital
half that meet at `interface.yaml`. Each half is a chip-flow workspace with
the same shape: a `spec/` that sets the bounds, the design, the benches, and
`reports/` holding each check's recorded result.

| Path | What is in it |
|---|---|
| `blocks/pll/brief/proposal-classic-pll.md` | the proposal: architecture, hand analysis of the loop, the three verification layers |
| `blocks/pll/interface.yaml` | every signal between the two halves, and the two analog pads |
| **Analog half** | `blocks/pll/analog/` |
| `spec/spec.md`, `spec/spec.yaml` | what the analog half must do, and the numeric bounds every bench is scored against (with dated revisions) |
| `spec/topology.md` | the circuit, block by block: bias, charge pump, loop filter, ring VCO, the /2, and why each is built that way |
| `netlist/pll_analog.cir` | the transistor-level netlist (the schematic) |
| `sizing/sizing.yaml` | device sizes |
| `tb/` | the schematic benches (charge pump, open-loop VCO, start-up, power, prescaler), each with its `.bounds.json` |
| `layout/gen_pll_analog.py`, `layout/pll_analog.gds` | the script that draws the layout, and the GDS it makes |
| `layout/pex_pvt.py`, `layout_ref/` | the benches re-run on the extracted (post-layout) netlist at all 31 corners |
| `mc/` | Monte Carlo mismatch on the charge pump |
| `jitter/RESULT.md`, `falselock/` | jitter on the extracted layout; the false-lock check |
| `reports/recorded/` | the recorded result of each analog check; `reports/em_ir-notes.md` explains the em_ir FAIL |
| `log/` | the sign-off records (H1 approved, H2 presented) and the flow's run digests |
| **Digital half** | `blocks/pll/digital/` |
| `spec/spec.md`, `spec/spec.yaml` | what the digital half must do, and its bounds |
| `rtl/` | the Verilog: PFD, prescaler, feedback divider, lock detector, control registers |
| `tb/`, `holdout/` | the cocotb testbench, and held-out tests from the spec that the visible suite never runs |
| `formal/` | the formal properties |
| `synth/`, `harden/` | synthesis, and the standalone harden with its timing constraints (`harden/constraints.sdc`) |
| **Whole loop** | `blocks/pll/tb/` (write-up in its `README.md`) |
| `pll_loop_model.py` | layer 1: the linear loop model (phase margin, crossover) |
| `run_layers.py` | runs all three layers: linear model, RTL with a behavioural analog model, RTL with the transistor netlist |
| `cosim_corners.py`, `cosim_gl.py` | the loop on the extracted analog at the six bounding corners, with the RTL and with the gate-level digital |
| `blocks/pll/reports/recorded/` | the recorded loop results (lock times, vctrl ripple) |
| **The tile** | |
| `blocks/pll/tt/`, `top.override.json` | assembly of the Tiny Tapeout tile and the top harden's settings |
| `src/`, `test/`, `info.yaml`, `gds/`, `lef/`, `gl/` | what the Tiny Tapeout flow reads, and the hardened tile it builds |
| **Docs** | |
| `docs/review/README.md` | the review: where it stands, pictures, and the decisions (0 to 12) with their reasons |
| `docs/review/stages.md` | every gate, its recorded result, and the command to see it work (written by `stages.py`) |
| `docs/paper/` | the paper (`paper.pdf`) and the scripts that make its figures |
| `docs/info.md` | the datasheet |
| `GOALS.md` | the goals and how each closed |
| `tests/check.sh`, `tests/score.sh` | the fast check every pull request passes; the share of GOALS.md's done-lines that pass |

Files you can skip: `state.json` and `state_snapshots/` in each workspace
are chip-flow's own bookkeeping, and `WORKSPACE.md` is the host
machine's note about the workspace, not part of the design.

**A reading order.** The proposal, then `analog/spec/topology.md` (the
circuit), then `docs/review/README.md` (where it stands and the decisions),
then `docs/review/stages.md` (each check and its result), then the paper for
the numbers and figures.

The design is built with [chip-flow](https://github.com/chip-flow)
and the IIC-OSIC-TOOLS tree (ngspice, magic, netgen, klayout, LibreLane).

## What is Tiny Tapeout?

Tiny Tapeout is an educational project that makes it easier and cheaper to get
digital and analog designs manufactured on a real chip. See
https://tinytapeout.com and, for analog projects, https://tinytapeout.com/specs/analog/.
