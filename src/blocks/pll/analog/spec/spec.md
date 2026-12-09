# pll_analog - analog side of the charge-pump PLL (spec)

Written from `brief/spec.md` alone (the reviewed proposal is the brief's
source, not re-read here). GF180MCU, 3.3 V, a hard macro inside the Tiny
Tapeout GF180 analog-tile top `tt_um_ihsan_sa_pll`. The machine-checkable
half is `spec/spec.yaml`; measure names there are load-bearing.

## Behaviour

The cell is the charge pump, the passive loop filter, the current-starved
ring VCO and their bias. PFD, /8 prescaler, /N divider, lock detector and
control decoding are digital and outside this cell.

1. **Charge pump.** Switched PMOS (UP) and NMOS (DN) current sources from a
   mirror off the bias. `pfd_up` = 1 sources Icp into `vctrl`; `pfd_dn` = 1
   sinks Icp; both low holds the node; both high (PFD reset overlap, about
   1 ns) nets as close to zero charge as matching allows. Trim codes
   `cp_trim1:0` select the mirror ratio. Chosen steps (mirror units
   4:5:6:8):

   | code (trim1 trim0) | Icp nominal |
   |---|---|
   | 00 | 20 uA |
   | 01 | 25 uA |
   | 10 | 30 uA |
   | 11 | 40 uA (2x, the fix for low damping at P*N = 32-40) |

   Concerns: UP/DN mismatch against `vctrl` over the tuning range (static
   phase offset, reference spur), charge sharing at switching. A unity-gain
   buffer equalising the switch nodes is added only if ngspice shows the
   overlap charge or mismatch bound is missed without it.
2. **Loop filter.** Series R1-C1 with shunt C2 on `vctrl`: R1 about
   22 kOhm, C1 about 20 pF, C2 about 2 pF (estimate), for fn about 400 kHz
   and zeta about 0.55 at P*N = 16 with Kvco about 2*pi*100 MHz/V. `vctrl`
   goes to pad `ua[0]`, so up to 5 pF of pad sits in parallel with C2; C2 is
   sized with the pad included. C1 (20 pF) is the area risk: if it does not
   fit the footprint, that is raised in OPEN, never shrunk silently
   (capacitance at `ua[0]` adds to C2, not C1).
