# The PLL, stage by stage

Every stage of the flow from spec to the Tiny Tapeout tile, each with what it
shows, its last recorded result, and how to see it work yourself. Written by
`python3 docs/review/stages.py` from each gate's report in `reports/recorded/`
and its workspace's `state.json`; don't edit it by hand. A result here is what
the last committed run of that gate found.

To re-run a gate you need chip-flow and the IIC-OSIC-TOOLS tree: in the lab
the commands work as written. Elsewhere, put `$CHIP_FLOW_HOME/bin/eda python
$CHIP_FLOW_HOME/engine/scripts/gate.py` in place of `chip-flow gate`. The
commands without chip-flow (the RTL test, klayout, gtkwave) need only those
tools. Run them from the repository's root.

**31 of 32 gates pass on their last recorded run** (1 fail).

A failing gate here is not waived. Because analog `em_ir` fails, chip-flow's analog
release record (`blocks/pll/analog/reports/recorded/gate-release.json`) fails too, on that
one record; see decision 12 in `docs/review/README.md`.

## Spec and split

| gate | shows | result | what it found | run | see it yourself |
|---|---|---|---|---|---|
| spec_lint (digital) | the digital requirements are complete and each names its check | pass |  | 2026-11-03 | `blocks/pll/digital/spec/spec.md`<br>`chip-flow gate --gate spec_lint --skill vde --workspace blocks/pll/digital` |
| spec_lint (analog) | the analog spec's bounds, corners and benches are well formed | pass |  | 2026-11-30 | `blocks/pll/analog/spec/spec.md`<br>`chip-flow gate --gate spec_lint --skill ade --workspace blocks/pll/analog` |
| split (top) | the analog and digital halves agree on every crossing signal | pass | 6 signals cross the analog/digital line | 2026-11-10 | `blocks/pll/interface.yaml`<br>`chip-flow gate --gate split --skill msde --workspace blocks/pll` |

## Analog schematic (pre-layout)

| gate | shows | result | what it found | run | see it yourself |
|---|---|---|---|---|---|
| netlist_lint (analog) | the netlist parses and every device is a GF180 model | pass |  | 2026-11-30 | `blocks/pll/analog/netlist/pll_analog.cir`<br>`chip-flow gate --gate netlist_lint --skill ade --workspace blocks/pll/analog` |
| sim_tt (analog) | every bench passes at typical | pass | tt: Icp up 18.8 uA, Kvco 89.1 MHz/V | 2026-11-29 | ngspice decks in `blocks/pll/analog/tb/`<br>`chip-flow gate --gate sim_tt --skill ade --workspace blocks/pll/analog` |
| sim_pvt (analog) | every bench passes at all 31 PVT corners | pass | 188 bench runs over 31 corners, every bound met | 2026-11-29 | `blocks/pll/analog/reports/recorded/gate-sim_pvt.json` (every measure at every corner)<br>`chip-flow gate --gate sim_pvt --skill ade --workspace blocks/pll/analog` |
| bench_strength (analog) | the benches catch planted faults in the netlist | pass | 287 of 351 planted netlist faults caught; 64 too small to see, each ruled on | 2026-12-01 | `blocks/pll/analog/log/bench_strength/`<br>`chip-flow gate --gate bench_strength --skill ade --workspace blocks/pll/analog` |

## Digital RTL

| gate | shows | result | what it found | run | see it yourself |
|---|---|---|---|---|---|
| lint (digital) | the RTL compiles clean | pass |  | 2026-11-03 | `blocks/pll/digital/rtl/`<br>`chip-flow gate --gate lint --skill vde --workspace blocks/pll/digital` |
| sim (digital) | the cocotb tests of every requirement pass | pass | 18 of 18 tests pass | 2026-11-03 | `cd test && make && gtkwave tb.fst` (the Tiny Tapeout test of the top, about a second)<br>`chip-flow gate --gate sim --skill vde --workspace blocks/pll/digital` |
| holdout (digital) | tests the RTL was not written against pass | pass | 7 of 7 tests pass | 2026-11-03 | `blocks/pll/digital/holdout/`<br>`chip-flow gate --gate holdout --skill vde --workspace blocks/pll/digital` |
| cover (digital) | the tests reach every line and toggle | pass | line 100%, toggle 100% | 2026-11-03 | `chip-flow gate --gate cover --skill vde --workspace blocks/pll/digital` |
| mutate (digital) | the tests catch planted RTL faults | pass | 16 of 16 RTL mutants killed (3 equivalent, ruled) | 2026-11-03 | `chip-flow gate --gate mutate --skill vde --workspace blocks/pll/digital` |
| formal (digital) | the requirements' properties hold in the formal model | pass | 6 properties proven unbounded, 8 cover points reached; 0 fail | 2026-11-03 | `blocks/pll/digital/formal/`<br>`chip-flow gate --gate formal --skill vde --workspace blocks/pll/digital` |

