import type { Device, DeviceChoice } from "@reedr/core";

export interface DeviceOption {
  value: DeviceChoice;
  /** One word, shown. */
  label: string;
  /** The detail, for the tooltip and screen readers. */
  hint: string;
  disabled: boolean;
  /** Fast but not bit-exact: the same sentence may sound slightly different each time. */
  inexact: boolean;
}

/** The device choices (popup and page): the GPU greyed out when the server has none. */
export function deviceOptions(
  available: Device[],
  exact: Partial<Record<Device, boolean | null>> = {},
): DeviceOption[] {
  const hasGpu = available.includes("gpu");
  const option = (value: Device, name: string): DeviceOption => {
    const inexact = exact[value] === false;
    return {
      value,
      label: name,
      hint: inexact ? `${name}: fast, not bit-exact` : name,
      disabled: false,
      inexact,
    };
  };
  return [
    {
      value: "auto",
      label: "Auto",
      hint: `Auto (${hasGpu ? "GPU" : "CPU"})`,
      disabled: false,
      inexact: false,
    },
    option("cpu", "CPU"),
    hasGpu
      ? option("gpu", "GPU")
      : { value: "gpu", label: "GPU", hint: "GPU unavailable", disabled: true, inexact: false },
  ];
}
