# Reviewing the PLL

One page for reviewing where the PLL stands, what it looks like, and which
decisions were taken without you, each marked as waiting for your review. You
said on 2026-10-29 (chat 261030-010852): "dont wait for me on anything. Just
build it all, i will retroactively review and tell you what to change or
redesign." So nothing below counts as approved by you. Each decision says what
was chosen, why, and what changing it would cost.

Each stage's gate, its recorded result and the one command to re-run or
view it are in [stages.md](stages.md) (`python3 docs/review/stages.py`
rewrites it from the recorded reports).

Regenerate the figures after any result changes:

    uv run --python 3.12 --no-project --with gdstk --with matplotlib python docs/review/make_figures.py

## Where it stands

Commit `18f129f` is the design submitted to Tiny Tapeout on 2026-12-06. The
table is that commit's state; the dates are those of the recorded reports.

| Stage | State | Evidence |
|---|---|---|
| Analog schematic, 31 PVT corners | signed off by you (H1-ada9eb); changed since (decisions 0, 7, 8 and 11), and sim_tt, sim_pvt and the mc gate pass on the changed netlist (2026-11-30) | `blocks/pll/analog/log/H1-signoff.md`, `blocks/pll/analog/reports/recorded/gate-sim_pvt.json`, `gate-mc.json` |
| Digital RTL: PFD, /4 prescaler, /N divider, lock detector, registers | done; sim, formal, coverage, mutation, holdout, standalone harden, DRC, LVS, precheck and gate-level sim pass | `blocks/pll/digital/state.json` |
| Whole loop in co-simulation (RTL + transistor-level analog) | locks at 100 MHz at tt_27c on the schematic in 4.48 us (gate-cosim, 2026-11-10, before the pump fix); on the submitted macro's extraction it locks at all six bounding corners, in 4.16 to 7.52 us with the RTL and 4.16 to 7.68 us with the gate-level digital (2026-12-01) | `blocks/pll/reports/recorded/gate-cosim.json`, `cosim_corners.json`, `cosim_corners_gl.json` |
| Digital timing with the VCO clock at each process's post-layout ceiling plus margin | met: the digital half clocks at vco/2 from a divider in the analog macro (decision 7, static since 2026-11-10); on the submitted tile setup worst slack +2.15 ns, hold +0.19 ns, no waiver (2026-12-01) | `blocks/pll/reports/recorded/gate-top_harden.json`, `blocks/pll/digital/state.json` issue 8 |
| Analog layout | DRC clean, LVS unique match (2026-12-01); `em_ir` recorded as FAIL, nothing waived (decision 12) | `blocks/pll/analog/reports/recorded/gate-drc.json`, `gate-lvs.json`, `gate-em_ir.json` |
| Post-layout benches on the extracted netlist | all 31 corners pass (2026-12-01) | `blocks/pll/analog/reports/recorded/pex_pvt.json` |
| Full tile (digital hardened around the analog macro) | **done** (2026-12-01): top_harden, top_drc (magic 0, klayout 0), top_lvs (unique match) | `gds/tt_um_ihsan_sa_pll.gds`, `blocks/pll/reports/recorded/` |
| Tiny Tapeout precheck | **passes** (2026-12-01), both from chip-flow's gate and run on the committed `gds/`, `lef/`, `src/project.v` and `info.yaml` themselves | `blocks/pll/reports/recorded/gate-precheck.json` |
| Repository in Tiny Tapeout's analog-project shape | **done**: `src/` (real top + RTL), `test/` (RTL test, 5 tests), 1x2 analog `info.yaml`, `custom_gds` gds workflow | `blocks/pll/tt/README.md` |

The analog release gate (`blocks/pll/analog/reports/recorded/gate-release.json`)
fails on the `em_ir` record alone. The top-level `gate-release.json` in
`blocks/pll/reports/recorded/` is from 2026-11-05 and predates the submitted
layout. What is still open is listed at the bottom.

## What it looks like

### The tile

The 1x2 tile as committed in `gds/`: the analog macro in the middle, the
digital core's standard cells around it, and the Metal4 power stripes.

![the tile](tile.png)

### The analog macro

