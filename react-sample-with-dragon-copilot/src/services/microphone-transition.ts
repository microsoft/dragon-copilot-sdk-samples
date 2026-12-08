import type { dragon as Dragon } from "@dragon-copilot/dragon-copilot-sdk-types";

type Microphone = Pick<
  typeof Dragon.microphone,
  "events" | "getMicrophoneState" | "setMicrophoneState"
>;
type ConfirmedOptions = Extract<
  Dragon.microphone.SetMicrophoneStateOptions,
  { microphoneState: "off" | "standby" }
>;

const transitionTimeoutMs = 10_000;

export async function setMicrophoneStateAndConfirm(
  microphone: Microphone,
  options: ConfirmedOptions,
  signal: AbortSignal,
): Promise<void> {
  if (signal.aborted) {
    throw new Error("Microphone action cancelled. Submitted SDK commands cannot be cancelled.");
  }

  const targetState = options.microphoneState;
  let commandResolved = false;
  let finished = false;
  let confirm!: () => void;
  let fail!: (error: Error) => void;
  const confirmation = new Promise<void>((resolve, reject) => {
    confirm = resolve;
    fail = reject;
  });

  const onChanged = (event: CustomEvent<Dragon.microphone.MicrophoneStateChangedDetail>) => {
    if (commandResolved && event.detail.currentState === targetState) confirm();
  };
  const onFailed = (event: CustomEvent<Dragon.microphone.MicrophoneStateTransitionFailedDetail>) => {
    if (event.detail.source === "apiCall" && event.detail.targetState === targetState) {
      fail(new Error(`Microphone transition to ${targetState} failed: ${event.detail.reason}.`));
    }
  };
  const onAbort = () => fail(new Error("Microphone action cancelled. Submitted SDK commands cannot be cancelled."));
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    // Listen before dispatch; promise resolution alone does not confirm the state.
    microphone.events.addEventListener("microphoneStateChanged", onChanged);
    microphone.events.addEventListener("microphoneStateTransitionFailed", onFailed);
    signal.addEventListener("abort", onAbort, { once: true });
    timer = setTimeout(() => {
      fail(new Error(
        `Timed out confirming microphone state ${targetState}. The submitted SDK command may still complete; no further commands for this action will be sent.`,
      ));
    }, transitionTimeoutMs);

    const command = (async () => {
      try {
        await microphone.setMicrophoneState(options);
        if (finished) return;
        commandResolved = true;
        if (microphone.getMicrophoneState() === targetState) confirm();
      } catch (error) {
        const message = error instanceof Error ? error.message : "The SDK command failed.";
        throw new Error(`Could not set microphone to ${targetState}: ${message}`);
      }
    })();
    await Promise.all([command, confirmation]);
  } finally {
    finished = true;
    clearTimeout(timer);
    microphone.events.removeEventListener("microphoneStateChanged", onChanged);
    microphone.events.removeEventListener("microphoneStateTransitionFailed", onFailed);
    signal.removeEventListener("abort", onAbort);
  }
}