## Digital standalone hardening

| gate | shows | result | what it found | run | see it yourself |
|---|---|---|---|---|---|
| synth (digital) | the RTL synthesises to GF180 standard cells | pass | 112 cells, gf180mcu_fd_sc_mcu7t5v0 | 2026-11-03 | `chip-flow gate --gate synth --skill vde --workspace blocks/pll/digital` |
| harden (digital) | the digital half places and routes on its own | pass | 1495 instances, setup WNS 2.75 ns, hold WNS 0.49 ns | 2026-11-03 | `chip-flow gate --gate harden --skill vde --workspace blocks/pll/digital` |
| timing (digital) | setup and hold meet with the analog macro's VCO/2 clock (timed at 5.4 ns, 7.5 ns at ss), every STA corner | pass | worst setup 2.75 ns at max_ss_125C_3v00; hold >= 0.49 ns everywhere | 2026-11-03 | issue 8 in `blocks/pll/digital/state.json`; GOALS.md's digital issue 8 goal<br>`chip-flow gate --gate timing --skill vde --workspace blocks/pll/digital` |
| drc (digital) | the digital layout is DRC clean | pass | magic 0, klayout 0 violations | 2026-11-03 | `chip-flow gate --gate drc --skill vde --workspace blocks/pll/digital` |
| lvs (digital) | the digital layout matches its netlist | pass | layout matches the netlist | 2026-11-03 | `chip-flow gate --gate lvs --skill vde --workspace blocks/pll/digital` |
| glsim (digital) | the tests pass on the gate-level netlist, with and without delays | pass | functional 18/18, sdf 18/18 | 2026-11-03 | `chip-flow gate --gate glsim --skill vde --workspace blocks/pll/digital` |
| precheck (digital) | the standalone digital tile passes Tiny Tapeout's precheck | pass | 12 Tiny Tapeout checks run | 2026-11-03 | `blocks/pll/digital/log/precheck_run/precheck/reports/results.md`<br>`chip-flow gate --gate precheck --skill vde --workspace blocks/pll/digital` |

## Whole loop (system verification)

| gate | shows | result | what it found | run | see it yourself |
|---|---|---|---|---|---|
| cosim (top) | the digital RTL and the transistor-level analog lock together | pass | locks in 4.48 us at 100.000 MHz (P*N=16), 0 lock drops, VCO period error 0.0000 | 2026-11-10 | `blocks/pll/tb/README.md`; all three layers: `chip-flow eda python blocks/pll/tb/run_layers.py` (about 2.5 min)<br>`chip-flow gate --gate cosim --skill msde --workspace blocks/pll` |
| cosim_corners (top) | the same loop locks on the extracted analog netlist at the corners that bound its post-layout range (lowest and highest VCO ceiling and phase margin) | pass | locks at 6 of 6 bounding corners on the extracted netlist (ss_125c_vm10 6.08 us, ff_m40c_vm10 4.16 us, ff_125c_vp10 4.96 us, ss_m40c_vm10 5.12 us, ss_125c_vp10 6.40 us, ff_pss 7.52 us); vctrl within 20 mV p-p at 6 of them | 2026-12-01 | `blocks/pll/tb/README.md`; every corner's measures and vctrl trace: `blocks/pll/reports/recorded/cosim_corners.json`<br>`chip-flow eda python blocks/pll/tb/cosim_corners.py` |
| cosim_corners_gl (top) | the same corners with the hardened gate-level digital and its SDF in place of the RTL, so the PFD's reset pulse is in the loop (issue #47) | pass | locks at 6 of 6 bounding corners on the extracted netlist (ss_125c_vm10 6.24 us, ff_m40c_vm10 4.16 us, ff_125c_vp10 4.96 us, ss_m40c_vm10 5.60 us, ss_125c_vp10 6.88 us, ff_pss 7.68 us); vctrl within 20 mV p-p at 6 of them | 2026-12-01 | `blocks/pll/tb/README.md`; `blocks/pll/reports/recorded/cosim_corners_gl.json`<br>`chip-flow eda python blocks/pll/tb/cosim_gl.py` (after the vde harden) |