Bottom to top, as `gen_pll_analog.py` draws it: the ring VCO (the small
block at the bottom right, under the vco_out pin); two rows of bias, buffer
and enable devices; the resistors' poly serpentines (R1, R_V2I and the bias
resistors, the tall red bars); the charge pump's NMOS row and its PMOS mirror
bank; and the two rows of MOS caps on top, C1 (12 units) and C2 (the
taller unit at the top right). Digital pins are on the right edge.
Supplies and the two analog pads (vctrl, bias_ref) are on the bottom edge.

![pll_analog layout](analog-layout.png)

To open it yourself: `klayout blocks/pll/analog/layout/pll_analog.gds`. The
generator that draws it is `blocks/pll/analog/layout/gen_pll_analog.py`.
GitHub Pages is on for the repository (warden request 261030-015628,
2026-10-30). Once this branch is on main, the gds workflow's viewer job
publishes a 3D viewer of the tile's GDS at
https://github.com/ihsan-sa/ece298a-pll on every push to main. To open
the tile yourself: `klayout gds/tt_um_ihsan_sa_pll.gds`.

### The loop locking

The loop locking on the transistor-level analog netlist, co-simulated with the
digital RTL. To watch it lock in a waveform viewer without any EDA tree, run
the RTL test of the real top (Icarus Verilog and cocotb). It uses a
behavioural model of the analog macro and takes about a second:

    cd test && make && gtkwave tb.fst   # or surfer tb.fst

The figure is the gate-cosim run of 2026-11-10 (schematic, tt_27c), before
the charge-pump fix (decision 11); the lock records on the submitted macro are
`cosim_corners.json` and `cosim_corners_gl.json`.

![co-simulation lock](cosim-lock.png)

### Post-layout, every corner

![post-layout corners](post-layout-corners.png)

Every corner passes on the submitted layout (2026-12-01). The corners that
bound the range, which the co-simulation also runs:

| Corner | Bounds | Value |
|---|---|---|
| ss_125c_vm10 | lowest VCO frequency with vctrl at vdd | 177.1 MHz |
| ff_m40c_vm10 | highest VCO frequency with vctrl at vdd | 289.8 MHz |
| ff_125c_vp10 | lowest phase margin (P*N = 16, no pad) | 39.77 deg |
| ss_m40c_vm10 | highest phase margin | 51.04 deg |
| ss_125c_vp10 | lowest Kvco | 51.83 MHz/V |
| ff_pss | lowest pump current (dn, code 00) | 13.4 uA |

Two corners used to fail: ff_pss on Kvco (decision 3) and ss_m40c_vm10, where
the bias reference settled in its second DC operating point until task
261030-001020's fix (MN_ST L 2 -> 4 um). Both pass now.

One thing the figure shows that no bound catches: the VCO's range moves a lot
with the corner. With vctrl between 0.3 V and vdd - 0.3 V, the lowest ceiling
is 159.7 MHz (ss_125c_vm10) and the highest floor is 12.3 MHz (ss_pff),
against 7.2 to 201.6 MHz at tt_27c. Every corner reaches the 100 MHz nominal
point and the 150 MHz relock step, but the wider range only holds at typical.
Decision 4 covers it.

## Decisions taken without you, waiting for your review

