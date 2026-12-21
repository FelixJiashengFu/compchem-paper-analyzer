import { describe, expect, it } from "vitest";
import {
  checkMdPbcSanity,
  computeBoltzmannRatio,
  computeEyringRate,
  convertEnergy,
  suggestKPointMesh,
} from "../shared/compchemCalc";

describe("compchemCalc", () => {
  it("精确完成能量/波数/波长单位换算", () => {
    const r = convertEnergy(1, "ev");
    expect(r.kj_mol).toBeCloseTo(96.485, 2);
    expect(r.kcal_mol).toBeCloseTo(23.061, 2);
    expect(r.hartree).toBeCloseTo(1 / 27.211386, 5);
    expect(r.nm).toBeCloseTo(1239.84, 1);
    expect(convertEnergy(1, "hartree").ev).toBeCloseTo(27.211386, 4);
  });

  it("Eyring 速率常数与 Boltzmann 布局比量级正确", () => {
    const e = computeEyringRate(75, 298.15); // ~75 kJ/mol -> room-temp feasible (~0.45 s^-1)
    expect(e.ratePerSec).toBeGreaterThan(0.1);
    expect(e.ratePerSec).toBeLessThan(2);
    const b = computeBoltzmannRatio(0, 300);
    expect(b.ratioN2OverN1).toBeCloseTo(1, 6);
    expect(b.p1Fraction).toBeCloseTo(0.5, 6);
  });

  it("MD PBC 最小镜像检查与步长约束警告", () => {
    const bad = checkMdPbcSanity({ boxLengthA: 24, cutoffA: 12.5, timestepFs: 2, steps: 500000, hasConstraints: false });
    expect(bad.minimumImageOk).toBe(false);
    expect(bad.timestepWarning).toBeTruthy();
    expect(bad.totalTimeNs).toBeCloseTo(1, 5);

    const good = checkMdPbcSanity({ boxLengthA: 41.5, cutoffA: 12.5, timestepFs: 1, steps: 2000000, hasConstraints: false });
    expect(good.minimumImageOk).toBe(true);
    expect(good.marginAngstrom).toBeCloseTo(8.25, 2);
    expect(good.timestepWarning).toBeNull();
  });

  it("Monkhorst-Pack k 点网格按倒空间间距估算", () => {
    const k = suggestKPointMesh(10, 10, 30, 0.04);
    expect(k.mesh[0]).toBeGreaterThan(k.mesh[2]);
    expect(k.mesh[2]).toBeGreaterThanOrEqual(1);
    expect(k.isGammaOnlySuitable).toBe(false);
  });
});
