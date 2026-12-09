#!/usr/bin/env python3
"""How much of the gate-level co-sim's static phase offset is clock tree.

test_pll_cosim.py measures the offset as clk_fb's rise minus the nearest clk
rise, at the tile's clk pin and at uo_out[1], where the glsim harness
(cosim_gl.py) takes clk_fb from the gate-level netlist. The loop lines the edges up at the PFD's two flops instead (_164_ on
clk, _165_ on clk_fb_int). So the probes see, with the edges aligned at the
flops:

    clk_fb - clk = A - B + C
    A: clk pin -> clkbuf_0_clk -> clkbuf_2_1__f_clk -> _164_.CLK (UP flop)
    B: clk_fb_int -> clkbuf_regs_1_clk_pre -> 2 clkbufs -> _165_.CLK (DN flop)
    C: clk_fb_int -> 2 clkbufs -> u_clk_fb_obuf -> _192_ -> uo_out[1] (the probe)

This sums the SDF's rising IOPATH and INTERCONNECT delays (typ value) along
each path, for every SDF in tb/gl. It leaves out the pump: whatever offset
the charge pump needs to null its net charge (analog/reports/recorded/
spo_pex.json, under 0.1 ns at lock) adds to this.
Usage: python3 blocks/pll/tb/clock_tree_offset.py
"""
import json
import re
import sys
from pathlib import Path

GL = Path(__file__).resolve().parent / "gl"
RECORD = GL.parents[1] / "reports" / "recorded" / "cosim_corners_gl.json"


def mid(triple: str) -> float:
    vals = [float(x) for x in triple.strip("()").split(":") if x]
    return vals[len(vals) // 2] if vals else 0.0


def plain(name: str) -> str:
    return name.replace("\\", "")


def parse(text: str):
    cells = {}
    for m in re.finditer(r"\(INSTANCE\s+([^)]*)\)(.*?)(?=\(CELL\s|\Z)", text, re.S):
        cells[plain(m.group(1).strip())] = m.group(2)
    wires = {}
    for m in re.finditer(r"\(INTERCONNECT\s+(\S+)\s+(\S+)\s+(\([^)]*\))", text):
        wires[plain(m.group(2))] = max(wires.get(plain(m.group(2)), 0.0), mid(m.group(3)))
    return cells, wires


def path(cells, wires, bufs, end):
    t = 0.0
    for inst in bufs:
        t += wires.get(inst + ".I", 0.0)
        m = re.search(r"\(IOPATH\s+I\s+Z\s+(\([^)]*\))", cells[inst])
        t += mid(m.group(1))
    return t + wires.get(end, 0.0)


def main() -> int:
    tree = {}
    for sdf in sorted(GL.glob("*.sdf")):
        cells, wires = parse(sdf.read_text())
        a = path(cells, wires, ["clkbuf_0_clk", "clkbuf_2_1__f_clk"], "_164_.CLK")
        b = path(cells, wires, ["clkbuf_regs_1_clk_pre",
                                "clkbuf_0_u_ihsan_sa_pll.clk_fb_int_regs",
                                "clkbuf_1_0__f_u_ihsan_sa_pll.clk_fb_int_regs"], "_165_.CLK")
        c = path(cells, wires, ["clkbuf_0_u_ihsan_sa_pll.clk_fb_int",
                                "clkbuf_1_0__f_u_ihsan_sa_pll.clk_fb_int",
                                "u_ihsan_sa_pll.u_clk_fb_obuf", "_192_"], "uo_out[1]")
        corner = sdf.name.split("__")[-1].replace(".gen", "").replace(".sdf", "")
        tree[corner] = a - b + c
        print(f"{corner:16s} A {a:.3f}  B {b:.3f}  C {c:.3f}  clock-tree part {a - b + c:.2f} ns")
    if RECORD.exists():
        print(f"\nagainst {RECORD.name} (the SDF each corner ran with):")
        for r in json.loads(RECORD.read_text())["facts"]["results"]:
            spo = r["measures"].get("static_phase_offset_ns")
            part = tree.get(r.get("sdf"))
            if spo is None or part is None:
                continue
            print(f"{r['corner']:14s} offset {spo:.2f}  clock tree {part:.2f}  "
                  f"rest {spo - part:.2f} ns ({part / spo:.0%} clock tree)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
