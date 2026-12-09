# The PLL paper

[paper.pdf](paper.pdf): the design and its results written up as a paper, with
figures drawn from the results this repository records.

    make figs     # redraw figs/ from the recorded reports (uv, no EDA tools)
    make          # build paper.pdf (pdflatex)

The paper describes the revision submitted to Tiny Tapeout on 2026-12-06
(commit 18f129f, 2026-12-01). Every figure is drawn from a report recorded in
`blocks/pll/reports/recorded/`, `blocks/pll/analog/reports/recorded/`,
`blocks/pll/reports/loop_model.json` or `blocks/pll/log/cosim_corners*/`;
`make_figs.py` names the file each one reads.

`data/` and `sims/` are from an earlier revision (the VCO tuning curves and
the TSPC divider waveform); the submitted design no longer has a TSPC
divider, and the current paper uses neither folder.
