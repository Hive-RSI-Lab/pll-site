# `em_ir` notes for the analog macro

`em_ir` is recorded as **FAIL** (`recorded/gate-em_ir.json`). Nothing is
waived, and the check and its limits are unchanged. The release gate fails
on this record.

The record of what is still flagged on this layout is
[issue #68](https://github.com/ihsan-sa/ece298a-pll/issues/68). It has:

- the six places that are worse than `main` by the check, each a named
  exception with a bound on the current it can really carry;
- the worst flag per net, kind and measure against `main`;
- every flagged place, DC wires over the limit first;
- what the run did with `a_19434_n100`, which the extraction does not always
  resolve the same way (chip-flow#614);
- two via edits moved out of the 1 um charge rule, with the flag before;
- the note on that rule (chip-flow#621).

The bounds per corner are in `em_ir-bounds-tran.json` and
`em_ir-bounds-op.json` (mA).

The two follow-ups #68 listed are in this layout:

- the n-well tap at (0.37, 43.82) has a 2x7 via1 array, and its flag is gone;
- every `vbp_vco` gate head on the y 15.78 row has two contacts, and the
  flag at (15.94, 15.78) is gone.

The 1.54 mA (ff_125c) charge that #68 listed against (15.94, 15.78) now
shows on the single contact at (98.81, 30.25), a `vbn_vco` poly gate head
that carries no DC current; the check names it with `vdd` current. The
charge comes from 64 vdd cut segments that the extraction places under the
vdd M1 plate (x 37 to 94 um) with no drawn cut within 1 um. The check
charges them to the nearest array with the fewest cuts, so adding a cut
moves the charge to the next single cut rather than removing it
(chip-flow#621).

It refers to the analog GDS with sha256 starting `3017500c`. If the layout
changes, the issue no longer describes it.