0. **The loop filter's capacitors are MOS caps, not MIM (a change to the
   netlist you signed off at H1).** Tiny Tapeout's precheck failed the tile
   with "KLayout Checks: Forbidden layer Metal5 found". Tiny Tapeout's GF180
   process has five metal layers with MIM option B, so a MIM cap's top plate
   is Metal5, and Metal5 is reserved for the shuttle. C1 and C2 are now
   `cap_nmos_03v3_b`: NMOS-in-nwell accumulation caps, about 3.98 fF/um2 at
   1.6 V.
   - C1: 420 x 12 um, as 12 units of 35 x 12 um, 20.1 pF. It was a
     100 x 100 um MIM, 20.0 pF.
   - C2: 43 x 12 um, 2.06 pF. It was a 32 x 32 um MIM, 2.05 pF.
   - Area: 5556 um2 of MOS cap against 11024 um2 of MIM. A MOS cap can't sit
     over the other devices the way the MIM did, though, so the macro grows
     from 128 x 180 um to 118 x 256 um at the time (122 x 299 um on the
     submitted layout). It still fits the 1x2 tile.
   - The capacitance falls below about 0.5 V on the gate: 3.6 fF/um2 at
     0.3 V, 9% under nominal. That only matters at the bottom of the tuning
     range (vctrl near 0.3 V, the lowest output frequencies). At the 100 MHz
     point vctrl is about 1.6 V on the schematic and 1.97 V on the submitted
     layout at tt (1.56 to 2.46 V over the six bounding corners).
   - Results at each corner, before and after, are in the table below.
     Undoing it means another way to get 20 pF without Metal5, and none is
     as small.
   The phase margin moves by +0.1 to +0.3 deg and the post-layout VCO by up
   to about 1%. Every pre-layout bound passes at all 31 corners, before and
   after. Post-layout, the same two corners miss as before (ss_m40c_vm10,
   ff_pss).

   Since this table: the MN_ST fix is merged into this layout, and
   chip-flow's extraction stopped counting each net's coupling C twice
   (chip-flow 3c085e6). Rebuilt with both (task 261030-101238),
   pex_pvt passes 30 of 31. ss_m40c_vm10 passes. ff_pss Kvco reads 39.2,
   and the VCO reads about 6% faster at every corner: tt_27c 215.3 MHz at
   vdd-0.3 V, Kvco 77.0 MHz/V. The current numbers per corner are in
   `blocks/pll/analog/reports/recorded/pex_pvt.json`. The table keeps the
   MIM-vs-MOS comparison on one extraction; it is history and does not
   describe the submitted layout.

   Pre-layout (sim_pvt, every bound passes before and after), and post-layout (pex_pvt on the extracted netlist), MIM before / MOS after:

   | corner | phase margin, P*N=16 (deg) | post-layout Kvco (MHz/V) | post-layout f at vdd-0.3 V (MHz) | post-layout Icp up (uA) |
   |---|---|---|---|---|
   | tt_m40c_vm10 | 52.6 / 52.8 | 90.9 / 91.5 | 224.2 / 225.8 | 19.1 / 19.0 |
   | tt_m40c | 51.2 / 51.3 | 77.2 / 78.0 | 215.9 / 218.1 | 19.3 / 19.3 |
   | tt_m40c_vp10 | 48.2 / 48.4 | 58.8 / 59.8 | 184.7 / 188.0 | 19.5 / 19.3 |
   | tt_27c_vm10 | 51.6 / 51.8 | 87.2 / 87.7 | 215.0 / 216.2 | 18.6 / 18.5 |
   | tt_27c | 49.5 / 49.8 | 72.4 / 72.7 | 202.7 / 203.3 | 18.7 / 18.6 |
   | tt_27c_vp10 | 46.0 / 45.8 | 55.2 / 55.4 | 173.5 / 174.2 | 18.8 / 18.7 |
   | tt_125c_vm10 | 49.7 / 49.8 | 80.3 / 80.5 | 197.7 / 198.0 | 17.5 / 17.4 |
   | tt_125c | 46.8 / 47.0 | 64.6 / 64.0 | 180.9 / 179.2 | 17.6 / 17.6 |
   | tt_125c_vp10 | 43.1 / 43.3 | 49.5 / 48.9 | 155.8 / 154.0 | 17.8 / 17.8 |
   | ss_m40c_vm10 | 54.0 / 54.2 | 0.0 / 0.0 | 0.0 / 0.0 | 168.3 / 168.7 |
   | ss_m40c | 53.3 / 53.4 | 67.0 / 67.4 | 188.2 / 189.4 | 17.8 / 17.8 |
   | ss_m40c_vp10 | 52.1 / 52.2 | 57.1 / 57.7 | 179.4 / 181.2 | 18.0 / 17.9 |
   | ss_27c_vm10 | 53.4 / 53.6 | 72.6 / 73.0 | 180.4 / 181.2 | 17.1 / 17.1 |
   | ss_27c | 52.4 / 52.6 | 64.7 / 65.0 | 181.6 / 182.4 | 17.3 / 17.3 |
   | ss_27c_vp10 | 50.7 / 50.8 | 54.1 / 54.2 | 169.9 / 170.3 | 17.4 / 17.4 |
   | ss_125c_vm10 | 52.0 / 52.2 | 68.2 / 68.5 | 169.0 / 169.5 | 16.2 / 16.2 |
   | ss_125c | 51.4 / 51.6 | 60.1 / 60.2 | 168.5 / 168.7 | 16.5 / 16.4 |
   | ss_125c_vp10 | 48.3 / 48.5 | 49.0 / 48.5 | 154.0 / 152.5 | 16.6 / 16.7 |
   | ff_m40c_vm10 | 50.1 / 50.3 | 109.3 / 110.4 | 268.4 / 270.9 | 21.3 / 21.3 |
   | ff_m40c | 46.7 / 46.9 | 82.8 / 83.7 | 231.5 / 234.1 | 21.6 / 21.5 |
   | ff_m40c_vp10 | 42.9 / 43.1 | 62.1 / 63.2 | 195.3 / 198.6 | 21.9 / 21.8 |
   | ff_27c_vm10 | 48.4 / 48.5 | 101.8 / 102.8 | 249.9 / 252.2 | 20.6 / 20.5 |
   | ff_27c | 44.5 / 44.7 | 76.3 / 76.9 | 213.7 / 215.1 | 20.8 / 20.6 |
   | ff_27c_vp10 | 40.7 / 40.8 | 57.4 / 58.1 | 180.9 / 182.9 | 20.9 / 20.8 |
   | ff_125c_vm10 | 45.1 / 45.2 | 89.7 / 89.1 | 220.5 / 219.0 | 19.2 / 19.1 |
   | ff_125c | 40.9 / 41.0 | 66.7 / 66.5 | 187.1 / 186.3 | 19.4 / 19.3 |
   | ff_125c_vp10 | 37.2 / 37.3 | 50.2 / 50.8 | 158.4 / 160.1 | 19.8 / 19.6 |
   | ss_pff | 50.0 / 50.1 | 92.8 / 93.2 | 232.3 / 233.2 | 26.7 / 26.6 |
   | ff_pss | 43.3 / 43.5 | 36.1 / 37.1 | 113.9 / 116.9 | 14.0 / 13.9 |
   | tt_pss | 49.9 / 50.0 | 57.6 / 57.4 | 161.4 / 160.6 | 15.0 / 15.1 |
   | tt_pff | 49.2 / 49.4 | 93.2 / 93.9 | 261.1 / 262.8 | 24.2 / 24.1 |

