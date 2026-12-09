#!/usr/bin/env python3
"""Charge-pump static phase offset (SPO) on the extracted pll_analog.

Runs the overlap bench (tb/pll_analog_overlap_tb.cir, as the sim gate rendered
it in log/sim/) with the netlist include swapped for the extracted cell
(log/pex_pvt/pll_analog.pex.ordered.spice), at vctrl = 0.3 V, vdd/2,
vdd - 0.3 V and, with --lock, at the 100 MHz lock voltage per corner. For each
point it prints the signed net charge Q per 1 ns UP+DN overlap (positive into
vctrl) and the SPO the loop settles at to cancel it, with mc/mc_mismatch.py's
definition: spo_ps = -Q/Idn if Q > 0, -Q/Iup if Q < 0 (UP lead positive).
Icp UP/DN (code 00) per corner come from reports/recorded/pex_pvt.json.

Usage (from blocks/pll/analog; stdlib only, ngspice runs through chip-flow's eda):
  python3 tb/spo_pex.py [--out reports/recorded/spo_pex.json]
"""
import argparse
import concurrent.futures as cf
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

A = Path(__file__).resolve().parents[1]
PEX = A / "log" / "pex_pvt" / "pll_analog.pex.ordered.spice"
PVT = A / "reports" / "recorded" / "pex_pvt.json"
# The issue-62 corners (ss / tt / ff at their supply extremes) and the vctrl
# where the loop sits at 100 MHz (analog/jitter bench on this layout, Dec 7;
# ff from ff_125c_vm10, the nearest corner it ran).
CORNERS = {"ss_125c_vm10": 1.988, "tt_27c": 1.973, "ff_m40c_vp10": 1.555}


def deck(corner: str, vcs: list[float]) -> str:
    src = A / "log" / "sim" / f"pll_analog_overlap_tb__{corner}.cir"
    t = src.read_text()
    t, n = re.subn(r"^\.include '[^']*/netlist/pll_analog\.cir'$", f".include '{PEX}'", t,
                   flags=re.M)
    assert n == 1, f"{src}: netlist include not found"
    t, n = re.subn(r"^foreach vc .*$", "foreach vc " + " ".join(f"{v:g}" for v in vcs), t,
                   flags=re.M)
    assert n == 1, f"{src}: foreach not found"
    t = t.replace("  let x = abs(qev)*1e15\n",
                  "  let x = abs(qev)*1e15\n  let qf = qev*1e15\n  echo \"SPOQ $vc $&qf\"\n")
    assert "SPOQ" in t
    return t


def vdd_of(corner: str) -> float:
    t = (A / "log" / "sim" / f"pll_analog_overlap_tb__{corner}.cir").read_text()
    return float(re.search(r"^\.param vddp=(\S+)", t, re.M).group(1))


def run(corner: str, vcs: list[float], work: Path) -> list[tuple[float, float]]:
    cir = work / f"ov_{corner}.cir"
    cir.write_text(deck(corner, vcs))
    eda = Path(os.environ.get("CHIP_FLOW_HOME", "/opt/chip-flow")) / "bin" / "eda"
    p = subprocess.run([str(eda), "ngspice", "-b", cir.name], cwd=work, capture_output=True, text=True,
                       timeout=1800)
    qs = [(float(a), float(b)) for a, b in re.findall(r"^SPOQ (\S+) (\S+)", p.stdout, re.M)]
    if len(qs) != len(vcs):
        raise RuntimeError(f"{corner}: {len(qs)}/{len(vcs)} points\n{(p.stdout + p.stderr)[-600:]}")
    return qs


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--out", help="write the table as JSON here")
    ap.add_argument("--no-lock", action="store_true", help="skip the lock-voltage point")
    a = ap.parse_args()
    measured = json.loads(PVT.read_text())["facts"]["measured"]
    jobs = {}
    for c, vlock in CORNERS.items():
        v = vdd_of(c)
        jobs[c] = [0.3, v / 2, v - 0.3] + ([] if a.no_lock else [vlock])
    out = {"extracted": str(PEX.relative_to(A)), "convention":
           "q_fc > 0 is net charge into vctrl; spo_ps = -Q/Idn if Q > 0 else -Q/Iup",
           "corners": {}}
    with tempfile.TemporaryDirectory(prefix="spo_pex_") as w, \
            cf.ThreadPoolExecutor(len(jobs)) as ex:
        futs = {c: ex.submit(run, c, vcs, Path(w)) for c, vcs in jobs.items()}
        for c, f in futs.items():
            iu = measured[c]["icp_up_code00_ua"]
            idn = measured[c]["icp_dn_code00_ua"]
            pts = []
            for i, (vc, q) in enumerate(f.result()):
                spo = -q * 1e-15 / ((idn if q > 0 else iu) * 1e-6) * 1e12
                pts.append({"vctrl_v": vc, "point": ["low", "mid", "high", "lock"][i],
                            "q_fc": round(q, 4), "spo_ps": round(spo, 1)})
            out["corners"][c] = {"icp_up_ua": round(iu, 3), "icp_dn_ua": round(idn, 3),
                                 "points": pts}
            print(f"{c:14s} " + "  ".join(f"{p['point']} {p['vctrl_v']:.3f} V: "
                                          f"{p['q_fc']:+.3f} fC {p['spo_ps']:+.1f} ps"
                                          for p in pts))
    if a.out:
        Path(a.out).write_text(json.dumps(out, indent=1) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
