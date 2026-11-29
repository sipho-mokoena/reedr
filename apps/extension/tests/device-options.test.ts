import { describe, expect, test } from "vite-plus/test";
import { deviceOptions } from "../src/lib/device-options.ts";

describe("deviceOptions: one-word labels, the detail in a hint", () => {
  test("with a GPU, auto means the GPU and every device can be chosen", () => {
    expect(deviceOptions(["cpu", "gpu"])).toEqual([
      { value: "auto", label: "Auto", hint: "Auto (GPU)", disabled: false, inexact: false },
      { value: "cpu", label: "CPU", hint: "CPU", disabled: false, inexact: false },
      { value: "gpu", label: "GPU", hint: "GPU", disabled: false, inexact: false },
    ]);
  });

  test("without a GPU it is greyed out and auto means the CPU", () => {
    expect(deviceOptions(["cpu"])).toEqual([
      { value: "auto", label: "Auto", hint: "Auto (CPU)", disabled: false, inexact: false },
      { value: "cpu", label: "CPU", hint: "CPU", disabled: false, inexact: false },
      { value: "gpu", label: "GPU", hint: "GPU unavailable", disabled: true, inexact: false },
    ]);
  });

  test("a device that is fast but not bit-exact is flagged", () => {
    const gpu = deviceOptions(["cpu", "gpu"], { cpu: true, gpu: false })[2];
    expect(gpu).toMatchObject({ hint: "GPU: fast, not bit-exact", inexact: true });
  });

  test("a device that has not been checked yet is not flagged", () => {
    expect(deviceOptions(["cpu", "gpu"], { cpu: null, gpu: null }).some((o) => o.inexact)).toBe(
      false,
    );
  });
});
