set circuit1 [readnet spice <path>/tt_um_ihsan_sa_pll.extracted.spice]
set circuit2 [readnet verilog /dev/null]
readnet spice <path>/gf180mcu_fd_sc_mcu7t5v0.spice $circuit2
readnet spice <path>/gf180mcu_fd_io.spice $circuit2
readnet spice <path>/gf180mcu_ef_io.spice $circuit2
readnet spice <path>/pll_analog.spice $circuit2
readnet verilog <path>/tt_um_ihsan_sa_pll.pnl.v $circuit2
lvs "$circuit1 tt_um_ihsan_sa_pll" "$circuit2 tt_um_ihsan_sa_pll" <path>/gf180mcuD_setup.tcl <path>/top_lvs.rpt -json
