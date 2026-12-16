;; Matrix-vector kernel. All GPT-2 input widths are divisible by 16.
;; Signed 8-bit weights, signed 16-bit activations, 32-bit accumulators.
(module
  (import "env" "memory" (memory 1))
  (func (export "dot") (param $w i32) (param $x i32) (param $y i32)
    (param $cols i32) (param $rows i32)
    (local $v i32) (local $end i32) (local $acc v128)
    (loop $row
      (local.set $acc (v128.const i32x4 0 0 0 0))
      (local.set $v (local.get $x))
      (local.set $end (i32.add (local.get $w) (local.get $cols)))
      (loop $inner
        (local.set $acc (i32x4.add (local.get $acc)
          (i32x4.dot_i16x8_s (v128.load8x8_s (local.get $w)) (v128.load (local.get $v)))))
        (local.set $acc (i32x4.add (local.get $acc)
          (i32x4.dot_i16x8_s (v128.load8x8_s offset=8 (local.get $w)) (v128.load offset=16 (local.get $v)))))
        (local.set $w (i32.add (local.get $w) (i32.const 16)))
        (local.set $v (i32.add (local.get $v) (i32.const 32)))
        (br_if $inner (i32.lt_u (local.get $w) (local.get $end))))
      (i32.store (local.get $y)
        (i32.add
          (i32.add (i32x4.extract_lane 0 (local.get $acc)) (i32x4.extract_lane 1 (local.get $acc)))
          (i32.add (i32x4.extract_lane 2 (local.get $acc)) (i32x4.extract_lane 3 (local.get $acc)))))
      (local.set $y (i32.add (local.get $y) (i32.const 4)))
      (local.set $rows (i32.sub (local.get $rows) (i32.const 1)))
      (br_if $row (local.get $rows)))))
