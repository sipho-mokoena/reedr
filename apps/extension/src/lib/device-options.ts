import type { Device, DeviceChoice } from "@reedr/core";

export interface DeviceOption {
  value: DeviceChoice;
  label: string;
  disabled: boolean;
}

/** The choices in the device dropdown (popup and player): the GPU greyed out when the server has none. */
export function deviceOptions(
  available: Device[],
  exact: Partial<Record<Device, boolean | null>> = {},
): DeviceOption[] {
  const hasGpu = available.includes("gpu");
  const note = (device: Device) => (exact[device] === false ? " – fast, not bit-exact" : "");
  return [
    { value: "auto", label: `Auto (${hasGpu ? "GPU" : "CPU"})`, disabled: false },
    { value: "cpu", label: `CPU${note("cpu")}`, disabled: false },
    { value: "gpu", label: hasGpu ? `GPU${note("gpu")}` : "GPU – unavailable", disabled: !hasGpu },
  ];
}
