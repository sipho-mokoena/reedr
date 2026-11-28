import { describe, expect, test } from "vite-plus/test";
import { deviceOptions } from "../src/lib/device-options.ts";

describe("deviceOptions", () => {
  test("with a GPU, auto means the GPU and every device can be chosen", () => {
    expect(deviceOptions(["cpu", "gpu"])).toEqual([
      { value: "auto", label: "Auto (GPU)", disabled: false },
      { value: "cpu", label: "CPU", disabled: false },
      { value: "gpu", label: "GPU", disabled: false },
    ]);
  });

  test("without a GPU it is greyed out and auto means the CPU", () => {
    expect(deviceOptions(["cpu"])).toEqual([
      { value: "auto", label: "Auto (CPU)", disabled: false },
      { value: "cpu", label: "CPU", disabled: false },
      { value: "gpu", label: "GPU – unavailable", disabled: true },
    ]);
  });

  test("a device that is fast but not bit-exact says so", () => {
    expect(deviceOptions(["cpu", "gpu"], { cpu: true, gpu: false }).map((o) => o.label)).toEqual([
      "Auto (GPU)",
      "CPU",
      "GPU – fast, not bit-exact",
    ]);
  });

  test("a device that has not been checked yet is not flagged", () => {
    expect(deviceOptions(["cpu", "gpu"], { cpu: null, gpu: null }).map((o) => o.label)).toEqual([
      "Auto (GPU)",
      "CPU",
      "GPU",
    ]);
  });
});