3. **VCO.** Current-starved inverter ring, odd stage count from the ngspice
   sweep; `vctrl` sets the starving current. Positive Kvco (higher `vctrl`,
   higher frequency - the digital PFD polarity assumes this), monotonic at
   every corner, about 50-200 MHz at typical, up to about 363 MHz at the
   fast/cold/low-supply corner with `vctrl` at the rail (370 MHz ceiling,
   the 2.7 ns the digital side is timed at), Kvco about 100 MHz/V (estimate). Output
   buffered to a full-swing 3.3 V CMOS clock `vco_out` with rise/fall
   <= 0.15 ns at 333 MHz. Since 2026-10-31 (issue #48) `vco_out` is
   internal: it clocks the macro's static /2, whose output `vco_div2` is the
   pin the digital half takes, so the digital side is timed at half the
   VCO's ceiling (section 8 of topology.md). The figures in this item are
   the October estimates. On the submitted layout the typical range is about
   7.2 to 201.6 MHz, the post-layout ceilings at vctrl = vdd are 177.1 to
   289.8 MHz, and `vco_div2` is timed at 5.4 ns (7.5 ns at ss), twice each
   process's ceiling period with margin.
4. **Bias.** One reference current for pump mirror and VCO. `bias_ref` goes
   to pad `ua[1]` for an optional external resistor to ground; the cell must
   work with `ua[1]` floating (internal default bias) and survive probe /
   ESD-class capacitance on it.
5. **Power-down.** `pll_en` = 0 turns off pump, bias and VCO (`vco_out` held
   static, no oscillation, standby current reported); `pll_en` = 1 enables
   them. Quasi-static input.

## Interface

Supply: one `vdd` at 3.3 V nominal (+-10 % over corners), one `vss`. The
`.subckt pll_analog` pins are exactly the six `interface.yaml` signals, the
two `ua_pins`, `vdd` and `vss` - ten pins, no other (`vco_div2` took `vco_out`'s place on 2026-10-31, issue #48). Renaming, widening or
adding one goes back through the msde `split` step.

| Pin | Dir | Level | Domain | Meaning |
|---|---|---|---|---|
| `vco_div2` | a2d out | cmos_3v3 | clk_free | the VCO clock divided by 2 (static master-slave /2 on the internal `vco_out`, issue #48), to the digital /4 prescaler, up to 185 MHz |
| `pfd_up` | d2a in | cmos_3v3 | clk_ref | UP pulse, active high, source Icp into `vctrl` |
| `pfd_dn` | d2a in | cmos_3v3 | clk_fb | DN pulse, active high, sink Icp from `vctrl` |
| `pll_en` | d2a in | cmos_3v3 | clk_ref | 1 = run, 0 = pump, bias, VCO off |
| `cp_trim0` | d2a in | cmos_3v3 | clk_ref | pump trim bit 0 |
| `cp_trim1` | d2a in | cmos_3v3 | clk_ref | pump trim bit 1 |
| `vctrl` | analog pad | analog | - | loop filter node, pad `ua[0]` (up to 5 pF) |
| `bias_ref` | analog pad | analog | - | optional external bias resistor node, pad `ua[1]` |
| `vdd` | supply | 3.3 V | - | the one supply pin |
| `vss` | ground | 0 V | - | the one ground pin |

Digital inputs present a CMOS-gate load (no DC current); the inversion for
the PMOS UP switch is inside the cell. `vco_div2` is the only logic output.
`vctrl` and `bias_ref` go straight to the pads and never to the digital
side. No split (standard-cell) devices live in this macro.

### Corners

The brief asks for typ/fast/slow process, supply +-10 %, -40 to 125 C:
`spec.yaml` declares the grid {typical, ss, ff} x {-40, 27, 125} C x
{-10, 0, +10} % = 27 corners, plus the transistor/resistor skew corners
`ss_pff` (ss, 125 C, -10 %, fast R and C) and `ff_pss` (ff, -40 C, +10 %,
slow R and C) through the grid's `extra`. The engine appends `tt_pss` and
`tt_pff` (typical transistors at each RC extreme) because the netlist uses
poly resistors (and, until 2026-10-30, MIM caps; the loop filter is MOS caps now): 31 corners. Names follow `corners.py`: `tt_27c`,
`ss_125c_vm10`, `ff_m40c_vp10` (the brief's ff_n40C_3v60), etc.

### Measures (ngspice)

Conditions unless stated: `pll_en` = 1, `cp_trim` = 00, `bias_ref`
floating (internal default), `vco_div2` loaded with 30 fF; the benches read
the internal `vco_out` as `xdut.vco_out` (until 2026-10-31 it was the pin,
loaded with 15 fF). The `vctrl`
tuning range for the pump measures is 0.3 V to (vdd - 0.3 V): the brief's
"0.3-3.0 V" cannot be met at vdd - 10 % = 2.97 V, so the upper end tracks
the rail. Rise/fall are 20 %-80 %. "all" = all 31 corners.

| Measure | Bound | Corners | What it is |
|---|---|---|---|
| `icp_up_code00_ua` | 12..30 | all | UP source current, mid-range `vctrl` (vdd/2), code 00 (20 uA nominal, -40/+50 % over PVT and resistor skew) |
| `icp_dn_code00_ua` | 12..30 | all | DN sink current, same conditions |
| `icp_up_code00_tt_ua` | 18..22 | tt_27c | code 00 nominal check (20 uA +-10 %) |
| `icp_up_code01_ua` | 15..37.5 | all | code 01 (25 uA nominal, -40/+50 % over PVT and resistor skew) |
| `icp_up_code10_ua` | 18..45 | all | code 10 (30 uA nominal, -40/+50 %) |
| `icp_up_code11_ua` | 24..60 | all | code 11 (40 uA nominal, -40/+50 %) |
| `icp_code11_over_code00_ratio` | 1.8..2.2 | all | the codes reach 2x |
| `cp_updn_mismatch_pct` | <= 10 | all | max of 100*abs(Iup-Idn)/Icp over the `vctrl` range (systematic: sim_pvt runs with the statistics off. GF180 MOS models do carry per-instance mismatch, which this bound does not hold under at every corner: `mc/README.md`) |
| `cp_overlap_net_charge_fc` | <= 10 | all | abs net charge into `vctrl` per event with both inputs high for 1 ns, incl. charge sharing |
| `vctrl_leak_off_na` | <= 1 | all | abs current into `vctrl` with both inputs low, over the range |
| `ol_pm_pn16_nopad_deg` | >= 45 | tt_27c | open-loop phase margin, pump-filter-VCO with ideal 1/16 divider, no pad |
| `ol_pm_pn16_nopad_pvt_deg` | >= 30 | all | same definition as `ol_pm_pn16_nopad_deg`, at every corner: loop gain Icp*Kvco moves ~4.6x over PVT and resistor skew, and 30 deg is the floor across corners |
| `ol_pm_pn16_pad5p_deg` | >= 25 (warn) | tt_27c | same with 5 pF on `vctrl` (reported; brief estimate 32) |
| `ol_fc_pn16_nopad_khz` | 200..1000 (warn) | tt_27c | unity-gain crossover, P*N = 16, no pad |
| `ol_pm_pn8_nopad_deg` | >= 30 (warn) | tt_27c | phase margin at P*N = 8 |
| `ol_pm_pn40_nopad_deg` | >= 30 (warn) | tt_27c | phase margin at P*N = 40 |
| `vco_kvco_mhz_per_v` | 40..250 | all | mean df/dv over the tuning range |
| `vco_df_dv_min_mhz_per_v` | >= 0 | all | minimum df/dv step of the sweep: monotonic, positive Kvco |
| `vco_fmin_tt_mhz` | <= 50 | tt_27c | frequency at the low end of the range |
| `vco_fmax_tt_mhz` | >= 200 | tt_27c | frequency at the high end of the range |
| `vco_fmax_ff_mhz` | 150..370 | all | frequency at `vctrl` = vdd: the VCO's ceiling, held under the 370 MHz (2.7 ns) the digital timing is closed at, and over the 150 MHz lock point every corner keeps |
| `vco_out_swing_pct_vdd` | >= 90 | all | (Vhigh - Vlow)/vdd on the internal `vco_out` |
| `vco_out_tr_ns` | <= 0.15 | ff_m40c_vp10, tt_27c | rise 20-80 % at maximum frequency, internal `vco_out` into the /2 |
| `vco_out_tf_ns` | <= 0.15 | ff_m40c_vp10, tt_27c | fall, same |
| `vco_out_duty_pct` | 40..60 | all | duty at mid-range `vctrl` |
| `presc_div2_ratio` | 0.99..1.01 | ff_m40c_vp10, tt_27c | the macro's /2 (vco_out -> vco_div2, loaded by one `inv_1` and 30 fF): f(vco_div2) / (f_vco/2) |
| `presc_ckq_r_ns`, `presc_ckq_f_ns` | <= 0.5 | tt_27c | vdd/2 on the clocking `vco_out` rise to vdd/2 on `vco_div2`, rising and falling |
| `presc_tr_ns`, `presc_tf_ns` | <= 0.15 | tt_27c | `vco_div2` 20-80 %, same load |
| `presc_duty_pct` | 40..60 | tt_27c | `vco_div2` duty |
| `standby_current_ua` | <= 1 | all | vdd current with `pll_en` = 0 |
| `vco_out_off_toggles` | 0 | all | `vco_out` transitions with `pll_en` = 0 (held static) |
| `startup_time_us` | <= 5 | all | `pll_en` rise to a running, full-swing `vco_out`, with 5 pF on `vctrl` and on `bias_ref` |

Post-layout (`post_layout_bounds`): `icp_up_code00_ua`, `icp_dn_code00_ua`
(12..30), `vco_kvco_mhz_per_v` and `vco_fmax_tt_mhz` (>= 200, added
2026-10-28 after the first extraction read 154.8 MHz) re-simulated from the
extracted netlist at typical hold the same bounds. Since 2026-10-30 the
post-layout bounds also hold `ol_pm_pn16_nopad_pvt_deg` (>= 30 at every
corner), and Kvco's post-layout floor is 30 MHz/V (revision 2026-10-30).
Both are in the post-layout bench's `.bounds.json`, which pex_pvt scores;
`spec.yaml`'s `post_layout_bounds` holds Kvco at 30 since 2026-11-01, and has
no margin key. Monte Carlo gate since 2026-11-01 (`mc` in `spec.yaml`, H2's ruling
on the person's "H2 decides"): 30 samples per bench at typical, device mismatch
on. It does not see the corners where `cp_updn_mismatch_pct` goes over its bound
(ff_pss, ff_m40c_vp10); those rates are in `mc/README.md`, which also has what
the outside runs cover. GF180 poly models have no per-instance mismatch; the MOS
models do (`.lib fets_mm`, off by default through `sw_stat_mismatch`). This note
said otherwise until 2026-11-01.

### Revision 2026-10-10 (H1)

The charge-pump bias is Vgs/R self-biased, so the worst Icp is not at the
grid's ss/ff corners (slow transistors partly cancel slow resistors) but at
transistor/resistor skews: a scratch `sim_run` at code 00 read 14.25 uA
(ff_pss) to 27.06 uA (ss_pff), about 12.3..29.2 uA with temperature
extrapolated, against 15.09..24.68 uA over the 27-point grid. The range is
already centred on ~20 uA, so re-centring the bias buys nothing; the old
+-25 % windows were a proxy for loop gain, which moves ~4.6x (Kvco
49.7..115 MHz/V), so the Icp windows were widened to the skew spread plus
margin and the real requirement, a stable loop, is now
`ol_pm_pn16_nopad_pvt_deg` >= 30 deg at every corner. `passive_skew_corners`
(ss_pff, ff_pss) could not then be added alongside the 27-point grid (engine
gap, reported to chip-flow), so the skew numbers above come from a scratch
run, not a gate. That run's 331.75 MHz at `tt_pff` was mislabelled here as
fmax at `vctrl` = vdd: it is `vco_fmax_tt_mhz`, the frequency at
`vctrl` = vdd - 0.3 V. At `vctrl` = vdd, `tt_pff` reads 346.0 MHz, and
ff_m40c_vm10 (fast, cold, LOW supply) 362.9 MHz, both above the 333 MHz the
bound held at ff_m40c_vp10 alone (264.8 MHz there).

### Revision 2026-10-28 (after H1, the open items)

The owner approved H1-ada9eb (`log/H1-signoff.md`) and the open items it
carried are closed in the spec:

1. The skew corners `ss_pff` and `ff_pss` are swept (`corners.extra`), so
   every "all" measure is scored at them by the gates.
2. `vco_fmax_ff_mhz` is scored at every corner, against 370 MHz: the VCO
   peaks at fast, cold, low supply, not high, and the digital timing is
   rerun with the VCO clock at 2.7 ns to match. Its floor is 150 MHz, the
   highest lock point every corner keeps: at `ff_pss` the VCO tops out near
   158 MHz, so the 160 and 200 MHz lock points are lost there and the PLL
   works over a narrower range (the proposal's lock table leaves a lock
   point inside every corner's band); 200 MHz at typical stays
   `vco_fmax_tt_mhz`'s.
3. The mislabelled frequency above is corrected.
4. Period jitter is no longer a spec measure (see "Period jitter").

### Revision 2026-10-30 (post-layout: ff_pss Kvco and the loop margin)

The extracted layout read Kvco 36.1 MHz/V at `ff_pss` against the 40 floor,
and the open question was whether to shorten `R_V2I` or move the bound.
Neither: the miss was mostly the bench's. `ff_pss` is the corner where the
VCO's current ceiling (MN_CL, a copy of Ib, which the slow resistor cuts by
about a third) caps the top of the range: f(vdd-0.3) and f(vdd) are within
0.5 % of each other, so the mean slope is set by the ceiling, and a
shorter `R_V2I` would only reach that ceiling at a lower `vctrl`, leaving
the mean slope where it is. The ceiling was also read too early: the
post-layout bench measured the top of the range 10..45 ns into a tran whose
bias still settles from the op (the ring starts from its balance point), 4-8 % under the
settled frequency. Read over 100..250 ns, `ff_pss` reads f(vdd-0.3) 128.0
MHz (was 117.9) and Kvco 40.7 MHz/V, and all 31 corners pass.

That was 2 % over the floor, so the loop's own requirement is now gated
post-layout too: `ol_pm_pn16_nopad_pvt_deg` >= 30 at every corner, the
pre-layout ol bench's definition (P*N = 16, no pad) with the extracted Icp,
the extracted Kvco and Z(vctrl) of the extracted netlist (ring node r1 held
for the ac, so its balance-point op doesn't put a right-half-plane pole in
Z). At `ff_pss` the margin stays >= 30 down to a Kvco of about 20 MHz/V
(Icp 13.8 uA, the extracted filter: 36 degrees at 30 MHz/V, 30.2 at 20),
and the local slope where the PLL locks at 100 MHz is well above the mean:
about 69 MHz/V between vctrl 2.1 and 2.4 V.

Then the loop filter's C1/C2 became MOS caps (task 261030-011402), and on
that layout `ff_pss` reads 39.9 MHz/V with a 40.3 degree margin. So the
post-layout Kvco floor is 30 MHz/V (was 40), where `ff_pss`'s margin is
still about 36 degrees. The floor stood in for the margin, which is now
bounded itself, and R_V2I stays as signed off. Over the 31 corners the
margin reads 34.5 (ff_125c_vp10) to 52.9 degrees.

The ceilings the digital side is timed against move with the settled
reading: ss 263.3 MHz (ss_pff), tt 290.7 (tt_pff), ff 299.5
(ff_m40c_vm10), all under 370. At ff_pss the ceiling is 126.4 MHz, so
post-layout the PLL keeps lock points up to about 120 MHz there, not 150;
the 100 MHz nominal point stays inside every corner's band.

*Superseded by the submitted layout.* The figures in this revision are the
October layout's. The netlist changed three times after it (the larger V2I
resistor and clamp, decision 8 in `docs/review/README.md`; the static /2;
the pump fix, decision 11), and on the submitted layout (18f129f,
`reports/recorded/pex_pvt.json`, 2026-12-01) all 31 corners pass with: phase
margin 39.77 (ff_125c_vp10) to 51.04 degrees (ss_m40c_vm10); Kvco 51.8
(ss_125c_vp10) to 103.4 MHz/V (ff_m40c_vm10), ff_pss 52.3; ceilings at
vctrl = vdd 177.1 (ss_125c_vm10) to 289.8 MHz (ff_m40c_vm10), ff_pss 184.5.
So ff_pss reaches the 150 MHz relock point again.

### Revision 2026-11-29 (the macro clock's period margin, 0.25 to 0.30)

The pump layout carries more wiring capacitance on the ring nodes than the
layout before it, so the VCO's post-layout ceilings dropped: the `vco_div2`
periods that `macro_timing` reads from the record are now tt 7.252, ss 8.353
and ff 6.903 ns. The digital side is still timed at tt 5.4, ss 7.5 and
ff 5.4 ns, which is 25.5 %, 10.2 % and 21.8 % under those (ss was 2.3 %
under its previous ceiling). Timing a shorter period than the VCO can reach
is the safe direction. tt is past the old margin of 0.25, so
`period_margin` is 0.30: this leaves about 4 points before another layout
change trips it, and a stale record is still caught. The check that refuses
a clock longer than the ceiling is unchanged, as are the SDC and the
scoring. tt and ff follow the 370 MHz ceiling of `vco_fmax_ff_mhz`
(Revision 2026-10-28), not the post-layout reading.

Also in this revision, `post_layout_bounds.vco_fmax_tt_mhz` now says
`corners: [tt_27c]`. That is the scope the block always had (the measure's
name, its `measures` entry and the pex bench sidecar); written without it,
chip-flow's `spec_lint` reads the bound as all corners and fails the
mismatch. The limit, the sidecar and what is scored are unchanged. The
200 MHz figure is a typical-corner one: slow corners read well under it.

### Period jitter (estimate, not gated)

ngspice has no device transient noise, and the ring nodes are internal to
the subckt, so no bench here can print a period jitter. A separate estimate
with `trnoise` sources sized from the device models and added to the ring
read about 1.2 ps rms at typical and 2.5 ps rms at slow and hot, over 30-36
periods (+-30 %), leaving out flicker noise and loop-filter noise. The old
warning bound was 10 ps rms; the digital timing waiver needs far less than
the margin that leaves. The measure was a warning that never printed at any
run, so it is replaced by this note rather than kept as a permanent miss.

### Layout (checked by later gates, not by ngspice)

Generator-based; Magic and KLayout DRC clean; netgen LVS clean against the
sized netlist; C1 area reported. The footprint must leave room for the
digital side on the two-tile analog footprint, and the `vco_div2` pin sits
on the edge nearest the prescaler.

### Out of scope here

Full-loop lock (< 50 us), reference spur and divided frequency against the
reference are msde cosim measures at the top level.
