# The PLL's RTL test

A [cocotb](https://docs.cocotb.org/en/stable/) test of the Tiny Tapeout top
(`tb.v` wraps `tt_um_ihsan_sa_pll`) with the real digital core from `src/` and
a behavioural model of the analog macro, `pll_analog_model.v`, in place of
the transistor-level cell. It shows the loop working from the pins a user has.
The `test` workflow runs it on every push.

| Test | What it checks |
|---|---|
| `test_lock_100mhz` | 6.25 MHz × 16 (N = 2): `lock` (uo[2]) rises within 60 µs, and the feedback clock (uo[1]) and the VCO / 8 on uo[0] run at the frequencies 8 × N × f_ref predicts, within 0.1 % |
| `test_lock_150mhz_obs16` | 6.25 MHz × 24 (N = 3) with `ui[7]` high, so uo[0] carries the VCO / 16 |
| `test_lock_100mhz_n1_trim11` | 12.5 MHz × 8 (N = 1) with the pump trim at code 11 (`uio[1:0]`) |
| `test_pfd_pins` | locked at 100 MHz, the PFD's UP (uo[3]) and DN (uo[4]) each pulse once per reference period |
| `test_disabled` | with `ui[6]` (PLL_EN) low the VCO is off and `lock` stays low |

The model's numbers (the VCO's f(vctrl), the pump current per trim code and
the loop filter) are `blocks/pll/tb`'s calibration of the schematic netlist at
tt_27c, recorded on 2026-10-31. That was before the static /2 replaced the
TSPC and before the charge-pump fix (#65), so the model is a stand-in for the
digital test, not a record of the submitted macro's numbers. The
transistor-level loop on the submitted macro is `blocks/pll/tb`'s
co-simulation (`docs/review/stages.md`, `cosim_corners`).

These files are copies: `blocks/pll/tt/test/` holds the originals and
`python3 blocks/pll/tt/assemble.py` puts them here (this README aside).

## How to run

With Icarus Verilog and cocotb 2.0 (`pip install -r requirements.txt`):

```sh
make -B
```

`make` returns success even when a test fails; the results are in
`results.xml`.

For a gate-level run, copy the tile's netlist to `gate_level_netlist.v`
(the gds workflow does this) and run:

```sh
make -B GATES=yes
```

The waveform is `tb.fst`; `gtkwave tb.fst tb.gtkw` or `surfer tb.fst` opens it.