## Analog layout

| gate | shows | result | what it found | run | see it yourself |
|---|---|---|---|---|---|
| drc (analog) | the analog layout is DRC clean | pass | klayout: 0 violations | 2026-12-01 | `klayout blocks/pll/analog/layout/pll_analog.gds`<br>`chip-flow gate --gate drc --skill ade --workspace blocks/pll/analog` |
| lvs (analog) | the analog layout matches the signed-off netlist | pass | layout matches the netlist | 2026-12-01 | `blocks/pll/analog/layout/gen_pll_analog.py` draws it<br>`chip-flow gate --gate lvs --skill ade --workspace blocks/pll/analog` |
| pex_sim (analog) | the benches run on the extracted netlist at typical | pass | tt extracted: Icp 18.6 uA, Kvco 72.0 MHz/V, fmax 201.6 MHz; 1750 parasitic C | 2026-12-01 | `chip-flow gate --gate pex_sim --skill ade --workspace blocks/pll/analog` |
| pex_pvt (analog) | the extracted netlist meets its post-layout bounds at every corner | pass | 31 of 31 corners pass their post-layout bounds | 2026-12-01 | every measure at every corner: `blocks/pll/analog/reports/recorded/pex_pvt.json`<br>`chip-flow eda python blocks/pll/analog/layout/pex_pvt.py --workspace blocks/pll/analog --out blocks/pll/analog/reports/recorded/pex_pvt.json` |
| em_ir (analog) | no wire or via carries more than its electromigration limit, and the IR drop is in bound | **FAIL** | 2023 flags (a wire or via array over its current limit); worst IR drop vdd 35.1 mV, vss 4.4 mV against 66.0 mV; vdd @ tt_m40c_vm10: the 1-cut array on GDS layer 33/0 at (16.59, 43.84)-(16.81, 44.06) um carries up to 0.246 mA, 0.246 mA a cut, over the ... | 2026-12-01 | what is flagged, and why part of it is the checker's: `blocks/pll/analog/reports/em_ir-notes.md` (decision 12 in `docs/review/README.md`)<br>`chip-flow gate --gate em_ir --skill ade --workspace blocks/pll/analog` |

## Full tile (Tiny Tapeout submission shape)

| gate | shows | result | what it found | run | see it yourself |
|---|---|---|---|---|---|
| top_harden (top) | the digital half hardens around the analog macro into one tile | pass | 1939 instances around the analog macro, setup WNS 2.15 ns | 2026-12-01 | `chip-flow gate --gate top_harden --skill msde --workspace blocks/pll` |
| top_drc (top) | the whole tile is DRC clean | pass | magic 0, klayout 0 violations | 2026-12-01 | `chip-flow gate --gate top_drc --skill msde --workspace blocks/pll` |
| top_lvs (top) | the whole tile matches its netlist, analog macro included | pass | layout matches the netlist | 2026-12-01 | `blocks/pll/log/top_lvs/top_lvs.rpt` after a run<br>`chip-flow gate --gate top_lvs --skill msde --workspace blocks/pll` |
| precheck (top) | the tile passes Tiny Tapeout's precheck | pass | 12 Tiny Tapeout checks run | 2026-12-01 | `chip-flow gate --gate precheck --skill msde --workspace blocks/pll` |

## Your sign-offs

The engine stops at each sign-off for you. A pending one is not taken as
approved: the work went ahead on it pending your review, as you asked on
2026-10-29. `GOALS.md` says where each goal stands.

- analog H1 (`H1-ada9eb`): **approved** 2026-10-14, `approve H1-ada9eb`
- analog H2 (`H2-a9fad5`): **presented** 2026-10-28, waiting for your answer
