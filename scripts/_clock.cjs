// Tests only, with node --require: this process's clock runs XTNL_TEST_CLOCK_MS ahead.
const off = Number(process.env.XTNL_TEST_CLOCK_MS) || 0;
const Real = Date;
class Ahead extends Real {
  constructor(...a) { if (a.length) super(...a); else super(Real.now() + off); }
  static now() { return Real.now() + off; }
}
// Next copies Date's own properties only.
Ahead.UTC = Real.UTC;
Ahead.parse = Real.parse;
if (off) globalThis.Date = Ahead;