1. **The analog layout goes ahead to the tile (H2-a9fad5).** The engine
   presented the layout sign-off as challenge H2-a9fad5 on 2026-10-28, on the
   October layout. It is not recorded as approved, and no sign-off has been
   presented for the layout as redrawn since (#65, #72). The tile was built on
   the layout, and
   `blocks/pll/analog/log/H2-proceed.md` records that this was done pending
   your review. If you reject it, the layout is redone and the tile rebuilt.
2. **Digital issue 8, the ss_125C timing waiver (superseded 2026-10-31 by
   decision 7: the digital half now clocks at vco/2 and meets timing with
   margin, no waiver).** The VCO clock was
   constrained per process at its post-layout ceiling plus margin: 3.75 ns
   (267 MHz) at ss, 2.7 ns (370 MHz) at tt and ff. At ss_125C the /2
   prescaler stage misses setup by 0.15 ns, inside the 0.25 ns clock
   uncertainty (at a flat 2.7 ns it missed by 1.2 ns). No flop in the GF180
   library toggles at 2.7 ns at ss.
   It is waived at that corner because the VCO can't go that fast at ss:
   after layout, the fastest corner with slow transistors (ss_pff)
   reaches 263 MHz at the rail (247 before chip-flow's extraction fix),
   and the stage manages 274 MHz. A recovery circuit also pulls the loop back if it
   ever runs away. The approval on record is the lead's under your 10-28
   "i signoff" message, not your own ruling. Details are in issue 8 of
   `blocks/pll/digital/state.json`.
3. **ff_pss Kvco (closed; the 39.2 vs 40 MHz/V miss no longer applies).**
   The miss came from the post-layout bench reading the VCO's top frequency
   while the bias was still settling (commit d04ad79), and from the 40 MHz/V
   floor, which was only a proxy for phase margin. Since then the floor is
   30 MHz/V and the bench also measures the loop's phase margin on the
   extracted netlist (P*N = 16, no pad) with a 30 deg bound. Recorded
   `pex_pvt.json` (cell revision 156aae7): all 31 corners pass. ff_pss
   Kvco 54.2 MHz/V, phase margin 44.9 deg. On the submitted layout
   (2026-12-01) ff_pss reads Kvco 52.3 MHz/V and phase margin 44.2 deg; the
   worst phase margin over all corners is 39.77 deg (ff_125c_vp10) and the
   lowest Kvco 51.83 MHz/V (ss_125c_vp10).
4. **The datasheet's lock range.** `docs/info.md` promises only what every
   post-layout corner reaches: the VCO between about 12.3 and 159.7 MHz, so
   8 x N x f_ref between those, with 100 MHz as the nominal point. Typical
   silicon goes further (7.2 to 201 MHz). Evidence: `vco_f_lo_mhz` and
   `vco_f_hi_mhz` per corner in
   `blocks/pll/analog/reports/recorded/pex_pvt.json`. Before decision 8 the
   every-corner ceiling was 114 MHz (ff_pss).
5. **The tile is 1x2, not 1x1.** Tiny Tapeout's GF180 analog tiles start at
   1x2.
6. **PFD_UP and PFD_DN on `uo[3]` and `uo[4]` in the full tile (done,
   2026-11-10).** The standalone digital harden always had them there, but
   chip-flow used to wire each crossing signal to the analog macro only, so
   in the tile `uo[3:7]` read 0. chip-flow now lets a digital output that
   crosses to the macro keep its pad too (`pad: true` in
   `blocks/pll/interface.yaml`), and the tile is re-hardened with UP on
   `uo[3]` and DN on `uo[4]`; `uo[7:5]` still read 0. The lead decided this
   for the shuttle revision because bring-up needs to see the PFD. Evidence:
   `src/project.v` (the `uo_out` assign), the RTL test `test_pfd_pins` in
   `test/test.py`, and the top gates in `blocks/pll/reports/recorded/`.
   Undoing it is one line in `interface.yaml` and a re-harden.

7. **A divide-by-2 inside the analog macro, first TSPC and since 2026-11-10
   a static master-slave flop (a change to the netlist you signed off at H1;
   2026-10-31, issue #48).** Digital issue 8 (decision 2)
   closed at the slow corner only by a few ps, with no margin, because a
   library flop had to toggle at the VCO's ceiling. Now a 9-transistor TSPC
   flop with D tied to its own output divides the VCO by 2 inside the macro,
   and the digital half clocks at vco/2 through a /4 prescaler. The overall
   ratio (/8) is unchanged.
   - Netlist: block 8 of `blocks/pll/analog/netlist/pll_analog.cir` (14
     devices, all L = 0.28 um), described in `analog/spec/topology.md`
     section 8. `MP_DR` holds the divider's state node high while `pll_en`
     is low, so standby stays static (standby current unchanged, about
     0.15 nA at tt).
   - Pins: the macro's output pin is `vco_div2`; `vco_out` is now an internal
     node, since chip-flow's tile harden requires the macro's pins to be
     exactly the interface's. The analog benches read it as `xdut.vco_out`.
   - Layout: the divider sits in the ring block, right of the output
     inverter. DRC clean, LVS unique match. Post-layout VCO ceilings moved
     at most 0.9% (296.9 MHz at ff_m40c_vm10, was 299.5), and all 31
     post-layout corners pass.
   - Digital timing (PR #50): setup slack at ss is +2.34 ns (it was -0.03
     to +0.004); the first stage would keep up with a VCO near 388 MHz at
     ss. The ss waiver is gone.
   - Cost of undoing it: revert block 8, the layout columns and the
     digital prescaler, and go back to decision 2's waiver.
   - Since 2026-11-10 block 8 is a static master-slave /2 in place of the
     TSPC (every node driven; `blocks/pll/analog/netlist/pll_analog.cir`).
     The numbers above are the TSPC's. On the submitted tile setup worst
     slack is +2.15 ns and hold +0.19 ns (top_harden, 2026-12-01).

8. **A larger V2I resistor and a wider, shorter clamp (a change to the
   netlist you signed off at H1; 2026-11-04, commit e687a1c).** At ff_pss
   the post-layout VCO topped out at 125.6 MHz, below the 150 MHz the loop
   is stepped to (N 2 to 3 at a 6.25 MHz reference). R_V2I grew from 35 to
   43 um long (`rv2i_l`) and the clamp from 40/2 um to 50/1 um (`w_cl`,
   `l_cl`), which lifts the ff_pss ceiling to 168.2 MHz (163.2 MHz on the
   submitted layout, 184.5 MHz with vctrl at vdd; `pex_pvt.json`,
   2026-12-01).
   - Evidence: `blocks/pll/analog/netlist/pll_analog.cir` and
     `gen_pll_analog.py` (the sizes); sim_tt, sim_pvt, drc, lvs,
     bench_strength and release pass; `pex_pvt.json` passes all 31 corners;
     the cosim relocked to 150 MHz at the six bounding corners on that
     cell (`cosim_corners.json` and the gate-level co-sim, 2026-11-04; the
     100-150-100 MHz run `cosim_cov_150.json`, 5/5). On the submitted layout
     the gate-level co-sim relocks to 150 MHz at all six in 3.28 to 4.88 us
     (`cosim_corners_gl.json`, 2026-12-01; `blocks/pll/tb/README.md`).
   - Cost of undoing it: revert the three sizes and the layout, and the
     150 MHz relock step fails at ff_pss again.

9. **The PFD drivers and the top's buffer choice (2026-11-03 and 11-04,
   commits 71e2e1a and e687a1c).** `pfd_up` and `pfd_dn` are driven by
   kept `clkbuf_8` cells, and `blocks/pll/top.override.json` keeps the
   harden from using weak buffer and delay cells, so the resizer, which
   sizes at typical only, can't put an undersized repeater on the line to
   the macro. Evidence: the top gates in `blocks/pll/reports/recorded/`.
   Undoing it is a revert and a re-harden.

10. **The four PFD-cycle stress decks end on a disable tail.** The lock, up,
    dn and swap decks in `blocks/pll/analog/layout_ref/pll_analog_stress.yaml`
    pin vctrl at vdd, so the ring free-runs, and they used to stop at 3.3 us.
    Every fail the old decks reported on the trim layouts was a ring edge
    caught by the last sample: on c21 dn at ff_pss, r1 was at -10.8 mV and
    still falling at 3.3 us. The old deck counted each of those as a fail
    without judging it, and the count moved with wherever the ring happened to
    be when the run stopped.
    - Up to 3.3 us the benches are unchanged. At 3.3 us the PFD pattern has
      stopped, `pll_en` ramps to 0 V over 1 ns, and the run goes on to 3.6 us
      with vctrl and vdd unchanged.
    - Each edge open at 3.3 us now closes inside the run and is judged against
      the 300 mV one-off bound. The disable edge and everything after it are
      judged too, and an edge still open at 3.6 us still fails.
    - The cycle window (2.24 to 3.12 us), the share and peak bounds and the
      100 mV per-cycle bound are unchanged.
    - Cost of undoing it: restore the 3.3 us `.tran`, the 3.3 us vdd hold and
      `ben pll_en 0 v=v(vdd)` in the four benches.

11. **The charge-pump fix (a change to the netlist you signed off at H1;
    2026-11-30, PR #65).** The pump's up and down currents did not match
    within 10 % under mismatch at every corner (`blocks/pll/analog/mc/README.md`,
    the 2026-11-05 tables). The mirror devices' W and L were doubled, and
    vdump and n5 are held in standby. On the changed netlist the mc gate
    passes (2026-11-30): worst-corner up/dn mismatch 8.46 % at ss_pff against
    10 %, yield 0.9999. The tile was re-hardened on the new layout.
    - Cost of undoing it: revert the sizes and the layout, and the mismatch
      bound fails again.
12. **`em_ir` is left as FAIL, not waived.** After the pump fix the analog
    `em_ir` record fails; the EM paths were widened (#65, 2026-11-13 to 11-30)
    and second cuts added at the n-well tap and vbp_vco contacts (#72,
    which closed issue #68, 2026-12-01), and the submitted layout still
    records FAIL.
    Part of what is flagged is the checker charging current to cuts that
    carry none (chip-flow issue #621). The detail is in
    `blocks/pll/analog/reports/em_ir-notes.md`. Nothing is waived, so the
    analog release gate fails on this one record.

## What is left

On the submitted commit:

1. `em_ir` (decision 12; chip-flow issue #621). Issue #68 was closed by
   #72 on 2026-12-01, but em_ir is still recorded FAIL after it.
2. Your review of the layout sign-off H2-a9fad5 (decision 1) and of the
   decisions above.
3. Issue #62 (the pump's net offset at mid-range vctrl): re-measured on the
   submitted layout (PR #78, `analog/reports/recorded/spo_pex.json`), 75 to
   97 ps at the lock point and 66 to 129 ps at mid-range at tt and ff, above
   the ±30 ps target, so it stays open. Issue #66 (13 standby holds not yet
   declared in `spec.yaml`) is open.
